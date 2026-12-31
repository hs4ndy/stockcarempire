"""Model the three race shops, the trophy room and the paint booth for garage-test.html and the tunnel for preview.html,
bake their lighting and export them.

Starts from an empty scene and writes only assets/shop/. It reads the car and trophy
bundles for shadows and shelf models; it never opens or saves an existing .blend file.

  blender --background --python-exit-code 1 --python tools/build_shop.py
  ... -- --only grassroots --draft      (one shop, quick low-quality bake)
  ... -- --out some/folder              (write there instead)
"""
import base64
import json
import math
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

ROOT = Path(__file__).resolve().parents[1]
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(ARGS[ARGS.index('--out') + 1]) if '--out' in ARGS else ROOT / 'assets' / 'shop'
OUT.mkdir(parents=True, exist_ok=True)
DRAFT = '--draft' in ARGS
ONLY = ARGS[ARGS.index('--only') + 1].split(',') if '--only' in ARGS else None
PI = math.pi

# ---------------------------------------------------------------------------
# Kit. Coordinates are the game's own: x right, y up, z toward the viewer, meters.
# Every prop stands on y=0 with its back at z=0 and its front toward +z.
# ---------------------------------------------------------------------------
STACK = [Matrix()]
BUILT = []      # finished props for the current shop
OWN_LIGHT = {}  # part -> faces of props that stand clear of the wall behind them and must not take its light
LIGHTS = []     # (kind, dict) lamps used for the bake
ANCHORS = {}
CUR = None
RNG = np.random.default_rng(184)


@contextmanager
def prop(name, weight=1.0, part='room'):
    """part 'thin' is for things too slim to hold baked light (wall seams, wrenches, studs): they cast no shadow in the
    bake, so they leave no black under or beside them, and take the light of the surface behind them. One prop can
    sit inside another."""
    global CUR
    outer = CUR
    CUR = dict(name=name, weight=weight, part=part, v=[], f=[], c=[], g=[], s=[], uv=[])
    yield
    if CUR['f']:
        BUILT.append(CUR)
    CUR = outer


@contextmanager
def place(x=0, y=0, z=0, ry=0, rx=0, rz=0, s=1):
    STACK.append(STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y')
                 @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(s, 4))
    yield
    STACK.pop()


def world(p):
    return STACK[-1] @ Vector(p)


def add(verts, faces, color, group='flat', smooth=False, uv=None):
    off = len(CUR['v'])
    CUR['v'] += [tuple(world(p)) for p in verts]
    for i, f in enumerate(faces):
        CUR['f'].append([off + k for k in f])
        CUR['c'].append(color[i] if isinstance(color, list) else color)
        CUR['g'].append(group[i] if isinstance(group, list) else group)
        CUR['s'].append(smooth)
        CUR['uv'].append([uv[k] for k in f] if uv else None)


def quad(a, b, c, d, color, group='flat', uv=None):
    """One face. A tuple of four colors blends across it (glowing surfaces only)."""
    add([a, b, c, d], [[0, 1, 2, 3]], color, group, uv=uv or [(0, 0), (1, 0), (1, 1), (0, 1)])


BOX = {'s': (4, 5, 6, 7), 'n': (1, 0, 3, 2), 'r': (5, 1, 2, 6), 'l': (0, 4, 7, 3), 't': (7, 6, 2, 3), 'b': (0, 1, 5, 4)}


def box(x0, x1, y0, y1, z0, z1, color, group='flat', skip=''):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    add(v, [BOX[k] for k in BOX if k not in skip], color, group)


def cube(cx, cy, cz, w, h, d, color, group='flat', skip=''):
    box(cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2, cz - d / 2, cz + d / 2, color, group, skip)


def cbox(x0, x1, y0, y1, z0, z1, c, color, group='flat', seg=1, smooth=False):
    """Box with beveled edges for anything the camera gets close to."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((x0 + (v.co.x + .5) * (x1 - x0), y0 + (v.co.y + .5) * (y1 - y0), z0 + (v.co.z + .5) * (z1 - z0)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=c, segments=seg, affect='EDGES', profile=.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    add([tuple(v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], color, group, smooth)
    bm.free()


def lathe(profile, seg, color, group='flat', smooth=True, sx=1, sz=1):
    """Turned shape around y. Profile is (radius, height) from bottom to top."""
    verts, faces = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * PI * i / seg
        verts += [(r * math.cos(a) * sx, y, r * math.sin(a) * sz) for r, y in profile]
    colors = []
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            a, b, c, d = i * n + k, i * n + k + 1, j * n + k + 1, j * n + k
            if profile[k][0] < 1e-5:
                f = [a, b, c]
            elif profile[k + 1][0] < 1e-5:
                f = [a, b, d]
            else:
                f = [a, b, c, d]
            faces.append(f)
            colors.append(color[k] if isinstance(color, list) else color)
    add(verts, faces, colors, group, smooth)


def cyl(x, y, z, r, h, seg, color, group='flat', axis='y', cap=True, smooth=True):
    rot = {'y': (0, 0), 'x': (0, -PI / 2), 'z': (PI / 2, 0)}[axis]
    with place(x, y, z, rx=rot[0], rz=rot[1]):
        lathe([(r, 0), (r, h)], seg, color, group, smooth)
        if cap:
            lid(r, 0, seg, color, group, up=False)
            lid(r, h, seg, color, group)


def lid(r, y, seg, color, group='flat', up=True):
    """A flat round end in one piece. (Cut into wedges, each wedge was too small to hold its own light.)"""
    ring = [(math.cos(2 * PI * i / seg) * r, y, math.sin(2 * PI * i / seg) * r) for i in range(seg)]
    add(ring, [list(range(seg))[::-1] if up else list(range(seg))], color, group)


def tube(points, r, seg, color, group='flat'):
    pts = [Vector(p) for p in points]
    up = Vector((0, 1, 0)) if abs((pts[1] - pts[0]).normalized().y) < .9 else Vector((1, 0, 0))
    verts, faces = [], []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = d.cross(up).normalized()
        up = side.cross(d).normalized()
        for k in range(seg):
            a = 2 * PI * k / seg
            verts.append(tuple(p + side * math.cos(a) * r + up * math.sin(a) * r))
    for i in range(len(pts) - 1):
        for k in range(seg):
            j = (k + 1) % seg
            faces.append([i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j, i * seg + j])
    faces.append(list(range(seg)))
    faces.append([(len(pts) - 1) * seg + k for k in range(seg)][::-1])
    add(verts, faces, color, group, True)


def strut(a, b, w, color, group='flat'):
    """Square bar between two points."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    up = Vector((0, 1, 0)) if abs(d.y) < .95 else Vector((1, 0, 0))
    s = d.cross(up).normalized() * w / 2
    t = s.cross(d).normalized() * w / 2
    v = [tuple(p + q) for p in (a, b) for q in (-s - t, s - t, s + t, -s + t)]
    add(v, [[4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]], color, group)


def lamp(pos, target, size, power, color=(1, 1, 1), spread=180, shape='RECTANGLE', when='room', roll=None):
    LIGHTS.append(dict(pos=world(pos), target=world(target), size=size, power=power, color=color,
                       spread=spread, shape=shape, when=when))


def anchor(name, **data):
    ANCHORS.setdefault(name, []).append(data)


def face_anchor(name, x, y, z, w, h, **extra):
    """A flat surface the page needs to find: center, size and the way it faces."""
    p = world((x, y, z))
    n = (world((x, y, z + 1)) - p).normalized()
    anchor(name, p=[round(v, 3) for v in p], w=w, h=h, n=[round(v, 3) for v in n], **extra)


WARM = (1.0, .80, .56)
TUNG = (1.0, .70, .42)
TUBE = (1.0, .95, .84)
COOL = (.80, .90, 1.0)
LED = (.93, .97, 1.0)
DUSK = (.42, .62, 1.0)

DUSK_GLASS = ('#6f8fb4', '#6f8fb4', '#223a5c', '#223a5c')
STEEL = '#8d9297'
BLACK = '#17191c'
RUBBER = '#1b1c1e'
CHROME = '#c3c8cc'
PLY = '#9a7648'
PINE = '#b08a58'
WALNUT = '#4a3022'
PAPER = '#d9d7cf'
RED = '#b3202f'


# ---------------------------------------------------------------------------
# Building shell
# ---------------------------------------------------------------------------
def wall(axis, at, a0, a1, bands, holes=(), face=1):
    """Wall in horizontal color bands with rectangular holes cut out.
    axis 'x' runs along x at z=at; axis 'z' runs along z at x=at. face is the way it looks."""
    for y0, y1, color, group in bands:
        cuts = sorted({a0, a1, *[v for h in holes for v in h[:2]]})
        for s0, s1 in zip(cuts, cuts[1:]):
            spans = [(y0, y1)]
            for h0, h1, hy0, hy1 in holes:
                if s0 >= h0 and s1 <= h1:
                    spans = [p for lo, hi in spans for p in ((lo, min(hi, hy0)), (max(lo, hy1), hi)) if p[1] - p[0] > 1e-6]
            for lo, hi in spans:
                if axis == 'x':
                    p = [(s0, lo, at), (s1, lo, at), (s1, hi, at), (s0, hi, at)]
                else:
                    p = [(at, lo, s1), (at, lo, s0), (at, hi, s0), (at, hi, s1)]
                if face < 0:
                    p = [p[1], p[0], p[3], p[2]]
                quad(*p, color, group)


def dusk(y, h):
    """Evening sky at a height up a tall run of glass."""
    t = max(0, min(1, y / h))
    return '#' + ''.join(f'{round((a + (b - a) * t) * 255):02x}' for a, b in zip(srgb('#6d8db4'), srgb('#14243a')))


def sectional_door(w, h, style, sections=5):
    """Overhead door in separate sections. The page folds each one along its track."""
    sh = h / sections
    glass = style.get('glass', ())
    for i in range(sections):
        y = i * sh
        box(-w / 2, w / 2, y + .006, y + sh - .006, -.05, 0, style['door'], 'door', skip='n')
        window = i == style.get('window', None if glass else 3) or i in glass
        n = 4
        gap = .07 if glass else .16
        edge = .06 if glass else .13
        pw = (w - gap * (n + 1)) / n
        for k in range(n):
            x0 = -w / 2 + gap + k * (pw + gap)
            if window:
                if not glass:
                    box(x0 - .03, x0 + pw + .03, y + .10, y + sh - .10, 0, .016, style['trim'], 'door', skip='n')
                quad((x0, y + edge, .018), (x0 + pw, y + edge, .018), (x0 + pw, y + sh - edge, .018), (x0, y + sh - edge, .018),
                     (dusk(y, h), dusk(y, h), dusk(y + sh, h), dusk(y + sh, h)) if glass else DUSK_GLASS, 'doorglass')
            else:
                box(x0, x0 + pw, y + .09, y + sh - .09, 0, .014, style['door'], 'door', skip='n')
    box(-w / 2, w / 2, 0, .05, 0, .02, RUBBER, 'door', skip='n')
    cube(0, .62, .03, .34, .05, .05, BLACK, 'door', skip='n')


def door_frame(cx, w, h, zf, depth, color, top, tracks=True):
    """Opening reveal, tracks and spring housing around one bay door."""
    x0, x1 = cx - w / 2, cx + w / 2
    quad((x0, 0, zf), (x0, 0, zf - depth), (x0, h, zf - depth), (x0, h, zf), color)
    quad((x1, 0, zf - depth), (x1, 0, zf), (x1, h, zf), (x1, h, zf - depth), color)
    quad((x0, h, zf - depth), (x1, h, zf - depth), (x1, h, zf), (x0, h, zf), color)
    if not tracks:
        for a, b, c, d in ((x0 - .07, x0, 0, h + .07), (x1, x1 + .07, 0, h + .07), (x0, x1, h, h + .07)):
            box(a, b, c, d, zf, zf + .035, color, 'gloss', skip='nb')
        return
    for x in (x0 - .05, x1 + .05):
        cube(x, (h + .1) / 2, zf + .05, .07, h + .1, .09, STEEL, skip='nb')
        cube(x, h + .36, zf + 1.5, .06, .08, 2.6, STEEL)
        strut((x, h + .06, zf + .05), (x, h + .36, zf + .25), .06, STEEL)
        strut((x, h + .38, zf + 1.6), (x, top, zf + 1.6), .04, STEEL)


def hanging_tubes(x, y, z, length, top, power, color=TUBE, lit=2):
    """The bare two-tube shop light."""
    cube(x, y, z, length, .05, .18, '#c9c9c2')
    for k, dz in enumerate((-.05, .05)):
        cyl(x - length / 2 + .03, y - .05, z + dz, .019, length - .06, 8, '#fff6e0' if k < lit else '#55564f',
            'emit' if k < lit else 'flat', axis='x', cap=False)
    for dx in (-length / 2 + .12, length / 2 - .12):
        strut((x + dx, y + .02, z), (x + dx, top, z), .012, '#33353a')
    lamp((x, y - .09, z), (x, 0, z), (length, .16), power, color, 160)
    anchor('glows', p=[x, y - .05, z], w=length * 1.5, h=.95, c='#ffe9c4', a=.5 * lit / 2)


def led_bar(x, y, z, length, top, power, axis='z', color=LED, width=.1):
    sx, sz = (length, width) if axis == 'x' else (width, length)
    cube(x, y + .03, z, sx + .03, .06, sz + .03, '#2a2d31', skip='b')
    quad((x - sx / 2, y - .002, z - sz / 2), (x + sx / 2, y - .002, z - sz / 2), (x + sx / 2, y - .002, z + sz / 2), (x - sx / 2, y - .002, z + sz / 2),
         '#f4f9ff', 'emit')
    for k in (-.4, .4):
        dx, dz = (k * length, 0) if axis == 'x' else (0, k * length)
        strut((x + dx, y + .05, z + dz), (x + dx, top, z + dz), .012, '#33353a')
    lamp((x, y - .03, z), (x, 0, z), (sx, sz), power, color, 150)


# ---------------------------------------------------------------------------
# Props
# ---------------------------------------------------------------------------
def tire(seg=18, wheel=True):
    lathe([(.20, -.105), (.25, -.128), (.315, -.12), (.335, -.085), (.335, .085), (.315, .12), (.25, .128), (.20, .105), (.185, .05)],
          seg, [RUBBER, RUBBER, '#202124', '#161719', '#202124', RUBBER, RUBBER, '#2b2d30'])
    if wheel:
        lathe([(.19, .07), (.17, .02), (.06, .045), (.0, .03)], seg, '#70757a', 'gloss')


def tire_stack(n, wheel=True):
    for i in range(n):
        with place(RNG.uniform(-.015, .015), .13 + i * .257, .35 + RNG.uniform(-.015, .015), ry=RNG.uniform(0, 1)):
            tire(wheel=wheel and i == n - 1)


def caster(x, z, r=.05):
    cyl(x - .018, r, z, r, .036, 10, BLACK, axis='x')


def tool_chest(w, h, d, color, rows, group='gloss', top='#22252a', cols=1):
    for x in (-w / 2 + .1, w / 2 - .1):
        for z in (.1, d - .1):
            caster(x, z)
    cbox(-w / 2, w / 2, .11, h, .01, d, .016, color, group)
    usable, y = h - .11 - .07, .145
    weights = np.array(rows) / sum(rows)
    cw = (w - .05 - .02 * (cols - 1)) / cols
    for share in weights:
        dh = usable * share - .014
        for c in range(cols):
            x0 = -w / 2 + .025 + c * (cw + .02)
            box(x0, x0 + cw, y, y + dh, d, d + .014, color, group, skip='n')
            box(x0 + cw * .12, x0 + cw * .88, y + dh - .032, y + dh - .014, d + .014, d + .034, CHROME, 'gloss', skip='n')
        y += dh + .014
    box(-w / 2 + .02, w / 2 - .02, h, h + .012, .03, d - .02, top, skip='b')


def wrench(x, y, length, color=CHROME, group='gloss'):
    w = .012 + length * .05
    with prop('wrench', part='thin'):
        box(x - w / 2, x + w / 2, y, y + length, .0, .008, color, group, skip='n')
        for yy, r in ((y, w * 1.15), (y + length, w * 1.3)):
            cyl(x, yy, 0, r, .011, 8, color, group, axis='z')


def pegboard(w, h, back='#5e5140', trim='#3a3128'):
    box(-w / 2, w / 2, 0, h, 0, .03, back, skip='n')
    for x0, x1, y0, y1 in ((-w / 2, w / 2, h - .03, h), (-w / 2, w / 2, 0, .03), (-w / 2, -w / 2 + .03, 0, h), (w / 2 - .03, w / 2, 0, h)):
        box(x0, x1, y0, y1, .0, .045, trim, skip='n')
    with place(z=.035):
        for i in range(9):
            wrench(-w / 2 + .14 + i * .085, h * .5 - i * .011, .34 - i * .02)
        for i in range(5):   # screwdrivers
            x = -w / 2 + .15 + i * .09
            box(x - .004, x + .004, h * .12, h * .12 + .14, 0, .008, CHROME, 'gloss', skip='n')
            cyl(x, h * .12 + .14, .012, .014, .09, 8, ['#b3202f', '#d8a21b', '#2f3438'][i % 3])
        for i, x in enumerate((.12, .34)):   # hammers
            xx = w / 2 - .62 + x
            cyl(xx, h * .16, .015, .012, .30, 8, PINE)
            cube(xx, h * .16 + .31, .015, .13, .035, .032, '#50555a')
        # impact gun, coiled hose and a level
        cube(w / 2 - .33, h * .72, .05, .20, .09, .07, RED, 'gloss')
        cube(w / 2 - .27, h * .72 - .10, .05, .05, .13, .05, BLACK)
        cyl(w / 2 - .50, h * .72, .05, .022, .07, 8, CHROME, 'gloss', axis='x')
        box(-.05, w / 2 - .12, h * .90, h * .90 + .045, 0, .02, '#c9a227', skip='n')
    with place(w * .02, h * .30, .05):
        lathe_ring(.13, .035, 18, RED)


def lathe_ring(r, t, seg, color):
    with place(rx=PI / 2):
        lathe([(r + t, 0), (r + t * .5, t * .7), (r, t), (r - t * .5, t * .7), (r - t, 0)], seg, color)


def workbench(w, d=.62, h=.92, top=PINE, legs='#3a3f45', group='wood'):
    cbox(-w / 2, w / 2, h - .07, h, 0, d, .008, top, group)
    for x in (-w / 2 + .06, w / 2 - .06):
        for z in (.06, d - .08):
            cube(x, (h - .07) / 2, z, .08, h - .07, .08, legs, skip='tb')
    box(-w / 2 + .02, w / 2 - .02, .20, .235, .03, d - .05, top, group)
    box(-w / 2 + .1, w / 2 - .1, h - .17, h - .07, d - .10, d - .075, legs)


def vise():
    cbox(-.07, .07, 0, .05, -.09, .09, .008, '#34506b', 'gloss')
    cbox(-.055, .055, .05, .15, -.10, .03, .012, '#34506b', 'gloss')
    cbox(-.055, .055, .06, .155, .07, .12, .012, '#34506b', 'gloss')
    cyl(0, .09, .03, .022, .16, 8, CHROME, 'gloss', axis='z')
    cyl(-.10, .09, .19, .008, .20, 6, CHROME, 'gloss', axis='x')


def drum(color, lid='#26292d'):
    lathe([(0, 0), (.285, 0), (.29, .02), (.283, .29), (.297, .305), (.283, .32), (.283, .58), (.297, .595), (.283, .61), (.29, .87), (.27, .88), (.265, .865), (0, .865)],
          20, [color] * 10 + [lid, lid], 'gloss')


def dump_can(color=RED):
    lathe([(0, 0), (.125, 0), (.13, .02), (.13, .60), (.10, .68), (.05, .74), (.045, .86), (0, .86)], 22, [color] * 5 + [CHROME, CHROME], 'gloss')
    tube([(.0, .56, .13), (0, .60, .21), (0, .40, .23), (0, .22, .20), (0, .18, .13)], .013, 6, BLACK)


def jack_stand():
    for x, z in ((-.12, -.12), (.12, -.12), (.12, .12), (-.12, .12)):
        strut((x, 0, z), (x * .28, .30, z * .28), .026, '#c02a35')
    for a, b in (((-.10, .05, -.10), (.10, .05, -.10)), ((.10, .05, -.10), (.10, .05, .10)), ((.10, .05, .10), (-.10, .05, .10)), ((-.10, .05, .10), (-.10, .05, -.10))):
        strut(a, b, .018, '#c02a35')
    cyl(0, .26, 0, .03, .17, 8, CHROME, 'gloss')
    box(-.06, .06, .42, .445, -.03, .03, '#70757a')


def floor_jack(color='#c8ccd0'):
    cbox(-.15, .15, .05, .13, -.36, .36, .02, color, 'gloss')
    for x in (-.17, .17):
        for z in (-.28, .28):
            cyl(x - .02, .05, z, .05, .04, 10, BLACK, axis='x')
    strut((0, .13, .10), (0, .20, -.26), .07, '#b3202f')
    cyl(0, .20, -.27, .05, .03, 10, BLACK)
    tube([(0, .12, .30), (0, .28, .44), (0, .95, .92)], .016, 8, color, 'gloss')
    tube([(-.0, .80, .81), (0, .97, .935)], .022, 8, BLACK)


def engine_on_stand(cover='team'):
    """A stock car V8 on a rolling stand."""
    for x in (-.32, .32):
        strut((x, .07, -.42), (x, .07, .42), .06, '#b3202f')
        for z in (-.38, .38):
            caster(x, z, .045)
    strut((-.32, .08, -.30), (.32, .08, -.30), .06, '#b3202f')
    strut((0, .08, -.30), (0, .78, -.40), .07, '#b3202f')
    with place(0, .78, .02):
        cbox(-.16, .16, -.17, .06, -.30, .28, .02, '#4c5156', 'gloss')
        cbox(-.13, .13, -.30, -.17, -.26, .22, .03, '#2a2d31', 'gloss')
        for s in (-1, 1):
            with place(s * .15, .11, -.01, rz=-s * .72):
                cbox(-.10, .10, -.07, .05, -.27, .27, .015, '#85898d', 'gloss')
                cbox(-.07, .07, .05, .11, -.25, .25, .02, '#b3202f', cover + 'gloss' if cover == 'team' else 'gloss')
            for k in range(4):
                z = -.21 + k * .135
                tube([(s * .22, .05, z), (s * .33, .0, z), (s * .33, -.16, z * .6), (s * .28, -.26, .10 * (k - 1.5) * .4 - .12)], .022, 6, '#9a8f7c', 'gloss')
        cbox(-.11, .11, .12, .20, -.20, .20, .02, '#8d9297', 'gloss')
        cbox(-.06, .06, .20, .27, -.06, .06, .01, '#c9ccd0', 'gloss')
        with place(0, .27, 0):
            lathe([(0, 0), (.17, 0), (.175, .015), (.175, .06), (.15, .085), (0, .09)], 18, ['#22252a', '#22252a', '#d8d5cc', BLACK, BLACK])
        for x, y, r in ((0, -.06, .10), (-.13, .07, .06), (.13, .05, .055)):
            cyl(x, y, .29, r, .035, 14, '#2a2d31', 'gloss', axis='z')


def shelf_unit(w, h, d, levels, frame='#4b5258', stock=True):
    for x in (-w / 2 + .02, w / 2 - .02):
        for z in (.02, d - .02):
            cube(x, h / 2, z, .04, h, .04, frame, skip='b')
    ys = np.linspace(.10, h - .04, levels)
    for li, y in enumerate(ys):
        box(-w / 2, w / 2, y - .02, y + .015, 0, d, '#6f6a5e', 'wood')
        if not stock or li == levels - 1:
            continue
        gap = ys[li + 1] - y - .06
        x = -w / 2 + .06
        while x < w / 2 - .18:
            kind = RNG.integers(0, 5)
            bw = RNG.uniform(.16, .40)
            if x + bw > w / 2 - .05:
                break
            z0 = RNG.uniform(.04, .12)
            if kind <= 1:
                bh = min(gap, RNG.uniform(.14, .34))
                box(x, x + bw, y + .015, y + .015 + bh, z0, d - .05, str(RNG.choice(['#8b6b42', '#957549', '#7d5f3a'])), skip='b')
                box(x + bw * .42, x + bw * .58, y + .015 + bh, y + .019 + bh, z0, d - .05, '#b9a074', skip='b')
            elif kind == 2:
                for k in range(int(bw // .115)):
                    cyl(x + .055 + k * .115, y + .015, d * .55, .05, min(gap, .16), 10, str(RNG.choice(['#b3202f', '#2d5f8a', '#c9a227', '#d6d4cb', '#3a3f45'])), 'gloss')
            elif kind == 3:
                box(x, x + bw, y + .015, y + .015 + min(gap, .18), z0, d - .03, str(RNG.choice(['#2d5f8a', '#b3202f', '#3a3f45'])), skip='b')
                box(x + .02, x + bw - .02, y + .05, y + .10, d - .03, d - .022, '#d6d4cb', skip='n')
            else:
                cyl(x + bw / 2, y + .015, d * .5, .11, min(gap, .30), 12, str(RNG.choice(['#d6d4cb', '#3a3f45'])))
            x += bw + RNG.uniform(.03, .12)


def race_tire(ring='#d9b233', seg=32):
    """Race tire standing upright with its wheel facing +z."""
    with place(rx=PI / 2):
        lathe([(.20, -.105), (.25, -.128), (.315, -.12), (.335, -.085), (.335, .085), (.315, .12), (.25, .128), (.20, .105), (.185, .05)],
              seg, [RUBBER, RUBBER, '#202124', '#161719', '#202124', RUBBER, RUBBER, '#2b2d30'])
        lathe([(.302, .1245), (.274, .1285)], seg, ring)
        lathe([(.192, .085), (.174, .030), (.075, .052), (.060, .075)], seg, ['#a9aeb2', '#8d9297', '#8d9297'], 'gloss')
        lid(.060, .075, seg, '#c3c8cc', 'gloss')
        for k in range(5):
            a = 2 * PI * k / 5
            for r, size, y, color in ((.126, .027, .0445, '#14161a'), (.046, .010, .0790, ring)):
                turn = a if color != ring else a + PI / 5
                with prop('stud', part='thin'):
                    add([(math.cos(turn) * r + size * math.cos(q), y + (0 if color == ring else -.20 * size * math.cos(q - turn)), math.sin(turn) * r + size * math.sin(q)) for q in [-PI / 3 * j for j in range(6)]],
                        [[0, 1, 2, 3, 4, 5]], color)


def tire_wall(cols, rows, frame, group='gloss', back=None, pitch=.75, low=.46, ring='#d9b233', strip=0):
    """Race tires on rails, wheels facing out."""
    w, top = cols * pitch + .06, low + (rows - 1) * pitch + .40
    if back:
        quad((-w / 2, .10, .03), (w / 2, .10, .03), (w / 2, top + .02, .03), (-w / 2, top + .02, .03), back)
    for k in range(cols + 1 if group == 'wood' else 2):
        x = -w / 2 + .03 + k * (w - .06) / (cols if group == 'wood' else 1)
        for z in (.06, .35):
            cube(x, (top + .06) / 2, z, .05 if group == 'wood' else .06, top + .06, .05 if group == 'wood' else .06, frame, group, skip='b')
        cube(x, top + .035, .205, .05, .05, .24, frame, group)
    for r in range(rows):
        y = low + r * pitch
        for z in (.10, .32):
            box(-w / 2 + .03, w / 2 - .03, y - .345, y - .295, z - .02, z + .02, frame, group)
        for c in range(cols):
            with place(-w / 2 + .03 + (c + .5) * pitch, y, .21, rz=RNG.uniform(0, 2)):
                race_tire(ring)
        if strip:
            box(-w / 2 + .06, w / 2 - .06, y + .352, y + .368, .33, .36, '#f6f9ff', 'emit', skip='n')
            lamp((0, y + .345, .37), (0, y - .1, .30), (w - .2, .03), strip, LED, 165)


def hose_coil(r=.15, color=RED, turns=4):
    """One round hose wound into a coil. (It was half rings, open at the back, with saw-toothed edges.)"""
    n = 22
    tube([(math.cos(2 * PI * i / n) * r, math.sin(2 * PI * i / n) * r, .014 + .025 * i / n) for i in range(n * turns + 1)], .0135, 6, color)


def air_gun(hose=RED):
    """Impact gun for lug nuts, nose to +x, hanging from its hook."""
    cyl(-.12, 0, 0, .050, .18, 12, '#777777', 'teamgloss', axis='x')
    cyl(.06, 0, 0, .036, .055, 12, '#2a2d31', 'gloss', axis='x')
    cyl(.115, 0, 0, .027, .075, 10, CHROME, 'gloss', axis='x')
    with place(-.055, -.02, 0, rz=-.16):
        cbox(-.024, .024, -.17, 0, -.024, .024, .008, BLACK)
        cyl(0, -.20, 0, .014, .035, 8, CHROME, 'gloss')
    tube([(-.085, -.215, 0), (-.095, -.30, .006), (-.05, -.38, .012), (.02, -.42, .014)], .011, 6, hose)
    tube([(0, .05, 0), (0, .085, 0), (0, .095, -.04)], .006, 6, CHROME)


def gun_board(w, h, guns, back='#2b2f34', trim='#17191c', hose=(RED, '#2d5f8a', '#d9b233')):
    """Air guns and their hoses on the wall, sockets along the bottom."""
    box(-w / 2, w / 2, 0, h, 0, .03, back, skip='n')
    for x0, x1, y0, y1 in ((-w / 2, w / 2, h - .025, h), (-w / 2, w / 2, 0, .025), (-w / 2, -w / 2 + .025, 0, h), (w / 2 - .025, w / 2, 0, h)):
        box(x0, x1, y0, y1, 0, .045, trim, skip='n')
    for i in range(guns):
        x = -w / 2 + (i + .5) * w / guns
        with place(x, h * .80, .09):
            air_gun(hose[i % len(hose)])
        with place(x + .01, h * .30, .03):
            hose_coil(min(.15, w / guns * .36), hose[i % len(hose)])


def gas_bottle(color='#2f7a4b', h=1.30):
    """Compressed nitrogen for the air guns."""
    lathe([(0, 0), (.108, 0), (.114, .02), (.114, h - .16), (.09, h - .05), (.038, h), (.034, h + .035), (.05, h + .045), (.05, h + .105), (0, h + .11)], 22,
          [color] * 3 + ['#d6d4cb', '#d6d4cb'] + [CHROME] * 4, 'gloss')


def bottle_cart(colors=('#2f7a4b', '#2f7a4b')):
    for x in (-.24, .24):
        cyl(x - .02, .11, -.02, .11, .04, 14, BLACK, axis='x')
    box(-.20, .20, .06, .09, -.02, .26, '#3a3f45')
    for x in (-.15, .15):
        tube([(x, .08, -.02), (x, 1.0, -.03), (x, 1.12, -.09)], .014, 6, '#777777', 'teamgloss')
    for y in (.45, .95):
        box(-.22, .22, y, y + .03, -.03, .005, '#777777', 'teamgloss')
        tube([(-.22, y + .015, 0), (-.23, y + .015, .16), (0, y + .015, .235), (.23, y + .015, .16), (.22, y + .015, 0)], .007, 6, CHROME)
    for x, c in zip((-.115, .115), colors):
        with place(x, .09, .115):
            gas_bottle(c)


def pit_sign(h=2.05):
    """The stop board the car aims for on pit road, leaning on the wall."""
    tube([(0, 0, 0), (0, h - .24, 0)], .015, 8, '#d6d4cb')
    for y in (.75, 1.15):
        cyl(0, y, 0, .021, .16, 8, BLACK)
    with place(0, h, 0):
        cyl(0, 0, -.012, .26, .024, 26, '#d6d4cb', 'gloss', axis='z')
        cyl(0, 0, .012, .228, .004, 26, '#777777', 'teamgloss', axis='z')
        add([(-.13, .045, .0175), (0, -.095, .0175), (.13, .045, .0175), (.13, .115, .0175), (0, -.025, .0175), (-.13, .115, .0175)], [[0, 1, 4, 5], [1, 2, 3, 4]], '#f2f1ec')


def race_jack():
    """Aluminum pit jack with its handle up."""
    for s in (-1, 1):
        cbox(s * .12 - .022, s * .12 + .022, .05, .15, -.34, .34, .012, '#c8ccd0', 'gloss')
        cyl(s * .165 - .02, .07, -.27, .07, .04, 12, BLACK, axis='x')
        cyl(s * .165 - .02, .05, .29, .05, .04, 10, BLACK, axis='x')
    cbox(-.10, .10, .07, .13, -.05, .30, .010, '#777777', 'teamgloss')
    strut((0, .12, .12), (0, .22, -.26), .06, '#777777', 'teamgloss')
    cyl(0, .22, -.27, .055, .035, 12, '#2a2d31')
    tube([(0, .11, -.30), (0, .40, -.34), (0, 1.16, -.46)], .017, 8, '#c8ccd0', 'gloss')
    tube([(-.15, 1.15, -.46), (.15, 1.15, -.46)], .019, 8, BLACK)


def gear_shelf(w, d=.30, color='#4b5258', group='flat'):
    """Wall shelf with race-day supplies."""
    cbox(-w / 2, w / 2, 0, .035, 0, d, .005, color, group)
    for x in (-w / 2 + .18, w / 2 - .18):
        strut((x, 0, d - .04), (x, -.22, .015), .026, '#2a2d31')
    x, k = -w / 2 + .05, 0
    items = ('can', 'box', 'tape', 'jug', 'case', 'can', 'jug', 'box', 'tape', 'case')
    while x < w / 2 - .16:
        kind = items[k % len(items)]
        k += 1
        if kind == 'can':
            for q in range(3):
                cyl(x + .05 + q * .105, .035, d * .5, .045, .15, 10, ('#d9b233', '#d9b233', RED)[q], 'gloss')
            x += .36
        elif kind == 'box':
            box(x, x + .30, .035, .22, .05, d - .04, '#957549', skip='b')
            box(x + .12, x + .18, .22, .223, .05, d - .04, '#b9a074', skip='b')
            x += .36
        elif kind == 'tape':
            with place(x + .08, .035, d * .5):
                for q, c in enumerate(('#d6d4cb', '#2b2f34', RED)):
                    lathe([(.035, q * .05), (.072, q * .05), (.072, q * .05 + .046), (.035, q * .05 + .046)], 14, c)
            x += .21
        elif kind == 'jug':
            cbox(x, x + .14, .035, .25, .06, d - .05, .02, '#d6d4cb', 'gloss')
            cyl(x + .07, .25, d * .5, .024, .03, 8, RED)
            x += .20
        else:
            cbox(x, x + .34, .035, .17, .05, d - .02, .012, '#777777', 'teamgloss')
            box(x + .12, x + .22, .10, .118, d - .02, d - .004, CHROME, 'gloss', skip='n')
            x += .40


def steering_wheel():
    """The wheel from a winning car, on a stand."""
    cyl(0, 0, 0, .08, .025, 16, BLACK, 'gloss')
    cyl(0, .02, 0, .012, .15, 8, CHROME, 'gloss')
    with place(0, .30, 0, rx=-.30):
        with place(0, 0, -.01):
            lathe_ring(.155, .018, 24, BLACK)
        for a in (PI / 2, PI * 7 / 6, PI * 11 / 6):
            strut((0, 0, .008), (math.cos(a) * -.15, math.sin(a) * -.15, .008), .020, CHROME, 'gloss')
        cyl(0, 0, -.002, .042, .022, 14, '#777777', 'teamgloss', axis='z')


def office_chair(color='#22252a', back=.62):
    with place(ry=0):
        for k in range(5):
            a = 2 * PI * k / 5 + .3
            strut((0, .09, 0), (.29 * math.cos(a), .06, .29 * math.sin(a)), .035, BLACK)
            cyl(.29 * math.cos(a) - .012, .03, .29 * math.sin(a), .03, .024, 8, BLACK, axis='x')
        cyl(0, .08, 0, .03, .34, 8, '#50555a', 'gloss')
        cbox(-.25, .25, .42, .51, -.24, .25, .035, color, seg=2, smooth=True)
        with place(0, .60, -.25, rx=-.14):
            cbox(-.23, .23, 0, back, -.045, .035, .04, color, seg=2, smooth=True)
        strut((0, .44, -.18), (0, .72, -.29), .05, BLACK)
        for s in (-1, 1):
            tube([(s * .27, .46, .02), (s * .31, .66, .02), (s * .31, .67, -.06)], .015, 6, BLACK)
            cbox(s * .31 - .03, s * .31 + .03, .665, .695, -.14, .13, .01, BLACK)


def monitor(w, h, y, cell, stand=True):
    cbox(-w / 2 - .018, w / 2 + .018, y, y + h + .036, -.03, .0, .006, '#121417')
    quad((-w / 2, y + .018, .002), (w / 2, y + .018, .002), (w / 2, y + .018 + h, .002), (-w / 2, y + .018 + h, .002),
         '#ffffff', 'screen', uv=[(cell, 0), (cell + .999, 0), (cell + .999, 1), (cell, 1)])
    if stand:
        cube(0, (y + .05) / 2, -.035, .05, y + .05, .03, '#121417')
        cbox(-.13, .13, 0, .014, -.12, .07, .004, '#121417')


def desk_lamp(power=7):
    lathe([(0, 0), (.085, 0), (.085, .015), (.02, .03), (0, .03)], 14, '#23272c', 'gloss')
    tube([(0, .02, 0), (0, .26, -.06), (.0, .46, .02), (.0, .50, .14)], .009, 6, CHROME, 'gloss')
    with place(0, .515, .15, rx=-.42):
        lathe([(.092, -.10), (.04, .0), (.02, .035), (0, .035)], 14, '#a3202d', 'gloss')
        lathe([(0, -.075), (.05, -.072), (.084, -.098)], 14, '#ffd9a0', 'emit')
        lamp((0, -.10, 0), (0, -1, 0), (.12, .12), power, TUNG, 130, 'DISK')
    c = world((0, .48, .17))
    anchor('glows', p=[round(v, 3) for v in c], w=.75, h=.75, c='#ffbf73', a=.42)


def mug(color='#d6d4cb'):
    lathe([(.036, 0), (.041, .005), (.041, .095), (.036, .095), (.034, .02), (0, .02)], 12, [color] * 4 + ['#2a1c12'], 'gloss')


def paper(x, z, w=.21, d=.28, ry=0, n=1, color=PAPER):
    with place(x, 0, z, ry=ry):
        box(-w / 2, w / 2, 0, .002 + .0035 * n, -d / 2, d / 2, color, skip='b')


def file_cabinet(h=1.32, drawers=4, color='#5b6167'):
    cbox(-.23, .23, 0, h, 0, .60, .008, color, 'gloss')
    dh = (h - .06) / drawers
    for i in range(drawers):
        y = .03 + i * dh
        box(-.205, .205, y + .012, y + dh - .012, .60, .612, color, 'gloss', skip='n')
        box(-.06, .06, y + dh * .62, y + dh * .62 + .02, .612, .635, CHROME, 'gloss', skip='n')
        box(-.045, .045, y + dh * .72, y + dh * .72 + .035, .612, .616, PAPER, skip='n')


def window(w, h, blinds=True, frame='#b9b7ae'):
    """Wall window onto the evening outside. Origin at its bottom center."""
    quad((-w / 2, 0, .01), (w / 2, 0, .01), (w / 2, h, .01), (-w / 2, h, .01), DUSK_GLASS, 'doorglass')
    for x0, x1, y0, y1 in ((-w / 2 - .07, w / 2 + .07, h, h + .07), (-w / 2 - .09, w / 2 + .09, -.07, 0), (-w / 2 - .07, -w / 2, 0, h), (w / 2, w / 2 + .07, 0, h), (-.02, .02, 0, h)):
        box(x0, x1, y0, y1, 0, .055, frame, skip='n')
    if blinds:
        n = int(h / .075)
        for i in range(n):
            y = h - .03 - i * .058
            if y < h * .30:
                break
            with place(0, y, .045, rx=.55):
                box(-w / 2 + .01, w / 2 - .01, -.001, .001, -.022, .022, '#cfcdc4')
    lamp((0, h / 2, .03), (0, h / 2 - .4, 1), (w * .9, h * .9), 5, DUSK, 170)


def corkboard(w, h):
    box(-w / 2, w / 2, 0, h, 0, .02, '#8a6238', skip='n')
    for x0, x1, y0, y1 in ((-w / 2 - .02, w / 2 + .02, h, h + .03), (-w / 2 - .02, w / 2 + .02, -.03, 0), (-w / 2 - .03, -w / 2, -.03, h + .03), (w / 2, w / 2 + .03, -.03, h + .03)):
        box(x0, x1, y0, y1, 0, .035, '#4a3a26', 'wood', skip='n')
    for _ in range(9):
        x, y = RNG.uniform(-w / 2 + .12, w / 2 - .12), RNG.uniform(.13, h - .13)
        ww, hh = RNG.choice([(.15, .20), (.20, .14), (.10, .10), (.13, .18)])
        with place(float(x), float(y), .022 + float(RNG.uniform(0, .003)), rz=float(RNG.uniform(-.09, .09))):
            box(-ww / 2, ww / 2, -hh / 2, hh / 2, 0, .002, str(RNG.choice(['#e3e1d9', '#d9d4b8', '#c9d3da', '#e3e1d9', '#d8b24a'])), skip='n')
            cyl(0, hh / 2 - .015, .002, .006, .008, 6, RED, axis='z')


def clock(r=.17):
    with place(rx=PI / 2):
        lathe([(r, 0), (r, .04), (r - .018, .045), (r - .022, .03), (0, .03)], 24, ['#1d2024', '#1d2024', '#1d2024', '#e6e4dc'])
    for ang, length, w in ((.9, r * .52, .012), (-1.9, r * .76, .008)):
        with place(0, 0, .034, rz=ang):
            box(-w / 2, w / 2, -.01, length, 0, .003, '#16181a', skip='n')


def extinguisher():
    lathe([(0, 0), (.075, 0), (.08, .015), (.08, .36), (.05, .42), (.022, .435), (.022, .47), (0, .47)], 14, ['#b3202f'] * 5 + ['#22252a', '#22252a'], 'gloss')
    box(-.015, .015, .47, .50, -.03, .07, BLACK)
    tube([(.02, .455, .0), (.10, .42, .02), (.105, .24, .02)], .010, 6, BLACK)


def breaker_panel(top):
    cbox(-.20, .20, -.30, .30, 0, .11, .008, '#70767b', 'gloss')
    box(-.17, .17, -.26, .26, .11, .118, '#7b8186', 'gloss', skip='n')
    for x in (-.10, .0, .10):
        cyl(x, .30, .05, .014, top, 8, '#8d9297')


def hose_reel(color=RED):
    cube(0, 0, .05, .10, .46, .10, '#3a3f45', skip='n')
    with place(0, 0, .10, rx=PI / 2):
        lathe([(.20, 0), (.205, .01), (.09, .012), (.15, .03), (.165, .05), (.15, .07), (.165, .09), (.15, .11), (.165, .13), (.09, .15), (.205, .152), (.20, .165), (0, .165)],
              20, ['#3a3f45', '#3a3f45'] + [color] * 7 + ['#3a3f45'] * 3)
    tube([(.14, -.08, .20), (.15, -.42, .20), (.12, -.78, .17)], .012, 6, color)


def banner(w, h, cell, sag=.018):
    """Vinyl sponsor banner tied at the corners. The page paints the sponsor on it."""
    cols, rows = 10, 4
    verts, uv = [], []
    for i in range(rows + 1):
        for k in range(cols + 1):
            u, v = k / cols, i / rows
            z = .03 + sag * math.sin(u * PI * 3 + v * 1.4 + cell) * (1 - abs(2 * u - 1) ** 3) + .008 * math.sin(v * PI * 2)
            y = -h / 2 + v * h - .035 * math.sin(u * PI) * (v * .9 + .1)
            verts.append(((u - .5) * w, y, z))
            uv.append((cell + u * .999, v))
    faces = [[i * (cols + 1) + k, i * (cols + 1) + k + 1, (i + 1) * (cols + 1) + k + 1, (i + 1) * (cols + 1) + k] for i in range(rows) for k in range(cols)]
    add(verts, faces, '#ffffff', 'banner', True, uv=uv)
    for x, y in ((-w / 2, h / 2), (w / 2, h / 2), (-w / 2, -h / 2), (w / 2, -h / 2)):
        sx, sy = math.copysign(1, x), math.copysign(1, y)
        strut((x - sx * .02, y - sy * .02, .03), (x + sx * .13, y + sy * .10, .012), .008, '#cfcdc4')
        cyl(x + sx * .13, y + sy * .10, 0, .012, .02, 6, CHROME, axis='z')
    face_anchor('banners', 0, 0, .03, w, h)


def panel_sign(w, h, cell, frame='#22252a', glow=False):
    box(-w / 2 - .035, w / 2 + .035, -h / 2 - .035, h / 2 + .035, 0, .05, frame, 'gloss', skip='n')
    quad((-w / 2, -h / 2, .052), (w / 2, -h / 2, .052), (w / 2, h / 2, .052), (-w / 2, h / 2, .052), '#ffffff', 'lightbox' if glow else 'banner',
         uv=[(cell, 0), (cell + .999, 0), (cell + .999, 1), (cell, 1)])
    face_anchor('lightbox' if glow else 'banners', 0, 0, .05, w, h)


def spot_arm(reach=.42, power=8, color=WARM, drop=.6, spread=110, size=.14):
    """Small arm light that washes whatever hangs below it."""
    cbox(-.05, .05, -.05, .05, 0, .02, .006, BLACK)
    tube([(0, 0, .01), (0, .10, reach * .5), (0, .08, reach)], .010, 6, BLACK)
    with place(0, .06, reach, rx=-.5):
        lathe([(.070, -.07), (.05, .0), (.025, .03), (0, .03)], 12, BLACK)
        lathe([(0, -.055), (.062, -.068)], 12, '#ffe2b4', 'emit')
    lamp((0, -.02, reach + .02), (0, -drop, .02), (size, size), power, color, spread, 'DISK')


# ---------------------------------------------------------------------------
# The doorway in each shop's left wall. The trophy room starts behind it.
# ---------------------------------------------------------------------------
ARCH = (.78, 2.42)     # half width and height of the opening


def arch(S, z, frame, accent='team', light=WARM):
    w, h = ARCH
    with place(S['x0'], 0, z, ry=PI / 2):
        inside = '#26292d'
        quad((-w, 0, 0), (-w, 0, -.30), (-w, h, -.30), (-w, h, 0), inside)
        quad((w, 0, -.30), (w, 0, 0), (w, h, 0), (w, h, -.30), inside)
        quad((-w, h, -.30), (w, h, -.30), (w, h, 0), (-w, h, 0), inside)
        quad((-w, 0, 0), (w, 0, 0), (w, 0, -.30), (-w, 0, -.30), inside)
        for x0, x1, y0, y1 in ((-w - .15, -w, 0, h + .15), (w, w + .15, 0, h + .15), (-w, w, h, h + .15)):
            box(x0, x1, y0, y1, 0, .07, frame, 'gloss', skip='nb')
        for x0, x1, y0, y1 in ((-w - .19, -w - .15, 0, h + .19), (w + .15, w + .19, 0, h + .19), (-w - .15, w + .15, h + .15, h + .19)):
            box(x0, x1, y0, y1, 0, .05, '#777777', accent, skip='nb')
        box(-w, w, h - .012, h, -.05, -.02, '#ffe3b8', 'emit', skip='tn')
        lamp((0, h - .03, -.03), (0, 0, .25), (w * 1.8, .03), 9, light, 150)
        for x in (-.5, .5):
            with place(x, h + .62, 0):
                spot_arm(.46, 11, light, 1.6, 95)
    anchor('arch', p=[S['x0'], 0, z], w=w, h=h)


# ---------------------------------------------------------------------------
# Grassroots: a rented two-bay block building
# ---------------------------------------------------------------------------
def floor_text(text, size, x, z, color, ry=0, font='barlowcondensed-800.ttf'):
    """Painted floor lettering as flat geometry."""
    curve = bpy.data.curves.new('floor text', 'FONT')
    curve.body, curve.size, curve.align_x, curve.align_y = text, size, 'CENTER', 'CENTER'
    curve.font = bpy.data.fonts.load(str(ROOT / 'assets/fonts' / font), check_existing=True)
    curve.resolution_u = 3
    ob = bpy.data.objects.new('floor text', curve)
    bpy.context.scene.collection.objects.link(ob)
    mesh = ob.to_mesh()
    verts = [(v.co.x, .004, -v.co.y) for v in mesh.vertices]
    faces = [list(p.vertices) for p in mesh.polygons]
    with place(x, 0, z, ry=ry):
        add(verts, faces, color, 'mark')
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)


def floor_line(x0, x1, z0, z1, color, group='mark', lift=0):
    quad((x0, .003 + lift, z1), (x1, .003 + lift, z1), (x1, .003 + lift, z0), (x0, .003 + lift, z0), color, group)


def shell(S):
    """Floor, walls, ceiling, doors and frames shared by every shop."""
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    dw, dh = S['door']
    with prop('floor', 1.45):
        pads = [(cx - S['pad'][0] / 2, cx + S['pad'][0] / 2) for cx in S['bays']] if 'pad' in S else []
        xs = sorted({x0, x1, *[v for p in pads for v in p]})
        zs = [zf, S['pad'][1], zb] if pads else [zf, zb]
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(zs, zs[1:]):
                inside = c == zf and any(p[0] <= a and b <= p[1] for p in pads)
                quad((a, 0, d), (b, 0, d), (b, 0, c), (a, 0, c), S['pad'][2] if inside else S['floor'], 'floor')
    with prop('threshold', .8):
        for cx in S['bays']:
            quad((cx - dw / 2, 0, zf), (cx + dw / 2, 0, zf), (cx + dw / 2, 0, zf - .35), (cx - dw / 2, 0, zf - .35), S['floor'], 'floor')
    holes = [(cx - dw / 2, cx + dw / 2, 0, dh) for cx in S['bays']]
    for name, weight, args in (('wall front', 1.0, ('x', zf, x0, x1, S['bands'], holes, 1)), ('wall back', 1.0, ('x', zb, x0, x1, S['bands'], (), -1)),
                               ('wall left', 1.0, ('z', x0, zf, zb, S['bands'], [(S['arch'] - ARCH[0], S['arch'] + ARCH[0], 0, ARCH[1])], 1)), ('wall right', .7, ('z', x1, zf, zb, S['bands'], (), -1))):
        with prop(name, weight):
            wall(*args)
    with prop('ceiling', .35):
        quad((x0, h, zf), (x1, h, zf), (x1, h, zb), (x0, h, zb), S['deck'])
    with prop('door frames', .8):
        for cx in S['bays']:
            door_frame(cx, dw, dh, zf, .30, S['reveal'], h, not S.get('straight'))
    for i, cx in enumerate(S['bays']):
        with prop(f'door {i + 1}', 1.0, part='door' if i == 0 else 'room'):
            with place(cx, 0, zf - .08):
                sectional_door(dw - .01, dh, S['doorstyle'], S['sections'])
        anchor('bays', x=cx, z=S['carz'])
        lamp((cx, dh * .62, zf + .10), (cx, dh * .4, zf + 2), (dw * .8, .3), 2.2, DUSK, 170)
        lamp((cx, .035, zf + .03), (cx, .0, zf + 1.2), (dw * .9, .03), 3.2, DUSK, 170)
    with prop('skirting', .6):
        for a, b in [(x0, S['bays'][0] - dw / 2)] + [(S['bays'][i] + dw / 2, S['bays'][i + 1] - dw / 2) for i in range(len(S['bays']) - 1)] + [(S['bays'][-1] + dw / 2, x1)]:
            box(a, b, 0, .10, zf, zf + .015, S['skirt'], skip='nb')
        box(x0, x1, 0, .10, zb - .015, zb, S['skirt'], skip='sb')
        for a, b in ((zf, S['arch'] - ARCH[0] - .15), (S['arch'] + ARCH[0] + .15, zb)):
            box(x0, x0 + .015, 0, .10, a, b, S['skirt'], skip='lb')


def grassroots():
    S = dict(x0=-6.5, x1=9.6, zf=-6.0, zb=7.0, h=4.2, bays=[2.4, 7.0], carz=-1.35, arch=4.05, door=(3.5, 3.0), sections=5,
             floor='#77746c', deck='#26241f', reveal='#6f6c64', skirt='#26272a',
             bands=[(0, 1.16, '#363a3f', 'block'), (1.16, 1.24, '#a3202d', 'block'), (1.24, 4.2, '#a19d90', 'block')],
             doorstyle=dict(door='#b4b1a6', trim='#8c897f', window=3))
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    shell(S)
    with prop('joists', .35):
        for z in np.arange(zf + .9, zb, 1.45):
            box(x0, x1, h - .26, h, z - .035, z + .035, '#4d3d29', 'wood', skip='t')
        for x in (-2.0, 4.7):
            box(x - .07, x + .07, h - .44, h - .26, zf, zb, '#463726', 'wood')
    with prop('shop lights', .5):
        for x, z, p, lit in ((2.4, -3.1, 95, 2), (2.4, .7, 110, 2), (7.0, -3.1, 34, 1), (7.0, .7, 60, 2), (-2.7, 3.6, 80, 2), (-3.2, -1.2, 46, 1)):
            hanging_tubes(x, 3.32, z, 1.32, h - .26, p, lit=lit)
    lamp(((x0 + x1) / 2, h - .5, (zf + zb) / 2), ((x0 + x1) / 2, 0, (zf + zb) / 2), (x1 - x0 - 1, zb - zf - 1), 62, (.80, .88, 1.0), 180)
    lamp(((x0 + x1) / 2, 2.6, (zf + zb) / 2), ((x0 + x1) / 2, h, (zf + zb) / 2), (x1 - x0 - 2, zb - zf - 2), 20, TUBE, 180)
    with prop('bay paint', .8):
        for cx in S['bays']:
            for x in (cx - 1.72, cx + 1.72):
                floor_line(x - .045, x + .045, -4.2, 1.6, '#b9b4a2')
        floor_text('2', 2.5, 7.0, -1.3, '#b9b4a2')
        floor_text('1', 2.5, 2.4, -1.3, '#b9b4a2')
    with prop('door lights', .8):
        for x in (1.6, 3.2):
            with place(x, 3.70, zf):
                spot_arm(.50, 12, WARM, .9)
    # back wall: tires and pit equipment, pegboard and bench, then the season whiteboard
    with prop('tire wall', 1.45):
        with place(-4.80, 0, zb - .02, ry=PI):
            tire_wall(3, 2, PINE, 'wood')
            with place(0, 1.74, 0):
                gear_shelf(2.30, .32, PLY, 'wood')
            face_anchor('gear', -.42, 1.10, .25, 3.1, 2.2)
    with prop('pit gear', 1.45):
        with place(-3.12, 0, zb, ry=PI):
            with place(0, 1.28, 0):
                gun_board(.86, .92, 2, PLY, '#6d4f2e')
            for x in (-.22, .13):
                with place(x, 0, .24, ry=PI / 2 - .5):
                    dump_can()
        with place(-3.32, 0, zb - 1.02, ry=PI - .55):
            race_jack()
        for x in (-3.15, -4.35, -5.35):
            with place(x, 2.78, zb, ry=PI):
                spot_arm(.62, 19, WARM, 1.5, 120)
    with prop('pegboard', 1.3):
        with place(-.55, 1.22, zb, ry=PI):
            pegboard(2.3, 1.15)
    with prop('tool chest', 1.3):
        with place(-1.15, 0, zb - .04, ry=PI):
            tool_chest(1.05, 1.02, .50, '#a3202d', [2, 1, 1, 1, 1.4])
        with place(-.02, 0, zb - .04, ry=PI):
            tool_chest(.80, .86, .48, '#30353b', [1.6, 1, 1, 1])
        with place(-1.30, 1.034, zb - .30, ry=PI + .3):
            for i, x in enumerate((-.2, -.12, .16)):
                cyl(x, 0, .02, .022, .07, 8, CHROME, 'gloss')
            box(.0, .10, 0, .03, -.05, .16, '#b59a3c')
    with prop('season board', 1.2):
        with place(4.7, 2.36, zb, ry=PI):
            W, H = 3.36, 1.82
            box(-W / 2 - .06, W / 2 + .06, -H / 2 - .06, H / 2 + .06, .02, .08, '#0f1113', 'gloss', skip='n')
            quad((-W / 2, -H / 2, .082), (W / 2, -H / 2, .082), (W / 2, H / 2, .082), (-W / 2, H / 2, .082), '#ffffff', 'board')
            face_anchor('board', 0, 0, .082, W, H)
            for x in (-.95, .95):
                with place(x, H / 2 + .14, 0):
                    spot_arm(.60, 20, TUBE, 1.0, 120, .2)
    with prop('bench', 1.1):
        with place(4.35, 0, zb, ry=PI):
            workbench(2.7)
            with place(1.05, .92, .40):
                vise()
            with place(-.55, .92, .30, ry=.3):
                cbox(-.16, .16, 0, .17, -.10, .10, .01, '#2d5f8a', 'gloss')
                tube([(-.10, .17, 0), (-.10, .23, 0), (.10, .23, 0), (.10, .17, 0)], .008, 6, CHROME)
            with place(.25, .92, .34):
                lathe([(.16, 0), (.17, .012), (.17, .05), (.12, .06), (.04, .05), (0, .05)], 16, '#70757a', 'gloss')
            for i, (x, c) in enumerate(((-1.0, '#c9a227'), (-1.14, '#b3202f'), (-.86, '#d6d4cb'))):
                cyl(x, .92, .22, .05, .15, 10, c, 'gloss')
            for x, hh, c in ((-.85, .30, '#8b6b42'), (-.30, .22, '#2d5f8a'), (.45, .28, '#957549')):
                box(x - .22, x + .22, .235, .235 + hh, .08, .46, c, skip='b')
    with prop('tires', 1.0):
        for x, z, n in ((7.35, 6.12, 4), (8.15, 6.2, 4), (8.95, 6.12, 3)):
            with place(x, 0, z - .35):
                tire_stack(n)
        with place(6.62, .335, 6.45, ry=.35, rz=0):
            with place(rx=PI / 2 - .22):
                tire()
    # left wall: sponsor banners, then the way into the trophy room
    with prop('banners', 1.35):
        for i, (z, y, w, bh) in enumerate(((-.35, 2.42, 2.55, 1.28), (-2.30, 2.62, 1.10, .66), (-2.30, 1.86, 1.10, .66))):
            with place(x0, y, z, ry=PI / 2):
                banner(w, bh, i)
        for z, p in ((-.95, 18), (.25, 18), (-2.30, 14)):
            with place(x0, 3.22, z, ry=PI / 2):
                spot_arm(.62, p, WARM, 1.0, 120)
    with prop('trophy doorway', 1.3):
        arch(S, S['arch'], '#3a3128')
    with prop('left wall bits', .9):
        with place(x0, 2.95, 1.75, ry=PI / 2):
            clock()
        with place(x0 + .02, 0, 5.95, ry=PI / 2):
            drum('#2f4f6e')
        with place(x0 + .55, 0, 2.15, ry=PI / 2 - .2):
            engine_on_stand()
    # front wall: office corner, reel and breaker panel
    with prop('office', 1.3):
        with place(-4.75, 0, zf):
            with place(0, 1.42, 0):
                window(1.55, 1.0)
            with place(-.02, 0, .06):
                cbox(-.85, .85, .72, .76, 0, .74, .008, '#6b4a2c', 'wood')
                box(-.83, -.40, .02, .72, .03, .70, '#4b5258', 'gloss', skip='bt')
                for i in range(3):
                    box(-.80, -.43, .06 + i * .22, .25 + i * .22, .70, .712, '#555d64', 'gloss', skip='n')
                    box(-.68, -.55, .19 + i * .22, .205 + i * .22, .712, .735, CHROME, 'gloss', skip='n')
                for z in (.06, .66):
                    cube(.80, .36, z, .05, .72, .05, '#4b5258', skip='tb')
                box(-.40, .80, .30, .70, .04, .06, '#4b5258')
                with place(0, .76, 0):
                    with place(.0, 0, .24, ry=-.06):
                        monitor(.50, .31, .10, 0)
                    cbox(-.23, .21, 0, .02, .43, .57, .004, '#22252a')
                    cbox(.28, .335, 0, .025, .46, .55, .01, '#22252a')
                    with place(.62, 0, .18, ry=-.6):
                        desk_lamp(17)
                    with place(-.46, 0, .52):
                        mug('#b3202f')
                    paper(.58, .52, ry=.2, n=3)
                    paper(-.60, .30, ry=-.15, n=14)
                    paper(-.60, .30, ry=.1, n=1, color='#d8b24a')
            lamp((.3, 3.4, 1.5), (.1, .6, .4), (1.6, 1.0), 26, WARM, 130)
            with place(-.62, 0, 1.36, ry=PI - .75):
                office_chair()
        with place(x0 + .30, 0, zf + .02):
            file_cabinet(color='#5c665e')
        with place(x0, 1.45, -4.35, ry=PI / 2):
            corkboard(1.35, .90)
            with place(0, .98, 0):
                spot_arm(.50, 13, WARM, 1.0, 120)
    with prop('front wall bits', .9):
        with place(-2.55, 1.75, zf):
            breaker_panel(h - 2.3)
        with place(-1.55, 1.62, zf):
            hose_reel()
        with place(4.70, 1.05, zf):
            extinguisher()
        with place(4.70, 2.30, zf):
            panel_board()
    with prop('floor gear', 1.1):
        with place(.05, 0, -2.6, ry=.5):
            floor_jack()
        for x, z in ((-.35, -3.55), (-.75, -3.35)):
            with place(x, 0, z):
                jack_stand()
        with place(-1.75, 0, zf + .42):
            dump_can()
        with place(-2.10, 0, zf + .38):
            dump_can()
        with place(x1 - .34, 0, 1.8):
            drum('#8a2430')
    with prop('shelving', .8):
        with place(x1, 0, -2.4, ry=-PI / 2):
            shelf_unit(2.6, 2.1, .50, 5)
            for k, x in enumerate((-.85, -.15, .55)):
                with place(x, 2.10 + .128, .27, ry=k):
                    tire()
    S['glow'] = dict(sky='#16273d', horizon='#4d6c93')
    return S


def panel_board():
    """Keys and a car cover hook between the doors."""
    box(-.24, .24, -.16, .16, 0, .02, PLY, 'wood', skip='n')
    for i in range(4):
        x = -.165 + i * .11
        cyl(x, .05, .02, .006, .035, 6, CHROME, axis='z')
        box(x - .012, x + .012, -.06 - .01 * (i % 2), .045, .035, .041, ['#c9a227', CHROME, '#c9a227', RED][i], 'gloss', skip='n')


# ---------------------------------------------------------------------------
# Props for the two bigger shops
# ---------------------------------------------------------------------------
def truss(z, x0, x1, y, h, color, step=1.25):
    """Open steel joist across the shop."""
    strut((x0, y, z), (x1, y, z), .07, color)
    strut((x0, y + h, z), (x1, y + h, z), .07, color)
    n = int((x1 - x0) / step)
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        strut((a, y + h, z), ((a + b) / 2, y, z), .032, color)
        strut(((a + b) / 2, y, z), (b, y + h, z), .032, color)


def ribs(length, y0, y1, step, color, skip=()):
    """Standing seams on a metal wall. Runs along x from 0 and faces +z."""
    n = int(length / step)
    for i in range(1, n):
        x = i * length / n
        if any(a < x < b for a, b in skip):
            continue
        with prop('seam', part='thin'):
            box(x - .012, x + .012, y0, y1, 0, .012, color, skip='nb')


def partition(length, base, top, color, frame, panes, door=None):
    """Office wall: solid below, window frames above. Runs along x from 0."""
    step = length / panes
    for i in range(panes):
        a, b = i * step, (i + 1) * step
        if i != door:
            box(a, b, 0, base, -.05, .05, color, skip='b')
            box(a, b, base, base + .05, -.07, .07, frame)
    for i in range(panes + 1):
        low = 0 if door in (i, i - 1) else base
        cube(i * step, (low + top) / 2, 0, .05, top - low, .07, frame, skip='b')
    box(0, length, top - .07, top + .05, -.06, .06, frame)


def exec_desk(w, d, top, body, group='wood', leg=.46):
    cbox(-w / 2, w / 2, .705, .76, -d / 2, d / 2, .010, top, group)
    for s in (-1, 1):
        x = s * (w / 2 - leg / 2 - .04)
        cbox(x - leg / 2, x + leg / 2, .03, .705, -d / 2 + .05, d / 2 - .08, .010, body, group)
    cbox(-w / 2 + .05, w / 2 - .05, .14, .705, d / 2 - .12, d / 2 - .07, .008, body, group)


def wall_tv(w, h, cell=0):
    cbox(-w / 2 - .02, w / 2 + .02, -h / 2 - .02, h / 2 + .02, .02, .06, .006, '#0f1113', 'gloss')
    quad((-w / 2, -h / 2, .062), (w / 2, -h / 2, .062), (w / 2, h / 2, .062), (-w / 2, h / 2, .062), '#ffffff', 'screen',
         uv=[(cell, 0), (cell + .999, 0), (cell + .999, 1), (cell, 1)])


def laptop(color='#a3a9ae'):
    cbox(-.17, .17, 0, .016, -.12, .12, .004, color, 'gloss')
    box(-.15, .15, .016, .018, -.10, .05, BLACK, skip='b')
    with place(0, .014, -.118, rx=-.30):
        cbox(-.17, .17, 0, .228, -.010, .002, .004, color, 'gloss')
        box(-.155, .155, .012, .216, .002, .004, '#1d3550', skip='n')
        box(-.028, .028, .088, .144, -.0115, -.010, '#777777', 'team', skip='s')


def credenza(w, h, d, color, doors=3, group='wood', top=None):
    cbox(-w / 2, w / 2, .08, h, 0, d, .008, color, group)
    box(-w / 2 + .04, w / 2 - .04, 0, .08, .03, d - .04, BLACK, skip='tb')
    cw = (w - .04) / doors
    for i in range(doors):
        x0 = -w / 2 + .02 + i * cw
        box(x0 + .008, x0 + cw - .008, .10, h - .03, d, d + .014, color, group, skip='n')
        cube(x0 + cw - .06, h * .62, d + .022, .012, .14, .016, CHROME, 'gloss', skip='n')
    if top:
        cbox(-w / 2 - .01, w / 2 + .01, h, h + .03, 0, d + .02, .005, top, group)


def binders(x, y, z, n, colors=('#b3202f', '#2d5f8a', '#d6d4cb', '#2b2f34')):
    for i in range(n):
        h = .27 + .03 * ((i * 7) % 3)
        box(x + i * .062, x + i * .062 + .052, y, y + h, z, z + .24, colors[(i * 5) % len(colors)], skip='b')


def flag_frame(w, h, frame='#17191c'):
    """Framed checkered flag."""
    box(-w / 2 - .03, w / 2 + .03, -h / 2 - .03, h / 2 + .03, 0, .03, frame, 'gloss', skip='n')
    box(-w / 2, w / 2, -h / 2, h / 2, .03, .032, '#d9d7cf', skip='n')
    cols, rows = 6, 4
    cw, ch = (w - .12) / cols, (h - .12) / rows
    for i in range(cols):
        for k in range(rows):
            if (i + k) % 2:
                x, y = -w / 2 + .06 + i * cw, -h / 2 + .06 + k * ch
                quad((x, y, .0335), (x + cw, y, .0335), (x + cw, y + ch, .0335), (x, y + ch, .0335), '#17191c')


def plant(h=1.15, pot='#2b2f34'):
    lathe([(0, 0), (.15, 0), (.19, .34), (.17, .34), (.16, .30), (0, .30)], 14, [pot] * 4 + ['#2a2018'])
    for i in range(13):
        a, lean, tall = i * 2.4, .16 + .20 * ((i * 5) % 7) / 7, h * (.62 + .38 * ((i * 3) % 5) / 5)
        dx, dz, sx, sz = math.cos(a) * lean, math.sin(a) * lean, -math.sin(a) * .045, math.cos(a) * .045
        base, mid, tip = (dx * .12, .30, dz * .12), (dx * .7, .30 + (tall - .30) * .62, dz * .7), (dx * 1.5, tall, dz * 1.5)
        left, right = (mid[0] - sx, mid[1], mid[2] - sz), (mid[0] + sx, mid[1], mid[2] + sz)
        add([base, right, tip, left], [[0, 1, 2, 3], [3, 2, 1, 0]], '#3f6b41' if i % 3 else '#55824e')


def pit_cart(w=2.0, d=.86, screens=3):
    """Rolling pit box: drawers below, canopy and timing screens above."""
    for x in (-w / 2 + .16, w / 2 - .16):
        for z in (.14, d - .14):
            caster(x, z, .075)
    cbox(-w / 2, w / 2, .16, 1.04, 0, d, .02, '#777777', 'teamgloss')
    cw = (w - .14) / 2
    for c in range(2):
        x0 = -w / 2 + .05 + c * (cw + .04)
        for k, (y0, y1) in enumerate(((.22, .45), (.47, .65), (.67, .82), (.84, .98))):
            box(x0, x0 + cw, y0, y1, d, d + .016, '#25292d', 'gloss', skip='n')
            box(x0 + .10, x0 + cw - .10, y1 - .045, y1 - .025, d + .016, d + .040, CHROME, 'gloss', skip='n')
    cbox(-w / 2 - .02, w / 2 + .02, 1.04, 1.08, -.02, d + .03, .008, '#1d2023')
    for x in (-w / 2 + .05, w / 2 - .05):
        for z in (.05, d - .05):
            cube(x, 1.72, z, .045, 1.28, .045, '#c3c8cc', 'gloss', skip='tb')
    cbox(-w / 2 - .12, w / 2 + .12, 2.36, 2.46, -.10, d + .22, .02, '#777777', 'teamgloss')
    cube(0, 1.98, .10, w - .10, .05, .05, '#2b2f34')
    for i in range(screens):
        with place((i - (screens - 1) / 2) * (w - .2) / screens, 1.50, .15, rx=-.06):
            monitor(.52, .33, 0, 0, stand=False)


def tire_rack(w, rows=2, seg=13):
    for x in (-w / 2, w / 2):
        for z in (.10, .62):
            cube(x, rows * .42 + .10, z, .05, rows * .84 + .2, .05, '#4b5258', skip='b')
    n = int(w / .30)
    for r in range(rows):
        y = .16 + r * .84
        for z in (.16, .56):
            cube(0, y, z, w, .05, .04, '#b3202f')
        for i in range(n):
            x = -w / 2 + (i + .5) * w / n
            with place(x, y + .335, .36, ry=PI / 2):
                with place(rx=PI / 2):
                    tire(seg, wheel=i == n - 1)


# ---------------------------------------------------------------------------
# Challenger: a leased three-bay metal building with a painted floor and an office
# ---------------------------------------------------------------------------
def challenger():
    S = dict(x0=-7.4, x1=13.0, zf=-6.6, zb=7.6, h=4.9, bays=[2.2, 6.5, 10.8], carz=-1.75, arch=5.15, door=(3.7, 3.3), sections=5, wear=.30,
             floor='#565c61', pad=(3.84, 2.35, '#858c90'), deck='#4a5157', reveal='#3a4046', skirt='#1f2225',
             bands=[(0, 1.12, '#31373d', 'flat'), (1.12, 1.27, '#777777', 'team'), (1.27, 4.9, '#aeb3b5', 'flat')],
             doorstyle=dict(door='#b9bec1', trim='#3a4046', glass=(2, 3)),
             look=dict(floorGloss=.05, floorBlur=2.2, floorEdge=.50, floorDetail=.45,
                       car=dict(sky='#f1f5fb', ground='#45484b', fill=.78, key='#ffffff', keyPower=.92, rim='#9cbce8', rimPower=.34)))
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    bays = S['bays']
    shell(S)
    with prop('joists', .3):
        for z in np.arange(zf + 1.2, zb, 2.35):
            truss(z, x0, x1, h - .78, .62, '#6d757b')
    with prop('seams', .5):
        seam = '#989ea1'
        with place(x0, 0, zf):
            ribs(x1 - x0, 1.27, h, .62, seam, [(cx - x0 - 1.9, cx - x0 + 1.9) for cx in bays])
        with place(x1, 0, zb, ry=PI):
            ribs(x1 - x0, 1.27, h, .62, seam)
        with place(x0, 0, zb, ry=PI / 2):
            ribs(zb - zf, 1.27, h, .62, seam, [(zb - S['arch'] - ARCH[0] - .2, zb - S['arch'] + ARCH[0] + .2)])
        with place(x1, 0, zf, ry=-PI / 2):
            ribs(zb - zf, 1.27, h, .62, seam)
    with prop('led bars', .5):
        for cx in bays:
            for dx in (-1.0, 1.0):
                led_bar(cx + dx, 3.95, -1.4, 3.2, h - .78, 120)
        for x, p in ((-4.4, 78), (1.0, 56), (5.2, 50), (10.6, 70)):
            led_bar(x, 3.95, 4.3, 2.4, h - .78, p, axis='x')
        led_bar(-1.9, 3.95, -1.2, 2.4, h - .78, 46)
    cx, cz = (x0 + x1) / 2, (zf + zb) / 2
    lamp((cx, h - .9, cz), (cx, 0, cz), (x1 - x0 - 1, zb - zf - 1), 170, LED, 180)
    lamp((cx, 2.8, cz), (cx, h, cz), (x1 - x0 - 2, zb - zf - 2), 60, LED, 180)
    with prop('floor paint', .7):
        for i, bx in enumerate(bays):
            for x in (bx - 1.96, bx + 1.88):
                floor_line(x, x + .08, zf + .02, 2.39, '#e3e6e6')
            floor_line(bx - 1.96, bx + 1.96, 2.31, 2.39, '#e3e6e6')
            floor_text(str(i + 1), 1.15, bx, 1.72, '#e3e6e6')
        floor_line(x0 + 4.1, x1, 2.62, 2.80, '#777777', 'teammark')
    with prop('door lights', .8):
        for x in (-.9, .9):
            with place(bays[0] + x, 4.10, zf):
                spot_arm(.55, 18, LED, .9)
    # back wall: tires and pit equipment, tool run, season board
    with prop('tire wall', 1.45):
        with place(-5.00, 0, zb - .02, ry=PI):
            tire_wall(3, 2, '#777777', 'teamgloss', '#2b3137')
            with place(0, 1.78, 0):
                gear_shelf(2.30)
            face_anchor('gear', -.45, 1.15, .25, 4.4, 2.3)
    with prop('pit gear', 1.45):
        with place(-2.86, 0, zb, ry=PI):
            with place(.10, 1.20, 0):
                gun_board(1.42, 1.02, 3, '#3d444b', '#22262a')
            with place(-.38, 0, .10):
                bottle_cart()
            for x in (.16, .50):
                with place(x, 0, .24, ry=PI / 2 - .5):
                    dump_can()
        with place(-6.50, 0, zb - .14, ry=PI + .16):
            pit_sign()
        with place(-3.30, 0, zb - 1.05, ry=PI - .55):
            race_jack()
        for x, p in ((-2.45, 24), (-3.25, 24), (-4.45, 26), (-5.55, 26)):
            with place(x, 2.95, zb, ry=PI):
                spot_arm(.70, p, LED, 1.6, 125, .2)
    with prop('tool run', 1.1):
        with place(-.78, 0, zb - .04, ry=PI):
            tool_chest(1.75, 1.10, .58, '#777777', [2, 1.4, 1, 1, 1], 'teamgloss', cols=2)
        with place(1.45, 0, zb, ry=PI):
            workbench(2.3, top='#9aa0a4', legs='#2f353a', group='gloss')
            with place(.85, .92, .38):
                vise()
            with place(-.70, .92, .30, ry=.25):
                cbox(-.16, .16, 0, .17, -.10, .10, .01, '#2d5f8a', 'gloss')
                tube([(-.10, .17, 0), (-.10, .23, 0), (.10, .23, 0), (.10, .17, 0)], .008, 6, CHROME)
            for x, hh, c in ((-.80, .28, '#957549'), (-.20, .22, '#2b2f34'), (.45, .28, '#8b6b42')):
                box(x - .22, x + .22, .235, .235 + hh, .08, .46, c, skip='b')
        with place(1.45, 1.36, zb, ry=PI):
            pegboard(2.2, 1.10, '#3d444b', '#22262a')
    with prop('season board', 1.2):
        with place(5.25, 2.62, zb, ry=PI):
            W, H = 3.9, 2.1
            box(-W / 2 - .07, W / 2 + .07, -H / 2 - .07, H / 2 + .07, 0, .05, '#1d2023', 'gloss', skip='n')
            quad((-W / 2, -H / 2, .052), (W / 2, -H / 2, .052), (W / 2, H / 2, .052), (-W / 2, H / 2, .052), '#ffffff', 'board')
            face_anchor('board', 0, 0, .052, W, H)
            for x in (-1.15, 1.15):
                with place(x, H / 2 + .18, 0):
                    spot_arm(.62, 24, LED, 1.1, 120, .2)
        for x, c, g in ((4.45, '#2b2f34', 'gloss'), (6.05, '#777777', 'teamgloss')):
            with place(x, 0, zb - .04, ry=PI):
                tool_chest(1.50, .94, .54, c, [1.6, 1.2, 1, 1], g, cols=2)
    with prop('tires', .9):
        with place(9.6, 0, zb, ry=PI):
            tire_rack(3.0)
        with place(12.2, 0, zb - .05, ry=PI):
            drum('#2f4f6e')
    # left wall: sponsor panels, then the way into the trophy room
    with prop('sponsor panels', 1.35):
        for i, (z, y, w, bh) in enumerate(((1.35, 2.44, 2.50, 1.26), (-.62, 2.80, 1.16, .54), (-1.90, 2.80, 1.16, .54), (-.62, 2.08, 1.16, .54), (-1.90, 2.08, 1.16, .54))):
            with place(x0, y, z, ry=PI / 2):
                panel_sign(w, bh, i)
        for z, p in ((.72, 15), (1.98, 15), (-.62, 13), (-1.90, 13)):
            with place(x0, 3.62, z, ry=PI / 2):
                spot_arm(.80, p, WARM, 1.2, 125, .2)
    with prop('trophy doorway', 1.3):
        arch(S, S['arch'], '#22262a', light=LED)
    with prop('engine', .9):
        with place(x0 + .75, 0, 2.95, ry=PI / 2 - .25):
            engine_on_stand()
    # front left corner: the office
    ox, oz = -3.4, -3.15
    with prop('office walls', .8):
        with place(x0, 0, oz):
            partition(ox - x0, 1.02, 2.62, '#3a4148', '#17191c', 4, door=2)
        with place(ox, 0, oz, ry=PI / 2):
            partition(oz - zf, 1.02, 2.62, '#3a4148', '#17191c', 3)
        box(x0, ox + .08, 2.67, 2.75, zf, oz + .08, '#2f353a')
        for x, z in ((-6.1, -4.1), (-4.6, -5.5)):
            box(x - .60, x + .60, 2.655, 2.672, z - .15, z + .15, '#f4f9ff', 'emit', skip='tnsrl')
            lamp((x, 2.64, z), (x, 0, z), (1.2, .3), 24, TUBE, 160)
        for i, (x, z, w, c) in enumerate(((-6.6, -5.6, .6, '#8b6b42'), (-5.8, -5.9, .5, '#957549'), (-6.3, -4.6, .5, '#7d5f3a'), (-4.4, -4.4, .6, '#8b6b42'))):
            cube(x, 2.75 + w * .35, z, w, w * .7, w * .8, c, skip='b')
    with prop('office', 1.3):
        with place(-5.4, 0, zf):
            floor_line(x0 + 5.4, ox + 5.4, 0, oz - zf, '#39414a')
            with place(-.62, 1.22, 0):
                window(1.75, 1.12, frame='#d4d7d8')
            with place(1.16, 1.78, 0):
                wall_tv(1.02, .60)
            with place(1.14, 0, 0):
                credenza(1.30, .70, .42, '#5a3c26', 3)
                binders(-.58, .70, .08, 7)
                with place(.42, .70, .22):
                    lathe([(0, 0), (.05, 0), (.05, .01), (.012, .03), (.012, .10), (.055, .16), (.06, .20), (0, .17)], 14, '#d9ad52', 'gloss')
            with place(-.10, 0, 1.52):
                exec_desk(1.95, .84, '#6b4a2e', '#4c3320')
                with place(-.35, .76, -.08, ry=PI - .45):
                    monitor(.52, .32, .10, 0)
                with place(.70, .76, -.12, ry=-.7):
                    desk_lamp(13)
                cbox(-.30, .14, .76, .775, -.36, -.22, .004, '#22252a')
                paper(.34, .10, ry=.16, n=3)
                paper(-.78, .06, ry=-.2, n=12)
                for y, c in ((.80, '#d8b24a'),):
                    paper(-.78, .06, ry=.06, n=1, color=c)
                with place(.10, .76, .22):
                    mug('#b3202f')
            with place(-.12, 0, .74, ry=.12):
                office_chair('#1d2023', .80)
            with place(-1.72, 0, .30):
                plant()
        with place(x0, 1.70, -4.75, ry=PI / 2):
            flag_frame(.95, .66)
    # front wall and loose gear
    with prop('front wall bits', .9):
        with place(-.35, 1.75, zf):
            breaker_panel(h - 2.3)
        with place(-1.15, 1.62, zf):
            hose_reel()
        for cx2 in (4.35, 8.65):
            with place(cx2, 1.05, zf):
                extinguisher()
    with prop('pit cart', 1.0):
        with place(ox + .10, 0, -4.85, ry=PI / 2):
            pit_cart()
    with prop('floor gear', 1.1):
        with place(-.35, 0, -2.9, ry=.5):
            floor_jack()
        for x, z in ((-.75, -3.9), (-1.15, -3.7)):
            with place(x, 0, z):
                jack_stand()
        for x in (-1.75, -2.1):
            with place(x, 0, zf + .40):
                dump_can()
    with prop('shelving', .8):
        for z in (-3.2, -.2):
            with place(x1, 0, z, ry=-PI / 2):
                shelf_unit(2.6, 2.1, .50, 5)
    S['glow'] = dict(sky='#16273d', horizon='#4d6c93')
    return S


# ---------------------------------------------------------------------------
# Premier: a purpose-built four-bay team shop
# ---------------------------------------------------------------------------
def hex_lights(cx, cz, w, d, y, top, side=.60, tube=.045):
    """Honeycomb of light tubes over one bay. Every shared edge is built once."""
    edges = {}
    dx, dz = side * math.sqrt(3), side * 1.5
    for r in range(-6, 7):
        for c in range(-6, 7):
            hx, hz = c * dx + (dx / 2 if r % 2 else 0), r * dz
            if abs(hx) > w / 2 or abs(hz) > d / 2:
                continue
            ring = [(hx + side * math.sin(PI / 3 * k), hz + side * math.cos(PI / 3 * k)) for k in range(6)]
            for a, b in zip(ring, ring[1:] + ring[:1]):
                edges[tuple(sorted(((round(a[0], 3), round(a[1], 3)), (round(b[0], 3), round(b[1], 3)))))] = (a, b)
    for (ax, az), (bx, bz) in edges.values():
        length = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / length, (bz - az) / length
        nx, nz = -uz * tube / 2, ux * tube / 2
        ax, az, bx, bz = cx + ax + ux * .03, cz + az + uz * .03, cx + bx - ux * .03, cz + bz - uz * .03
        low = [(ax - nx, y, az - nz), (bx - nx, y, bz - nz), (bx + nx, y, bz + nz), (ax + nx, y, az + nz)]
        high = [(px, y + tube, pz) for px, _, pz in low]
        add(low + high, [[0, 1, 2, 3], [0, 4, 5, 1], [2, 6, 7, 3]], '#f6faff', 'emit')
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = cx + sx * w * .40, cz + sz * d * .42
            strut((x, y + tube, z), (x, top, z), .012, '#2a2e32')
    return len(edges)


def halo_panel(w, h, cell, power, color=LED):
    """Sponsor panel standing off the wall with light spilling out behind it."""
    with place(0, 0, .07):
        panel_sign(w, h, cell, frame='#14171a')
    lamp((0, 0, .065), (0, 0, 0), (w + .02, h + .02), power, color, 180)


def slats(w, h, step=.085, color='#6b4a2e'):
    n = int(w / step)
    for i in range(n):
        x = -w / 2 + (i + .5) * w / n
        box(x - .021, x + .021, 0, h, .02, .055, color, skip='nb')
    box(-w / 2, w / 2, 0, h, 0, .02, '#1a1c1e', skip='nb')


def speedway_window(w, h):
    """Big office window over the track at dusk: grandstand, light towers and the front stretch."""
    def pane(x0, x1, y0, y1, low, high, z=.012):
        quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (low, low, high, high), 'doorglass')
    L, R = -w / 2, w / 2
    pane(L, R, h * .46, h, '#8fabc9', '#1a2d49')
    pane(L, R, h * .18, h * .46, '#1b232d', '#26313f')
    pane(L, R, h * .13, h * .18, '#b9c0c4', '#dfe3e4', .016)
    pane(L, R, 0, h * .13, '#3a4149', '#555e68')
    quad((L + w * .16, h * .18, .014), (L + w * .84, h * .18, .014), (L + w * .78, h * .56, .014), (L + w * .24, h * .50, .014), ('#27303c', '#27303c', '#3d4b5c', '#3d4b5c'), 'doorglass')
    r = np.random.default_rng(12)
    for _ in range(90):
        x, y = L + w * r.uniform(.24, .78), h * r.uniform(.21, .49)
        c = str(r.choice(['#8393a6', '#a9b4c0', '#b5525d', '#5c6c80']))
        quad((x, y, .015), (x + .012, y, .015), (x + .012, y + .010, .015), (x, y + .010, .015), c, 'doorglass')
    for k in (.10, .37, .64, .91):
        x = L + w * k
        pane(x - .008, x + .008, h * .18, h * .80, '#141b24', '#141b24', .016)
        for row in range(2):
            for col in range(5):
                a, b = x - .085 + col * .036, h * .80 + row * .032
                pane(a, a + .028, b, b + .024, '#ffffff', '#ffffff', .018)
    for x0, x1, y0, y1 in ((L - .05, R + .05, h, h + .05), (L - .05, R + .05, -.05, 0), (L - .05, L, 0, h), (R, R + .05, 0, h), (-w / 6 - .015, -w / 6 + .015, 0, h), (w / 6 - .015, w / 6 + .015, 0, h)):
        box(x0, x1, y0, y1, 0, .06, '#17191c', skip='n')
    lamp((0, h / 2, .05), (0, h / 2 - .4, 1), (w * .9, h * .9), 9, DUSK, 170)


def premier():
    S = dict(x0=-8.6, x1=18.0, zf=-7.2, zb=8.4, h=5.8, bays=[2.2, 6.6, 11.0, 15.4], carz=-2.2, arch=5.60, door=(3.8, 3.6), sections=5, wear=0,
             floor='#3c4247', pad=(3.90, 2.30, '#2f3439'), deck='#1b1e21', reveal='#1d2023', skirt='#121416', teamtone=(.20, .10, .10),
             bands=[(0, 3.62, '#3d444a', 'flat'), (3.62, 4.82, '#777777', 'team'), (4.82, 5.8, '#22262a', 'flat')],
             doorstyle=dict(door='#2a2e32', trim='#17191c', glass=(1, 2, 3, 4)), straight=True,
             look=dict(floorGloss=.075, floorBlur=1.5, floorEdge=.72, floorDetail=.12, top=4.4, open=[-1.4, 2.2, 1.2], lit=['board'],
                       car=dict(sky='#f3f7ff', ground='#3c4045', fill=.66, key='#ffffff', keyPower=1.0, rim='#bcd4ff', rimPower=.55, blur=1.7)))
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    bays, (dw, dh) = S['bays'], S['door']
    ox, oz = -3.6, -3.2
    shell(S)
    with prop('joists', .25):
        for z in np.arange(zf + 1.3, zb, 2.6):
            truss(z, x0, x1, h - .62, .50, '#2b3034', 1.5)
    # a line of light under the team color band runs around the whole shop
    with prop('light line', .4):
        y = 3.585
        box(x0, x1, y, y + .035, zb - .05, zb, '#f4f9ff', 'emit', skip='srlb')
        box(x0, x0 + .05, y, y + .035, oz, zb, '#f4f9ff', 'emit', skip='lnsb')
        box(x1 - .05, x1, y, y + .035, zf, zb, '#f4f9ff', 'emit', skip='rnsb')
        box(ox, x1, dh + .10, dh + .135, zf, zf + .05, '#f4f9ff', 'emit', skip='nrlb')
        for a, b, size, p in (((4.7, y, zb - .07), (4.7, y, zb), (26, .05), 120), ((x0 + .07, y, 2.6), (x0, y, 2.6), (.05, 11.4), 60), ((x1 - .07, y, .6), (x1, y, .6), (.05, 15), 60)):
            lamp((a[0], a[1], a[2]), (a[0] + (b[0] - a[0]) * .6, 0, a[2] + (b[2] - a[2]) * .6), size, p, LED, 170)
    with prop('hex lights', .4):
        for cx in bays:
            hex_lights(cx, -1.9, 3.5, 5.0, 4.36, h - .62)
            lamp((cx, 4.30, -1.9), (cx, 0, -1.9), (3.3, 5.0), 255, LED, 165)
    with prop('led bars', .4):
        for x, p in ((-5.4, 130), (-1.9, 100), (3.4, 70), (7.4, 70), (12.2, 70), (16.0, 60)):
            led_bar(x, 4.36, 5.0, 2.6, h - .62, p, axis='x')
        led_bar(-3.4, 4.36, 1.0, 2.6, h - .62, 70)
    cx, cz = (x0 + x1) / 2, (zf + zb) / 2
    lamp((cx, h - .8, cz), (cx, 0, cz), (x1 - x0 - 1, zb - zf - 1), 170, LED, 180)
    with prop('floor paint', .7):
        for i, bx in enumerate(bays):
            for x in (bx - 1.99, bx + 1.91):
                floor_line(x, x + .08, zf + .02, 2.36, '#e9ebeb')
            floor_line(bx - 1.99, bx + 1.99, 2.28, 2.36, '#e9ebeb')
            floor_text(str(i + 1), 1.2, bx, 1.66, '#e9ebeb')
        floor_line(x0 + 4.6, x1, 2.62, 2.88, '#777777', 'teammark')
        floor_line(x0 + 4.6, x1, 2.94, 2.98, '#e9ebeb')
    # over the doors: the team name in lights
    with prop('team sign', 1.0):
        with place((bays[1] + bays[2]) / 2, 4.22, zf):
            panel_sign(6.0, .86, 0, '#121416', glow=True)
            lamp((0, 0, .10), (0, -.5, 1.5), (5.8, .8), 70, (1, .5, .45), 180)
    # back wall: tires and pit equipment, the season wall, the team name and race gear
    with prop('tire wall', 1.5):
        with place(-5.62, 0, zb - .02, ry=PI):
            tire_wall(4, 3, '#1d2023', 'gloss', '#31373c', strip=11)
            face_anchor('gear', -.75, 1.25, .25, 5.6, 2.5)
        lamp((-5.62, 1.2, zb - .02), (-5.62, 1.2, zb), (3.4, 2.6), 26, LED, 180)
    with prop('pit gear', 1.45):
        with place(-3.10, 0, zb, ry=PI):
            with place(0, 1.26, 0):
                gun_board(1.70, 1.10, 4, '#31373c', '#121416')
            cbox(-.86, .86, 2.40, 2.46, 0, .26, .008, '#121416', 'gloss')
            box(-.82, .82, 2.388, 2.40, .20, .23, '#f6f9ff', 'emit')
            lamp((0, 2.37, .21), (0, 1.6, .08), (1.6, .03), 26, LED, 165)
            with place(-.55, 0, .10):
                bottle_cart(('#2f7a4b', '#2d5f8a'))
            box(-.10, .84, .16, .20, .06, .44, '#1d2023', 'gloss')
            for x in (-.06, .80):
                for z in (.09, .41):
                    cube(x, .08, z, .04, .16, .04, '#1d2023', 'gloss', skip='tb')
            for x in (.06, .37, .68):
                with place(x, .20, .24, ry=PI / 2 - .5):
                    dump_can()
        with place(-7.48, 0, zb - .14, ry=PI + .14):
            pit_sign(2.2)
        for x, turn in ((-3.28, -.50), (-3.98, -.42)):
            with place(x, 0, zb - 1.02, ry=PI + turn):
                race_jack()
    with prop('season board', 1.2):
        with place(5.0, 2.36, zb, ry=PI):
            W, H = 4.3, 2.32
            box(-W / 2 - .06, W / 2 + .06, -H / 2 - .06, H / 2 + .06, .03, .09, '#0f1113', 'gloss', skip='n')
            quad((-W / 2, -H / 2, .092), (W / 2, -H / 2, .092), (W / 2, H / 2, .092), (-W / 2, H / 2, .092), '#ffffff', 'board')
            face_anchor('board', 0, 0, .092, W, H)
            lamp((0, 0, .028), (0, 0, 0), (W + .1, H + .1), 42, LED, 180)
        for x in (.55, 4.15, 5.85):
            with place(x, 0, zb - .04, ry=PI):
                tool_chest(1.62, 1.0, .58, '#777777' if x > 1 else '#1f2327', [2, 1.4, 1, 1, 1], 'teamgloss' if x > 1 else 'gloss', cols=2)
    with prop('race gear', 1.0):
        with place(11.2, 4.22, zb, ry=PI):
            panel_sign(6.0, .86, 0, '#121416', glow=True)
            lamp((0, 0, .10), (0, -.5, 1.5), (5.8, .8), 70, (1, .5, .45), 180)
        with place(10.0, 0, zb - .12, ry=PI):
            pit_cart()
        with place(13.0, 0, zb - .12, ry=PI):
            pit_cart()
        with place(16.3, 0, zb, ry=PI):
            tire_rack(2.7, 2, 11)
    # left wall: the way into the trophy room, then the sponsor wall
    with prop('trophy doorway', 1.4):
        arch(S, S['arch'], '#121416', 'teamgloss')
        with place(x0, 0, S['arch'], ry=PI / 2):
            for x in (-1.22, 1.22):
                box(x - .025, x + .025, .10, 2.85, 0, .04, '#ffe3b8', 'emit', skip='n')
                lamp((x, 1.5, .06), (x, 1.5, 1), (.04, 2.6), 10, WARM, 170)
    with prop('sponsor panels', 1.35):
        c = 2.20
        for i, (z, y, w, bh) in enumerate([(2.22, c, 2.70, 1.72)] + [(.08, c + dy, 1.22, .50) for dy in (.61, 0, -.61)] + [(-1.22, c + dy, 1.08, .50) for dy in (.61, 0, -.61)]):
            with place(x0, y, z, ry=PI / 2):
                halo_panel(w, bh, i, 30 if i == 0 else 9)
        for z, p in ((1.5, 22), (2.9, 22), (.08, 19), (-1.22, 19)):
            with place(x0, 3.44, z, ry=PI / 2):
                spot_arm(.95, p, LED, 1.25, 125, .2)
    with prop('engines', .9):
        with place(x0 + .80, 0, .10, ry=PI / 2 - .25):
            engine_on_stand()
    # front left corner: the owner's office behind glass
    with prop('office walls', .8):
        with place(x0, 0, oz):
            partition(ox - x0, .10, 2.94, '#17191c', '#17191c', 4, door=2)
        with place(ox, 0, oz, ry=PI / 2):
            partition(oz - zf, .10, 2.94, '#17191c', '#17191c', 3)
        box(x0, ox + .08, 2.99, 3.08, zf, oz + .08, '#2a2e32')
        box(x0, ox, 2.975, 2.99, zf, oz, '#c9cbcc', skip='tnsrl')
        for z in (-4.35, -5.75):
            box(x0 + .9, ox - .9, 2.955, 2.975, z - .035, z + .035, '#fff3df', 'emit', skip='tnsrl')
            lamp((-6.1, 2.94, z), (-6.1, 0, z), (3.2, .07), 52, WARM, 165)
    with prop('office', 1.3):
        with place(-6.1, 0, zf):
            floor_line(x0 + 6.1, ox + 6.1, 0, oz - zf, '#4a3626', 'wood')
            with place(-.60, 1.04, 0):
                speedway_window(2.9, 1.60)
            with place(1.62, 1.84, 0):
                wall_tv(1.10, .66)
            with place(1.62, 0, 0):
                credenza(1.42, .74, .46, '#24282c', 3, 'gloss', '#6b4a2e')
                with place(-.42, .77, .24, ry=.3):
                    steering_wheel()
                binders(.08, .77, .10, 7, ('#17191c', '#d6d4cb', '#b3202f', '#3a3f45'))
            lamp((1.62, 2.86, .9), (1.62, .7, .1), (1.2, .10), 26, WARM, 120)
            with place(-.15, 0, 1.80):
                exec_desk(2.30, .98, '#7a5334', '#1d2023', leg=.52)
                with place(-.30, .76, -.18, ry=PI + .22):
                    laptop()
                with place(.82, .76, -.16, ry=-.7):
                    desk_lamp(15)
                paper(.34, .16, ry=.16, n=3)
                paper(-.88, .10, ry=-.2, n=10)
                with place(.10, .76, .24):
                    mug('#b3202f')
                with place(-.62, .76, .22, ry=.3):
                    lathe([(0, 0), (.05, 0), (.05, .012), (.012, .03), (.012, .11), (.055, .17), (.062, .22), (0, .19)], 16, '#d9ad52', 'gloss')
            lamp((-.2, 2.86, 1.9), (-.2, .7, 1.9), (1.9, .5), 48, WARM, 130)
            with place(-.28, 0, .94, ry=.10):
                office_chair('#17191c', .84)
            with place(-2.12, 0, .42):
                plant(1.45, '#17191c')
        with place(x0, 0, -5.2, ry=PI / 2):
            slats(3.9, 2.94)
            with place(.35, 1.78, .06):
                flag_frame(1.15, .80)
    with prop('front wall bits', .9):
        with place(-1.2, 0, zf + .42):
            dump_can()
        with place(-1.6, 0, zf + .42):
            dump_can()
        with place(-2.75, 0, zf + .06):
            tool_chest(1.35, 1.0, .56, '#777777', [2, 1.4, 1, 1, 1], 'teamgloss', cols=2)
        for cx2 in (4.4, 8.8, 13.2):
            with place(cx2, 1.05, zf):
                extinguisher()
    with prop('floor gear', 1.1):
        with place(-.75, 0, -3.1, ry=.5):
            floor_jack()
    with prop('shelving', .8):
        for z in (-4.6, -1.6, 1.4):
            with place(x1, 0, z, ry=-PI / 2):
                shelf_unit(2.7, 2.4, .55, 5, '#22262a')
    S['glow'] = dict(sky='#16273d', horizon='#4d6c93')
    return S


# ---------------------------------------------------------------------------
# Trophy room: a dark half circle lined with shelves, built to be stacked
# ---------------------------------------------------------------------------
def polar(a, y, r):
    """A point around the middle of the room. Angle 0 is straight ahead as you walk in."""
    return (r * math.sin(a), y, -r * math.cos(a))


def arc(a0, a1, y0, y1, r0, r1, color, group='flat', skip='', seg=6):
    """A box bent around the middle of the room. Its front faces the middle."""
    for k in range(seg):
        b0, b1 = a0 + (a1 - a0) * k / seg, a0 + (a1 - a0) * (k + 1) / seg
        v = [(b0, y0, r1), (b1, y0, r1), (b1, y1, r1), (b0, y1, r1), (b0, y0, r0), (b1, y0, r0), (b1, y1, r0), (b0, y1, r0)]
        hide = skip + ('l' if k else '') + ('r' if k < seg - 1 else '')
        add([polar(*p) for p in v], [BOX[q] for q in BOX if q not in hide], color, group)


def plate(y, r0, edge, color, group, up=True, marks=()):
    """Floor or ceiling, from a round hole of radius r0 out to the walls."""
    turns = sorted({round(-PI + 2 * PI * k / 48, 5) for k in range(49)} | {round(m, 5) for m in marks})
    for a, b in zip(turns, turns[1:]):
        p = [polar(a, y, r0), polar(b, y, r0), polar(b, y, edge(b)), polar(a, y, edge(a))]
        quad(*(p if up else p[::-1]), color, group)


def disc(y, r, color, group='flat', up=True, seg=48):
    for k in range(seg):
        a, b = -PI + 2 * PI * k / seg, -PI + 2 * PI * (k + 1) / seg
        add([(0, y, 0), polar(a, y, r), polar(b, y, r)], [[0, 2, 1] if up else [0, 1, 2]], color, group)


def trophy_room():
    """One floor. The page stacks copies of it, one below the other."""
    R, H, CEIL, CZ, FRONT = 5.2, 4.1, 3.6, -3.5, -.30
    WELL, IN, OUT_R, STEPS = 1.52, .78, 1.46, 20
    S = dict(annex=True, x0=-R, x1=R, zf=CZ - R, zb=FRONT, h=CEIL, parts=('room', 'decal', 'stairs', 'rail', 'cap', 'lid', 'seal', 'seat'),
             ghosts=('rail', 'cap', 'lid', 'seal', 'seat'), teamtone=(.24, .06, .07),
             look=dict(floorGloss=.07, floorBlur=2.0, floorEdge=.62, floorDetail=.25, solid=True),
             plan=dict(floor=H, ceiling=CEIL, center=[0, CZ], radius=R, well=WELL))
    front = FRONT - CZ
    corner = math.atan2(R, -front)

    def edge(a):
        if abs(a) <= PI / 2 + 1e-4:
            return R
        return min(R / max(1e-6, abs(math.sin(a))), front / max(1e-6, -math.cos(a)))
    marks = (corner, -corner, PI / 2, -PI / 2)
    dark, trim, walnut, strip = '#1b1e22', '#2a2e33', '#5e4330', '#ffe0ae'
    warm = (1.0, .76, .48)
    with place(0, 0, CZ):
        with prop('floor', 1.2):
            plate(0, WELL, edge, '#2b2d30', 'floor', True, marks)
        with prop('ceiling', .5):
            plate(CEIL, WELL, edge, dark, 'flat', False, marks)
            for a in (-60, -30, 0, 30, 60):
                x, _, z = polar(math.radians(a), 0, 2.75)
                cyl(x, CEIL - .03, z, .075, .03, 14, trim)
                with place(x, CEIL - .031, z, rx=PI):
                    lathe([(0, 0), (.055, 0)], 12, strip, 'emit')
                lamp((x, CEIL - .04, z), (x, 0, z), (.12, .12), 16, warm, 110, 'DISK')
        # five cases around the half circle, three lit shelves each
        half, post, deep = math.radians(18), math.radians(1.5), .52
        levels, TOP, CASE = (.74, 1.54, 2.34), 3.14, 3.40
        spots = {}
        for c in range(5):
            mid = math.radians((c - 2) * 36)
            a0, a1 = mid - half + post, mid + half - post
            with prop(f'case {c + 1}', 1.5):
                arc(a0, a1, .62, TOP + .06, R - .03, R, walnut, 'wood', skip='nbtlr')
                arc(a0, a1, .10, .70, R - deep - .06, R, trim, 'gloss', skip='nblr')
                arc(a0, a1, 0, .10, R - deep + .02, R, '#0f1113', skip='nbtlr')
                arc(a0, a1, TOP, CASE, R - deep - .06, R, '#777777', 'team', skip='ntlr')
                arc(a0, a1, CASE, CEIL, R - deep - .02, R, dark, skip='nbtlr')
                for i, y in enumerate(levels):
                    arc(a0, a1, y - .045, y, R - deep - (0 if i else .06), R - .03, walnut, 'wood', skip='nlr' if i else 'nblr')
                    top = levels[i + 1] - .045 if i < 2 else TOP
                    arc(a0, a1, top - .014, top, R - deep + .03, R - deep + .065, strip, 'emit', skip='ntlr')
                    for k in (-.5, .5):
                        a = mid + k * (half - post)
                        with place(*polar(a, 0, R - deep + .07), ry=-a):
                            lamp((0, top - .03, 0), (0, y + .05, -.20), (1.30, .03), 15, warm, 150)
                    for k in range(4):
                        a = mid + math.radians((k - 1.5) * 7.6)
                        spots[c, i, k] = dict(p=[round(v, 3) for v in world(polar(a, y, R - .28))], n=[round(-math.sin(a), 4), 0, round(math.cos(a), 4)])
            with prop(f'post {c + 1}', 1.0):
                for a in ((mid - half, mid + half) if c == 0 else (mid + half,)):
                    arc(max(a - post, -PI / 2), min(a + post, PI / 2), 0, CASE, R - deep - .10, R, trim, 'gloss', skip='nbt', seg=1)
        # Four places to a shelf, left to right. The shelves fill from the case straight ahead, middle shelf first.
        ANCHORS['trophies'] = [spots[c, i, k] for c in (2, 1, 3, 0, 4) for i in (1, 2, 0) for k in range(4)]
        # the stairwell, lit from above and from the edge of every third tread
        lamp((0, CEIL - .02, 0), (0, 0, 0), (2.6, 2.6), 46, warm, 120, 'DISK')
        with prop('stairs', .8, part='stairs'):
            turn, rise = 2 * PI / STEPS, H / STEPS
            for k in range(STEPS):
                a, y = PI + k * turn, (k + 1) * rise
                arc(a, a + turn + .05, y - .045, y, IN, OUT_R, '#4a3626', 'wood', seg=2)
                arc(a + .012, a + .024, y - .052, y - .044, IN + .05, OUT_R - .05, strip, 'emit', skip='tlr', seg=1)
                if k % 3 == 1:
                    lamp(polar(a + .1, y - .07, 1.12), polar(a - .5, y - 1.2, 1.12), (.5, .05), 3.2, warm, 160)
            for r in (IN, OUT_R):
                for k in range(STEPS * 2):
                    a, b = PI + k * turn / 2, PI + (k + 1) * turn / 2
                    ya, yb = k * rise / 2, (k + 1) * rise / 2
                    for f, rr in ((1, r + .012), (-1, r - .012)):
                        p = [polar(a, ya - .04, rr), polar(b, yb - .04, rr), polar(b, yb + .20, rr), polar(a, ya + .20, rr)]
                        quad(*(p[::-1] if f > 0 else p), trim, 'gloss')
                    quad(polar(a, ya + .20, r - .012), polar(b, yb + .20, r - .012), polar(b, yb + .20, r + .012), polar(a, ya + .20, r + .012), trim, 'gloss')
                tube([polar(PI + k * turn / 2, k * rise / 2 + 1.02, r) for k in range(STEPS * 2 + 1)], .016, 6, CHROME, 'gloss')
                for k in range(STEPS):
                    a = PI + (k + .5) * turn
                    strut(polar(a, (k + .5) * rise + .12, r), polar(a, (k + .5) * rise + 1.02, r), .012, '#3a3f45')
        with prop('rail', 1.0, part='rail'):
            gap, r = math.radians(27), WELL + .07
            arc(-PI, PI, CEIL - H, 0, WELL, WELL + .01, '#22262a', 'gloss', skip='nbt', seg=48)
            arc(-PI, PI, -.05, -.035, WELL - .004, WELL, strip, 'emit', skip='nbt', seg=48)
            arc(-PI, PI, 0, .012, WELL, WELL + .12, trim, 'gloss', skip='nb', seg=48)
            ring = [-PI + gap + (2 * PI - 2 * gap) * k / 40 for k in range(41)]
            tube([polar(a, 1.02, r) for a in ring], .022, 8, CHROME, 'gloss')
            for y in (.28, .52, .77):
                tube([polar(a, y, r) for a in ring], .006, 4, '#6d747a')
            for a in ring[::4]:
                strut(polar(a, 0, r), polar(a, 1.02, r), .026, '#2a2d31')
        with prop('cap', 1.0, part='cap'):
            disc(0, WELL, '#2b2d30', 'floor')
        with prop('lid', .6, part='lid'):
            disc(CEIL, WELL, dark, up=False)
            arc(-PI, PI, CEIL - .02, CEIL, 1.02, 1.06, strip, 'emit', skip='tn', seg=48)
        # with no stairs yet, a round bench keeps the middle of the room
        with prop('seat', 1.2, part='seat'):
            lathe([(.74, 0), (.74, .10)], 40, '#0f1113')
            lathe([(.74, .10), (.88, .10), (.93, .15), (.94, .30), (.90, .39), (.82, .425), (.06, .41), (0, .395)], 40, '#1d1512')
            lathe([(.885, .115), (.90, .105), (.90, .135)], 40, CHROME, 'gloss')
    # straight sides, and the wall you come in through
    w, h = ARCH
    with prop('front wall', .8):
        wall('x', FRONT, -R, R, [(0, CEIL, '#1c1f22', 'flat')], [(-w, w, 0, h)], -1)
        for x0, x1, y0, y1 in ((-w - .10, -w, 0, h + .10), (w, w + .10, 0, h + .10), (-w, w, h, h + .10)):
            box(x0, x1, y0, y1, FRONT - .05, FRONT, trim, 'gloss', skip='sb')
        for x0, x1, y0, y1 in ((-w - .13, -w - .10, 0, h + .13), (w + .10, w + .13, 0, h + .13), (-w - .10, w + .10, h + .10, h + .13)):
            box(x0, x1, y0, y1, FRONT - .03, FRONT, strip, 'emit', skip='s')
    long = FRONT - CZ
    for side in (-1, 1):
        with prop('side wall', .9):
            with place(side * R, 0, (CZ + FRONT) / 2, ry=-side * PI / 2):
                slats(long, CASE, .10, '#3b2a1d')
                box(-long / 2, long / 2, CASE, CEIL, 0, .06, dark, skip='nt')
                box(-long / 2, long / 2, CASE - .015, CASE, .03, .06, strip, 'emit', skip='nt')
                lamp((0, CASE - .02, .10), (0, 0, .10), (long * .95, .04), 20, warm, 130)
                cbox(-.95, .95, .36, .46, .18, .62, .02, '#777777', 'teamgloss')
                for x in (-.7, .7):
                    box(x - .03, x + .03, 0, .36, .22, .58, trim, 'gloss', skip='tb')
    lamp((0, h - .04, FRONT - .12), (0, 0, FRONT - .5), (w * 1.8, .04), 5, warm, 150)
    with prop('seal', 1.0, part='seal'):
        with place(0, 0, FRONT - .012, ry=PI):
            slats(w * 2, h, .10, '#3b2a1d')
    return S


# ---------------------------------------------------------------------------
# Paint booth: a bright, clean room with one car in it
# ---------------------------------------------------------------------------
def paint_booth():
    S = dict(annex=True, x0=-3.5, x1=3.5, zf=-6.2, zb=4.6, h=3.35, parts=('room', 'decal'), ghosts=(),
             look=dict(floorGloss=.06, floorBlur=1.8, floorEdge=.60, floorDetail=.35,
                       car=dict(sky='#f6f9ff', ground='#70767b', fill=.80, key='#ffffff', keyPower=.80, rim='#ffffff', rimPower=.50, blur=1.5)))
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    white, seam, steel = '#d9dcdd', '#a7adb1', '#8d9297'
    grates = ((-1.28, -.62), (.62, 1.28))
    with prop('floor', 1.5):
        xs = [x0, -1.28, -.62, .62, 1.28, x1]
        for a, b in zip(xs, xs[1:]):
            for c, d in ((zf, -3.1), (3.1, zb)) if (a, b) in grates else ((zf, zb),):
                quad((a, 0, d), (b, 0, d), (b, 0, c), (a, 0, c), '#74797d', 'floor')
    with prop('grates', .7):
        for a, b in grates:
            quad((a, -.10, 3.1), (b, -.10, 3.1), (b, -.10, -3.1), (a, -.10, -3.1), '#1a1c1e')
            for x in (a, b - .03, (a + b) / 2 - .015):
                box(x, x + .03, -.03, 0, -3.1, 3.1, steel, 'gloss', skip='nsb')
            for z in np.arange(-3.06, 3.1, .115):
                box(a + .03, b - .03, -.03, -.004, z, z + .022, steel, skip='rlb')
    bands = [(0, .16, '#3a4046', 'flat'), (.16, 1.02, white, 'gloss'), (1.02, 1.10, '#777777', 'team'), (1.10, h, white, 'gloss')]
    with prop('walls', 1.0):
        wall('x', zf, x0, x1, bands)
        wall('x', zb, x0, x1, bands, [(-1.95, 1.95, 0, 2.62)], -1)
        wall('z', x0, zf, zb, bands)
        wall('z', x1, zf, zb, bands, (), -1)
    # A seam is cut where the wall's bands meet: a piece takes the light of the one band behind it.
    with prop('seams', .4, 'thin'):
        for z in np.arange(zf + 1.2, zb, 1.2):
            for x, s in ((x0, 1), (x1, -1)):
                for a, b in ((.16, 1.02), (1.02, 1.10), (1.10, 2.5)):
                    box(min(x, x + s * .006), max(x, x + s * .006), a, b, z - .010, z + .010, seam, skip='tb')
        for x in (-2.3, 2.3):
            for a, b in ((.16, 1.02), (1.02, 1.10), (1.10, h)):
                box(x - .010, x + .010, a, b, zb - .006, zb, seam, skip='tbs')
    with prop('ceiling', .7):
        quad((x0, h, zf), (x1, h, zf), (x1, h, zb), (x0, h, zb), '#e9ebec')
        for x in (-1.95, -.65, .65, 1.95):
            box(x - .022, x + .022, h - .03, h, zf, zb, steel, skip='tns')
        for z in np.arange(zf + 1.35, zb, 1.35):
            box(-1.95, 1.95, h - .028, h, z - .022, z + .022, steel, skip='trl')
    lamp((0, h - .05, (zf + zb) / 2), (0, 0, (zf + zb) / 2), (3.8, zb - zf - 1), 120, LED, 180)
    # light banks: angled along the top of each side, and a lower run level with the windows
    with prop('light banks', .8):
        run = zb - zf - .6
        long = run / 4
        for side in (-1, 1):
            for k in range(4):
                z = zf + .3 + (k + .5) * long
                with place(side * (x1 - .30), h - .36, z, ry=-side * PI / 2):
                    with place(rx=PI / 4):
                        box(-long / 2 + .05, long / 2 - .05, -.30, .30, -.05, 0, '#b9bec2', skip='n')
                        quad((-long / 2 + .10, -.25, .004), (long / 2 - .10, -.25, .004), (long / 2 - .10, .25, .004), (-long / 2 + .10, .25, .004), '#f6faff', 'emit')
                        lamp((0, 0, .03), (0, 0, 1), (long - .2, .5), 48, LED, 170)
                with place(side * x1, 1.62, z, ry=-side * PI / 2):
                    box(-long / 2 + .05, long / 2 - .05, -.16, .16, 0, .03, '#b9bec2', skip='n')
                    quad((-long / 2 + .10, -.11, .034), (long / 2 - .10, -.11, .034), (long / 2 - .10, .11, .034), (-long / 2 + .10, .11, .034), '#f6faff', 'emit')
                    lamp((0, 0, .06), (0, 0, 1), (long - .2, .22), 15, LED, 170)
    with prop('booth doors', 1.2):
        with place(0, 0, zb, ry=PI):
            for k in range(3):
                x = (k - 1) * 1.30
                box(x - .64, x + .64, .03, 2.60, -.04, .03, white, 'gloss', skip='nb')
                box(x - .42, x + .42, 1.22, 2.30, .03, .045, '#3a4046', 'gloss', skip='n')
                quad((x - .37, 1.27, .047), (x + .37, 1.27, .047), (x + .37, 2.25, .047), (x - .37, 2.25, .047), '#1b2129', 'gloss')
                box(x - .50, x + .50, .30, .94, .03, .036, seam, skip='n')
                for r in range(6):
                    box(x - .46, x + .46, .36 + r * .095, .40 + r * .095, .036, .05, steel, skip='nlr')
            for x in (-.59, .71):
                cube(x, 1.12, .07, .035, .34, .035, '#2a2d31', 'gloss')
            for a, b, c, d in ((-2.06, -1.95, 0, 2.73), (1.95, 2.06, 0, 2.73), (-1.95, 1.95, 2.62, 2.73)):
                box(a, b, c, d, 0, .06, '#777777', 'teamgloss', skip='nb')
    # what a painter keeps at hand, along the right side
    with prop('paint cart', 1.3):
        with place(2.72, 0, 3.15, ry=-PI / 2 + .5):
            for y in (.16, .86):
                cbox(-.55, .55, y - .03, y, -.28, .28, .006, '#2a2e32', 'gloss')
            for x in (-.52, .52):
                for z in (-.25, .25):
                    cube(x, .47, z, .035, .80, .035, '#2a2e32', 'gloss', skip='tb')
                    caster(x, z)
            tones = ['#c91f39', '#2f6fc4', '#e3a91f', '#2f9a4c', '#f5f5f2', '#ef6c21', '#252b33']
            for tone, (x, z) in zip(tones, ((-.42, -.12), (-.22, -.12), (-.02, -.12), (.18, -.12), (.38, -.12), (-.32, .10), (-.10, .10))):
                cyl(x, .86, z, .078, .16, 16, CHROME, 'gloss')
                cyl(x, .885, z, .0795, .10, 16, tone, 'gloss', cap=False)
                cyl(x, 1.02, z, .066, .004, 16, tone, 'gloss')
            for x, c in ((-.36, CHROME), (-.10, '#8f979d'), (.16, CHROME), (.40, '#3a4046')):
                cyl(x, .16, 0, .11, .24, 16, c, 'gloss')
            with place(.24, .86, .12, ry=.5):
                cyl(-.02, .10, 0, .024, .15, 10, CHROME, 'gloss', axis='x')
                cyl(.03, .12, 0, .045, .11, 14, CHROME, 'gloss')
                cbox(-.02, .015, 0, .10, -.014, .014, .005, '#2a2d31', 'gloss')
    with prop('air line', 1.0):
        with place(x1, 1.25, 1.75, ry=-PI / 2):
            cube(0, 0, .03, .42, .56, .05, '#b9bec2', 'gloss', skip='n')
            with place(0, -.04, .07):
                hose_coil(.17, RED, 4)
            for x in (-.11, .11):
                cyl(x, .20, .055, .050, .035, 16, '#e9ebec', 'gloss', axis='z')
        with place(x1, 0, .55, ry=-PI / 2):
            with place(0, 0, .26):
                gas_bottle('#b3202f', 1.05)
    return S


# ---------------------------------------------------------------------------
# Tunnel: where cars line up under the grandstand before a race. preview.html only.
# ---------------------------------------------------------------------------
# Half the width, where the walls stop, half the flat roof, and the height. Eight cars park here with room between them.
TUNNEL_W, TUNNEL_EAVE, TUNNEL_ROOF, TUNNEL_H = 12.6, 3.8, 9.0, 6.4


def tunnel_shape(inset=0):
    """The outline of the tunnel seen end on, from the left wall's foot over the roof to the right."""
    slope = math.atan2(TUNNEL_H - TUNNEL_EAVE, TUNNEL_W - TUNNEL_ROOF)
    k = inset * math.tan((PI / 2 - slope) / 2)
    m = inset * math.tan(slope / 2)
    half = [(-TUNNEL_W + inset, 0), (-TUNNEL_W + inset, TUNNEL_EAVE + k), (-TUNNEL_ROOF + m, TUNNEL_H - inset)]
    return half + [(-x, y) for x, y in reversed(half)]


def light_rib(z, depth=.40, power=46, color=LED):
    """A steel frame around the tunnel with a line of light on both sides of its inner edge."""
    O, I, L = tunnel_shape(), tunnel_shape(.30), tunnel_shape(.38)
    a, b = z - depth / 2, z + depth / 2
    for i in range(5):
        (ox, oy), (px, py), (ix, iy), (jx, jy), (lx, ly), (mx, my) = O[i], O[i + 1], I[i], I[i + 1], L[i], L[i + 1]
        quad((ox, oy, b), (ix, iy, b), (jx, jy, b), (px, py, b), '#23272b')
        quad((ix, iy, a), (ox, oy, a), (px, py, a), (jx, jy, a), '#23272b')
        quad((ix, iy, b), (ix, iy, a), (jx, jy, a), (jx, jy, b), '#23272b')
        # the lit bar stands just inside the frame
        low = .22 if i in (0, 4) else 0
        la, lb = (ly + low if i == 0 else ly), (my + low if i == 4 else my)
        for s, zz in ((1, z + .06), (-1, z - .06)):
            pts = [(ix, la, zz), (lx, la, zz), (mx, lb, zz), (jx, lb, zz)] if i in (0, 4) else [(ix, iy, zz), (lx, ly, zz), (mx, my, zz), (jx, jy, zz)]
            quad(*(pts if s > 0 else [pts[1], pts[0], pts[3], pts[2]]), '#f6faff', 'emit')
        quad((lx, la, z + .06), (lx, la, z - .06), (mx, lb, z - .06), (mx, lb, z + .06), '#f6faff', 'emit')
        cx, cy, long = (lx + mx) / 2, (ly + my) / 2, math.hypot(mx - lx, my - ly)
        nx, ny = (my - ly) / long, -(mx - lx) / long
        LIGHTS.append(dict(pos=Vector((cx + nx * .03, cy + ny * .03, z)), target=Vector((cx + nx * 2, cy + ny * 2, z)), size=(long - .1, .12),
                           power=power * long / 4, color=color, spread=175, shape='RECTANGLE', when='room', along=(mx - lx, my - ly)))


def tunnel():
    S = dict(annex=True, x0=-TUNNEL_W, x1=TUNNEL_W, zf=-22.0, zb=19.5, h=TUNNEL_H, parts=('room', 'decal'), ghosts=(),
             look=dict(floorGloss=.055, floorBlur=2.5, floorEdge=.62, floorDetail=.35,
                       car=dict(sky='#f1f6ff', ground='#33373c', fill=.60, key='#ffffff', keyPower=.95, rim='#b9d2ff', rimPower=.75, blur=1.6)))
    x0, x1, zf, zb, h = S['x0'], S['x1'], S['zf'], S['zb'], S['h']
    with prop('floor', 1.5):
        quad((x0, 0, zb), (x1, 0, zb), (x1, 0, zf), (x0, 0, zf), '#343a3f', 'floor')
        quad((-7.6, 0, zf), (7.6, 0, zf), (7.6, 0, zf - 1.2), (-7.6, 0, zf - 1.2), '#4a5157', 'floor')
    bands = [(0, .62, '#2a2e32', 'flat'), (.62, 1.02, RED, 'gloss'), (1.02, 1.08, '#d9dcdd', 'gloss'), (1.08, TUNNEL_EAVE, '#4a5157', 'flat')]
    with prop('walls', 1.0):
        wall('z', x0, zf, zb, bands)
        wall('z', x1, zf, zb, bands, (), -1)
        quad((x0, TUNNEL_EAVE, zb), (x0, TUNNEL_EAVE, zf), (-TUNNEL_ROOF, h, zf), (-TUNNEL_ROOF, h, zb), '#33393e')
        quad((x1, TUNNEL_EAVE, zf), (x1, TUNNEL_EAVE, zb), (TUNNEL_ROOF, h, zb), (TUNNEL_ROOF, h, zf), '#33393e')
        quad((-TUNNEL_ROOF, h, zf), (TUNNEL_ROOF, h, zf), (TUNNEL_ROOF, h, zb), (-TUNNEL_ROOF, h, zb), '#1d2125')
        wall('x', zb, x0, x1, [(0, h, '#23272b', 'flat')], (), -1)
    # joints between the concrete wall sections
    with prop('joints', .3, 'thin'):
        for z in np.arange(zf + 1.6, zb, 3.9):
            for x, s in ((x0, 1), (x1, -1)):
                box(min(x, x + s * .008), max(x, x + s * .008), 1.10, TUNNEL_EAVE, z - .02, z + .02, '#2b3035', skip='tb')
    ribs = list(np.arange(zf + 1.1, zb, 3.9))
    with prop('ribs', .8):
        for z in ribs:
            light_rib(float(z))
    # red and white kerb along both walls, with a red line of light above it
    with prop('kerb', .9):
        n = int((zb - zf) / 1.0)
        for side in (-1, 1):
            a, b = sorted((side * (x1 - .02), side * (x1 - .54)))
            for k in range(n):
                z = zf + k * (zb - zf) / n
                box(a, b, 0, .075, z, z + (zb - zf) / n, RED if k % 2 else '#d9dcdd', 'gloss', skip='nsb' + ('l' if side < 0 else 'r'))
    with prop('wall pipes', 1.4):
        for side in (-1, 1):
            cyl(side * (x1 - .14), 3.16, zf, .05, zb - zf, 8, '#8d9297', axis='z', cap=False)
            cyl(side * (x1 - .14), 3.32, zf, .035, zb - zf, 8, RED, axis='z', cap=False)
    with prop('service lines', .4):
        for side in (-1, 1):
            cyl(side * 6.2, 5.98, zf, .24, zb - zf, 12, '#3b4147', axis='z', cap=False)
    # two long lamps over the cars, the way a car is photographed
    with prop('long lamps', .4):
        for x in (-3.1, 3.1):
            led_bar(x, 5.60, -1.8, 17.0, h, 520, width=.16)
        for x in (-7.6, 7.6):
            lamp((x, 5.3, -1.8), (x * .85, 0, -1.8), (.3, 15), 260, LED, 150)
    with prop('floor paint', .7):
        for x in (-11.2, 11.2):
            floor_line(x - .05, x + .05, zf, zb, '#e9ebeb')
        # start line before the track
        for r in range(2):
            for k in range(32):
                if (k + r) % 2:
                    floor_line(-11 + k * 22 / 32, -11 + (k + 1) * 22 / 32, -19.9 + r * .68, -19.9 + (r + 1) * .68, '#e9ebeb')
    # the way out to the track
    with prop('mouth', 1.1):
        w, top = 7.6, 4.5
        wall('x', zf, x0, x1, [(0, h, '#1d2125', 'flat')], [(-w, w, 0, top)])
        for a, b, c, d in ((-w - .34, -w, 0, top + .34), (w, w + .34, 0, top + .34), (-w, w, top, top + .34)):
            box(a, b, c, d, zf, zf + .32, '#2a2e32', skip='nb')
        for a, b, c, d in ((-w - .08, -w - .02, .15, top + .08), (w + .02, w + .08, .15, top + .08), (-w - .08, w + .08, top + .02, top + .08)):
            quad((a, c, zf + .324), (b, c, zf + .324), (b, d, zf + .324), (a, d, zf + .324), '#f6faff', 'emit')
        lamp((0, 2.1, zf - .2), (0, 1.0, zf + 9), (14.6, 4.3), 1250, (.62, .78, 1.0), 170)
        lamp((0, 4.25, zf - .4), (0, 0, zf + 4), (14.0, .6), 430, (.95, .97, 1.0), 160)
    with prop('board', 1.0):
        with place(0, 5.46, zf):
            W, H = 9.2, .66
            box(-W / 2 - .06, W / 2 + .06, -H / 2 - .06, H / 2 + .06, 0, .16, '#101214', 'gloss', skip='n')
            quad((-W / 2, -H / 2, .164), (W / 2, -H / 2, .164), (W / 2, H / 2, .164), (-W / 2, H / 2, .164), '#ffffff', 'lightbox')
            face_anchor('lightbox', 0, 0, .164, W, H)
    # pit gear waiting along the walls
    with prop('gear left', 1.0):
        with place(-11.90, 0, -10.6, ry=PI / 2):
            pit_cart(1.9, .70, 2)
        with place(-12.00, 0, -4.9, ry=PI / 2):
            tire_rack(2.1, 2, 9)
        with place(-12.00, 0, -14.4, ry=PI / 2):
            tool_chest(1.5, 1.0, .56, '#2d3237', [2, 1.4, 1, 1, 1], 'gloss', cols=2)
        with place(-11.70, 0, -7.2, ry=PI / 2 + .3):
            dump_can()
        with place(-11.70, 0, -7.8, ry=PI / 2 - .2):
            dump_can()
    with prop('gear right', 1.0):
        with place(12.00, 0, -10.4, ry=-PI / 2):
            tire_rack(2.1, 2, 9)
        with place(11.90, 0, -5.0, ry=-PI / 2):
            pit_cart(1.9, .70, 2)
        with place(11.95, 0, -14.2, ry=-PI / 2):
            bottle_cart(('#2f7a4b', '#2d5f8a'))
        with place(11.6, 0, -7.6, ry=-PI / 2 + .4):
            race_jack()
        with place(12.00, 0, -16.6, ry=-PI / 2):
            tool_chest(1.5, 1.0, .56, '#2d3237', [2, 1.4, 1, 1, 1], 'gloss', cols=2)
    for z in ribs:
        anchor('glows', p=[0, 5.9, round(float(z) + .1, 2)], w=21, h=1.6, c='#cfe2ff', a=.10)
    anchor('glows', p=[0, 2.5, zf + .5], w=22, h=9, c='#8fb4e8', a=.34)
    anchor('mouth', p=[0, 0, zf], w=15.2, h=4.5)
    return S


ROOMS = {'trophyroom': trophy_room, 'paintbooth': paint_booth, 'tunnel': tunnel}
SHOPS = {'grassroots': grassroots, 'challenger': challenger, 'premier': premier}


# ---------------------------------------------------------------------------
# Blender: build, unwrap, light and bake
# ---------------------------------------------------------------------------
def srgb(hexcolor):
    return [int(hexcolor[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def linear(hexcolor):
    return [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in srgb(hexcolor)]


def bl(p):
    return (p[0], -p[2], p[1])


GROUPS = ['flat', 'floor', 'mark', 'teammark', 'block', 'wood', 'gloss', 'team', 'teamgloss', 'door', 'doorglass', 'emit',
          'board', 'banner', 'lightbox', 'screen']
UNLIT = {'emit', 'doorglass', 'screen', 'lightbox'}
DECAL = {'mark', 'teammark'}   # paint on a surface: receives light, never shades what is under it
# Dynamic surfaces bake with the tone they will usually carry.
BAKE_TONE = {'team': (.30, .05, .05), 'teamgloss': (.30, .05, .05), 'teammark': (.30, .05, .05), 'board': (.04, .04, .045), 'banner': (.35, .35, .35), 'floor': None}


def use_gpu(scene):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = 'GPU'
                return kind
        except Exception:
            pass
    return 'CPU'


SPLIT = {'flat', 'gloss', 'team', 'teamgloss', 'wood'}


def side_of(p, S):
    if S.get('annex'):
        return '' if p['part'] == 'room' else '-' + p['part']
    xs, zs = [v[0] for v in p['v']], [v[2] for v in p['v']]
    if min(zs) > S['zb'] - 1.4:
        return '-crew' if max(xs) < -.9 else '-back'
    return '-front' if max(zs) < S['carz'] + 2.4 else ''


def build_scene(name, S):
    scene = bpy.context.scene
    coll = scene.collection
    mat = bpy.data.materials.new('baked')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Specular IOR Level'].default_value = 0
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'tone'
    links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    target = nodes.new('ShaderNodeTexImage')
    nodes.active = target
    made = {}
    for part in (*S.get('parts', ('room', 'decal', 'door')), 'thin'):
        verts, faces, info = [], [], []
        for p in BUILT:
            if p['part'] != part and part != 'decal':
                continue
            off = len(verts)
            verts += [bl(v) for v in p['v']]
            side = side_of(p, S)
            for f, c, g, s, uv in zip(p['f'], p['c'], p['g'], p['s'], p['uv']):
                if g in UNLIT or (g in DECAL) != (part == 'decal'):
                    continue
                if p['name'] == 'wall pipes':
                    OWN_LIGHT.setdefault(part, set()).add(len(faces))
                faces.append([off + i for i in f])
                info.append((c, g, s, uv, p['weight'], side))
        mesh = bpy.data.meshes.new(part)
        mesh.from_pydata(verts, [], faces)
        assert len(mesh.polygons) == len(info), 'Blender dropped a face'
        tone = mesh.color_attributes.new('tone', 'FLOAT_COLOR', 'CORNER')
        for poly, (c, g, s, uv, w, _) in zip(mesh.polygons, info):
            poly.use_smooth = s
            rgb = (S.get('teamtone') if g.startswith('team') else None) or BAKE_TONE.get(g) or linear(c)
            for li in poly.loop_indices:
                tone.data[li].color = (*rgb, 1)
        mesh.set_sharp_from_angle(angle=math.radians(42))
        mesh.uv_layers.new(name='light')
        mesh.materials.append(mat)
        ob = bpy.data.objects.new(part, mesh)
        coll.objects.link(ob)
        if part in ('decal', 'thin') or part in S.get('ghosts', ()):
            ob.visible_diffuse = ob.visible_shadow = False
        made[part] = (ob, info)
    return made, target


def unwrap(made):
    """One shared lightmap layout. Surfaces the camera visits get more room."""
    obs = [o for o, _ in made.values() if len(o.data.polygons)]
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    for ob, info in made.values():
        uv = ob.data.uv_layers['light'].data
        co = np.empty(len(uv) * 2, np.float32)
        uv.foreach_get('uv', co)
        co = co.reshape(-1, 2)
        for poly, (_, _, _, _, w, _) in zip(ob.data.polygons, info):
            co[poly.loop_indices] *= w
        uv.foreach_set('uv', co.ravel())
    for o in obs:
        o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=.0015, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def borrow_light(made, size):
    """Corners too small to hold a light texel take the light at the edge of their largest neighbor."""
    helped = {}
    for ob, info in made.values():
        mesh, n = ob.data, len(ob.data.loops)
        if not n:
            continue
        layer = mesh.uv_layers['light'].data
        co = np.empty(n * 2, np.float32)
        layer.foreach_get('uv', co)
        co = co.reshape(-1, 2)
        loops = [list(p.loop_indices) for p in mesh.polygons]
        area = np.array([abs(sum(co[a][0] * co[b][1] - co[b][0] * co[a][1] for a, b in zip(l, l[1:] + l[:1]))) / 2 for l in loops]) * size * size
        owners = {}
        for pi, l in enumerate(loops):
            for li in l:
                owners.setdefault(mesh.loops[li].vertex_index, []).append((pi, li))
        for pi in np.nonzero(area < 2.5)[0]:
            near = [(area[q], q, li) for k in loops[pi] for q, li in owners[mesh.loops[k].vertex_index] if q != pi and info[q][1] == info[pi][1]]
            best = max(near, default=(0, 0, 0))
            if best[0] < 12:
                continue
            helped.setdefault(ob.name, set()).add(int(pi))
            middle = co[loops[best[1]]].mean(0)
            edge = co[best[2]]
            reach = np.linalg.norm(middle - edge)
            co[loops[pi]] = edge + (middle - edge) * min(.5, 1.2 / size / max(reach, 1e-6))
        layer.foreach_set('uv', co.ravel())


    # What is still too slim (a stud on a hub, the edge of a wall seam) takes the light of the nearest broad surface,
    # corner by corner, so a long strip keeps its light and dark ends.
    parts, verts, broad, home, first = [], [], [], [], {}
    for ob, info in made.values():
        mesh, n = ob.data, len(ob.data.loops)
        if not n:
            continue
        co = np.empty(n * 2, np.float32)
        mesh.uv_layers['light'].data.foreach_get('uv', co)
        co = co.reshape(-1, 2)
        loops = [list(p.loop_indices) for p in mesh.polygons]
        sides = [[float(np.linalg.norm(co[a] - co[b])) * size for a, b in zip(l, l[1:] + l[:1])] for l in loops]
        area = [abs(sum(co[a][0] * co[b][1] - co[b][0] * co[a][1] for a, b in zip(l, l[1:] + l[:1]))) / 2 * size * size for l in loops]
        width = [a / max(max(s), 1e-6) for a, s in zip(area, sides)]
        me = len(parts)
        parts.append((ob, info, co, loops, width))
        base = len(verts)
        verts += [v.co.copy() for v in mesh.vertices]
        for pi, p in enumerate(mesh.polygons):
            if width[pi] >= 3 and ob.name not in ('decal', 'thin'):
                first[me, pi] = len(broad)
                for k in range(1, len(p.vertices) - 1):
                    broad.append((base + p.vertices[0], base + p.vertices[k], base + p.vertices[k + 1]))
                    home.append((me, pi, (0, k, k + 1)))
    tree, moved = BVHTree.FromPolygons(verts, broad), 0
    for ob, info, co, loops, width in parts:
        if ob.name == 'decal':
            continue
        for pi, p in enumerate(ob.data.polygons):
            if width[pi] >= (3 if ob.name == 'thin' else 1.2) or pi in helped.get(ob.name, ()) or pi in OWN_LIGHT.get(ob.name, ()):
                continue
            near = [(d + .05 * (1 - n.dot(p.normal)), i) for _, n, i, d in tree.find_nearest_range(p.center, .14) if n.dot(p.normal) > -.3]
            if not near:
                continue
            i = min(near)[1]
            at, face, _ = home[i]
            _, _, host, hosts, _ = parts[at]
            # every triangle of that surface, or a strip up a wall would stop at the wall's diagonal
            fan = [([verts[v] for v in broad[k]], [host[hosts[face][q]] for q in home[k][2]]) for k in range(first[at, face], first[at, face] + len(hosts[face]) - 2)]
            middle = host[hosts[face]].mean(0)
            for li in loops[pi]:
                here = ob.data.vertices[ob.data.loops[li].vertex_index].co
                q, tri, spots = min(((geometry.closest_point_on_tri(here, *tri), tri, spots) for tri, spots in fan), key=lambda k: (k[0] - here).length)
                w = poly_3d_calc(tri, q)
                uv = sum(s * k for s, k in zip(spots, w))
                reach = np.linalg.norm(middle - uv)
                co[li] = uv + (middle - uv) * min(.5, 1.5 / size / max(reach, 1e-6))
            moved += 1
        ob.data.uv_layers['light'].data.foreach_set('uv', co.ravel())
    print(f'   {moved} slim faces take the light of the surface behind them', flush=True)


def set_lights(when):
    for L in LIGHTS:
        if L['when'] != when:
            continue
        data = bpy.data.lights.new('lamp', 'AREA')
        data.shape = L['shape']
        data.size = L['size'][0]
        if L['shape'] == 'RECTANGLE':
            data.size_y = L['size'][1]
        data.energy = L['power']
        data.color = L['color']
        data.spread = math.radians(L['spread'])
        ob = bpy.data.objects.new('lamp', data)
        bpy.context.scene.collection.objects.link(ob)
        a, b = Vector(bl(L['pos'])), Vector(bl(L['target']))
        ob.location = a
        d = (b - a).normalized()
        # A long fixture's length stays along the shop's x axis when it points straight down.
        if L.get('along'):
            # The light's long side runs along the edge it sits on.
            x, z = Vector(bl((*L['along'], 0))).normalized(), -d
            ob.rotation_euler = Matrix((x, z.cross(x), z)).transposed().to_euler()
            continue
        ob.rotation_euler = (d.to_track_quat('-Z', 'Y') if abs(d.z) < .999 else Matrix.Identity(3).to_quaternion()).to_euler()


def clear_lights():
    for ob in list(bpy.context.scene.objects):
        if ob.type == 'LIGHT':
            bpy.data.objects.remove(ob)


def bake(obs, target, size, samples, label):
    img = bpy.data.images.new(label, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    target.image = img
    scene = bpy.context.scene
    scene.cycles.samples = samples
    for i, ob in enumerate(obs):
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        t = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=i == 0, uv_layer='light')
        print(f'   baked {label} {ob.name} {size}px {samples}spp in {time.time() - t:.0f}s', flush=True)
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(size, size, 4)


def bake_positions(obs, target, size):
    img = bpy.data.images.new('where', size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    target.image = img
    bpy.context.scene.cycles.samples = 1
    for i, ob in enumerate(obs):
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='POSITION', margin=0, use_clear=i == 0, uv_layer='light')
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)
    # Untouched texels stay at exactly zero, which no surface point does.
    return np.stack([px[..., 0], px[..., 2], -px[..., 1]], -1), np.abs(px[..., :3]).sum(-1) > 0


def smooth_noise(x, z, scale, seed):
    """Cheap value noise used for grime, evaluated at world positions."""
    r = np.random.default_rng(seed)
    table = r.random((256, 256))
    u, v = x / scale, z / scale
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    t = lambda a, b: table[a % 256, b % 256]
    return (t(i, j) * (1 - fu) + t(i + 1, j) * fu) * (1 - fv) + (t(i, j + 1) * (1 - fu) + t(i + 1, j + 1) * fu) * fv


def grime(S, pos, wear):
    """Stains, tire marks and dirt, multiplied into the light so they cost nothing to draw."""
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    g = np.ones(x.shape)
    if wear <= 0:
        return g
    floor = np.abs(y) < .02
    n = smooth_noise(x, z, 1.9, 1) * .5 + smooth_noise(x, z, .62, 2) * .3 + smooth_noise(x, z, .21, 3) * .2
    fl = 1 - wear * .42 * np.clip(n - .42, 0, 1) * 2
    for cx in S['bays']:
        for dx in (-.86, .86):     # rolled-in tire tracks
            track = np.exp(-((x - cx - dx + .04 * np.sin(z * .9)) / .13) ** 2) * (z < 2.4) * (.55 + .45 * smooth_noise(x, z, .5, 5))
            fl *= 1 - wear * .34 * track
        for k in range(7):         # drips under the engine bay
            r = np.random.default_rng(int(abs(cx) * 100) + k)
            px, pz, pr = cx + r.normal(0, .38), S['carz'] - 1.1 + r.normal(0, .8), r.uniform(.05, .24)
            d = np.hypot(x - px, z - pz) / pr + (smooth_noise(x, z, .09, 9) - .5) * .7
            fl *= 1 - wear * .62 * np.clip(1.15 - d, 0, 1) ** .6 * r.uniform(.5, 1)
    edge = np.minimum.reduce([x - S['x0'], S['x1'] - x, z - S['zf'], S['zb'] - z])
    fl *= 1 - wear * .30 * np.exp(-np.clip(edge, 0, 9) / .22)
    g = np.where(floor, fl, g)
    shell_wall = (~floor) & (np.abs(edge) < .02)
    along = np.where(np.minimum(np.abs(x - S['x0']), np.abs(x - S['x1'])) < .02, z, x)
    streak = smooth_noise(along, y * .18, .11, 11) * .6 + smooth_noise(along, y, .9, 12) * .4
    wl = (1 - wear * .22 * np.clip(streak - .5, 0, 1)) * (1 - wear * .30 * np.exp(-np.clip(y, 0, 9) / .30))
    return np.where(shell_wall, wl, g)


def dilate(img, mask, rounds):
    """Bleed baked color into the gaps so filtering and compression never pull in black."""
    img, mask = img.copy(), mask.copy()
    for _ in range(rounds):
        acc, cnt = np.zeros_like(img), np.zeros(mask.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            m = np.roll(mask, (dy, dx), (0, 1))
            acc += np.roll(img, (dy, dx), (0, 1)) * m[..., None]
            cnt += m
        fill = (~mask) & (cnt > 0)
        img[fill] = acc[fill] / cnt[fill][:, None]
        mask |= fill
        if mask.all():
            break
    if not mask.all():
        img[~mask] = img[mask].mean(0)
    return img


def encode_image(rgb, quality, name):
    """rgb in 0..1, already display-encoded, row 0 at the bottom like Blender."""
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb if rgb.ndim == 3 else rgb[..., None], 0, 1)
    img.pixels.foreach_set(px.ravel())
    path = OUT / f'_{name}.webp'
    img.file_format = 'WEBP'
    img.save(filepath=str(path), quality=quality)
    data = path.read_bytes()
    path.unlink()
    bpy.data.images.remove(img)
    return 'data:image/webp;base64,' + base64.b64encode(data).decode(), len(data)


def pack_light(px, mask, size):
    rgb = dilate(px[..., :3], mask, 24 if size > 1024 else 40)
    peak = float(np.percentile(rgb[mask].max(-1), 99.7))
    return (np.clip(rgb / peak, 0, 1)) ** (1 / 2.2), round(peak, 4)


def b64(a):
    return base64.b64encode(a.tobytes()).decode()


def steps(rows, dtype):
    """Each row as its difference from the row before. Nothing is lost, and it downloads far smaller."""
    a = np.array(rows, dtype)
    a = a.reshape(len(a), -1)
    return b64(np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), dtype)).astype(dtype))


def export_geometry(made, S):
    """Compact typed arrays per material group, one draw call each."""
    palette, pal = [], {}

    def tone(c):
        if c not in pal:
            pal[c] = len(palette)
            palette.append(c)
        return pal[c]
    buckets = {}
    for part, (ob, info) in made.items():
        mesh = ob.data
        uv = np.empty(len(mesh.loops) * 2, np.float32)
        mesh.uv_layers['light'].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        normals = np.empty(len(mesh.loops) * 3, np.float32)
        mesh.corner_normals.foreach_get('vector', normals)
        normals = normals.reshape(-1, 3)
        for poly, (c, g, s, map_uv, w, side) in zip(mesh.polygons, info):
            key = 'door0' if part == 'door' and g == 'door' else g + side if g in SPLIT or S.get('annex') else g
            B = buckets.setdefault(key, dict(seen={}, p=[], l=[], c=[], n=[], t=[], i=[]))
            corner = []
            for k, li in enumerate(poly.loop_indices):
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                p = (round(v.x * 1000), round(v.z * 1000), round(-v.y * 1000))
                l = (round(float(uv[li][0]) * 65535), round(float(uv[li][1]) * 65535))
                n = (round(float(normals[li][0]) * 127), round(float(normals[li][2]) * 127), round(float(-normals[li][1]) * 127))
                t = tuple(round(float(q), 4) for q in map_uv[k]) if map_uv and g in ('board', 'banner') else (0, 0)
                key2 = (p, l, n, t, c)
                idx = B['seen'].get(key2)
                if idx is None:
                    idx = B['seen'][key2] = len(B['p'])
                    B['p'].append(p), B['l'].append(l), B['n'].append(n), B['t'].append(t), B['c'].append(tone(c))
                corner.append(idx)
            B['i'] += [q for k in range(1, len(corner) - 1) for q in (corner[0], corner[k], corner[k + 1])]
    # surfaces that shine on their own carry no baked light
    for p in BUILT:
        for f, c, g, uv in zip(p['f'], p['c'], p['g'], p['uv']):
            if g not in UNLIT:
                continue
            key = g + '0' if g == 'doorglass' and p['part'] == 'door' else g + side_of(p, S) if S.get('annex') else g
            B = buckets.setdefault(key, dict(seen={}, p=[], l=None, c=[], n=None, t=[], i=[]))
            base = len(B['p'])
            for k, vi in enumerate(f):
                B['p'].append(tuple(round(q * 1000) for q in p['v'][vi]))
                B['t'].append(tuple(round(float(q), 4) for q in uv[k]) if uv and g in ('screen', 'lightbox') else (0, 0))
                B['c'].append(tone(c[k] if isinstance(c, tuple) else c))
            B['i'] += [q for k in range(1, len(f) - 1) for q in (base, base + k, base + k + 1)]
    groups, tris, verts = {}, 0, 0
    for g, B in buckets.items():
        n = len(B['p'])
        out = {'p': steps(B['p'], '<i2'), 'c': b64(np.array(B['c'], np.uint8)),
               'i': steps(B['i'], '<u4' if n > 65535 else '<u2'), 'n': n}
        if n > 65535:
            out['wide'] = 1
        if B['l']:
            out['l'] = steps(B['l'], '<u2')
        base = g.rstrip('0').split('-')[0]
        if base in ('floor', 'block', 'wood', 'gloss', 'teamgloss', 'door'):
            out['d'] = b64(np.array(B['n'], np.int8))
        if base in ('board', 'banner', 'screen', 'lightbox'):
            out['t'] = b64(np.array(B['t'], '<f4'))
        groups[g] = out
        tris += len(B['i']) // 3
        verts += n
    assert len(palette) < 256, 'Too many colors for one-byte tones'
    return dict(palette=palette, groups=groups), tris, verts


def clean_scene():
    """An empty scene ready to build in. Returns what the bake will run on."""
    global STACK
    bpy.ops.wm.read_factory_settings(use_empty=True)
    STACK = [Matrix()]
    BUILT.clear(), LIGHTS.clear(), ANCHORS.clear()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    device = use_gpu(scene)
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.cycles.sample_clamp_indirect = 4
    return scene, device


def make_room(name):
    """The trophy room and the paint booth: one bake each, with parts the page can show or leave out."""
    t0 = time.time()
    scene, device = clean_scene()
    S = ROOMS[name]()
    made, target = build_scene(name, S)
    made = {part: pair for part, pair in made.items() if len(pair[0].data.polygons)}
    unwrap(made)
    obs = [ob for ob, _ in made.values()]
    size, samples = (1024, 400) if DRAFT else (2048, 1400)
    print(f'{name}: {sum(len(o.data.polygons) for o in obs)} faces on {device}', flush=True)
    world_data = bpy.data.worlds.new('dark')
    world_data.use_nodes = True
    world_data.node_tree.nodes['Background'].inputs[1].default_value = 0
    scene.world = world_data
    _, mask = bake_positions(obs, target, size)
    set_lights('room')
    light, light_range = pack_light(bake(obs, target, size, samples, 'room light'), mask, size)
    light_url, n1 = encode_image(light, 78 if DRAFT else 82, 'light')
    borrow_light(made, size)   # after the bake, or the slim faces would paint over the surface they borrow from
    geometry, tris, verts = export_geometry(made, S)
    heavy = sorted(((sum(len(f) - 2 for f in p['f']), p['name']) for p in BUILT), reverse=True)
    print('   ' + ', '.join(f'{label} {count}' for count, label in heavy[:10]), flush=True)
    data = dict(version=2, name=name, size=[S['x0'], S['x1'], S['zf'], S['zb'], S['h']], look=S['look'], plan=S.get('plan', {}),
                anchors=ANCHORS, light=light_url, lightRange=light_range, **geometry)
    path = OUT / f'{name}.js'
    path.write_text(f'// Generated by tools/build_shop.py. Original {name} geometry and baked light.\n'
                    f'(window.SC_SHOPS = window.SC_SHOPS || {{}}).{name} = {json.dumps(data, separators=(",", ":"))};\n', encoding='utf8')
    print(f'{name}: {tris} triangles, {verts} vertices, light {n1 // 1024} KB, file {path.stat().st_size // 1024} KB, {time.time() - t0:.0f}s', flush=True)


def make_shop(name):
    t0 = time.time()
    scene, device = clean_scene()
    S = SHOPS[name]()
    # evening floodlights outside the player's bay, used only for the open-door bake
    cx, zf = S['bays'][0], S['zf']
    for dx, size, power in ((-5.5, 2.2, 5200), (6.5, 2.2, 4200)):
        lamp((cx + dx, 7.5, zf - 15), (cx + dx * .10, .2, zf + 3.2), (size, size), power, (.90, .95, 1.0), 180, 'DISK', when='door')
    made, target = build_scene(name, S)
    unwrap(made)
    obs = [made[part][0] for part in ('room', 'decal', 'thin', 'door') if len(made[part][0].data.polygons)]
    size, samples = (1024, 400) if DRAFT else (2048, 1400)
    print(f'{name}: {sum(len(o.data.polygons) for o in obs)} faces on {device}', flush=True)
    world_data = bpy.data.worlds.new('night')
    world_data.use_nodes = True
    back = world_data.node_tree.nodes['Background']
    scene.world = world_data
    back.inputs[1].default_value = 0
    pos, mask = bake_positions(obs, target, size)
    set_lights('room')
    room = bake(obs, target, size, samples, 'room light')
    clear_lights()
    set_lights('door')
    back.inputs[0].default_value = (.10, .17, .30, 1)
    back.inputs[1].default_value = 2.2
    made['door'][0].hide_render = True
    door = bake(obs[:-1], target, size // 2, samples // 2, 'door light')
    dirt = grime(S, pos, S.get('wear', 1.0))
    room[..., :3] *= dirt[..., None]
    light, light_range = pack_light(room, mask, size)
    _, half = bake_positions(obs[:-1], target, size // 2)
    spill, door_range = pack_light(door, half, size // 2)
    q = 84 if not DRAFT else 78
    light_url, n1 = encode_image(light, q, 'light')
    door_url, n2 = encode_image(spill, 76, 'spill')
    borrow_light(made, size)   # after the bake, or the slim faces would paint over the surface they borrow from
    geometry, tris, verts = export_geometry(made, S)
    heavy = sorted(((sum(len(f) - 2 for f in p['f']), p['name'] + side_of(p, S)) for p in BUILT), reverse=True)
    print('   ' + ', '.join(f'{label} {count}' for count, label in heavy[:14]), flush=True)
    data = dict(version=2, name=name, size=[S['x0'], S['x1'], S['zf'], S['zb'], S['h']], bays=S['bays'], carZ=S['carz'],
                door=dict(w=S['door'][0], h=S['door'][1], sections=S['sections'], z=S['zf'] - .08, straight=bool(S.get('straight'))), glow=S['glow'],
                look=S.get('look', {}), exposure=S.get('exposure', 1), anchors=ANCHORS, light=light_url, lightRange=light_range, spill=door_url, spillRange=door_range, **geometry)
    path = OUT / f'{name}.js'
    path.write_text(f'// Generated by tools/build_shop.py. Original {name} race shop geometry and baked light.\n'
                    f'(window.SC_SHOPS = window.SC_SHOPS || {{}}).{name} = {json.dumps(data, separators=(",", ":"))};\n', encoding='utf8')
    print(f'{name}: {tris} triangles, {verts} vertices, light {n1 // 1024} KB + spill {n2 // 1024} KB, '
          f'file {path.stat().st_size // 1024} KB, {time.time() - t0:.0f}s', flush=True)


# ---------------------------------------------------------------------------
# Shared pieces: surface textures, car shadows and light shelf trophies
# ---------------------------------------------------------------------------
def read_bundle(path, name):
    text = (ROOT / path).read_text(encoding='utf8')
    return json.loads(text.split(f'const {name} = ', 1)[1].rstrip().rstrip(';'))


def tile_noise(n, cells, seed):
    """Periodic value noise so every texture repeats without a seam."""
    r = np.random.default_rng(seed)
    t = r.random((cells, cells))
    g = np.arange(n) / n * cells
    i = np.floor(g).astype(int)
    f = g - i
    f = f * f * (3 - 2 * f)
    a, b = i % cells, (i + 1) % cells
    top = t[np.ix_(a, a)] * (1 - f)[None] + t[np.ix_(a, b)] * f[None]
    bot = t[np.ix_(b, a)] * (1 - f)[None] + t[np.ix_(b, b)] * f[None]
    return top * (1 - f)[:, None] + bot * f[:, None]


def surface_textures():
    n = 512
    y, x = np.mgrid[0:n, 0:n] / n
    grain = np.random.default_rng(7).normal(0, 1, (n, n))
    # concrete: trowel mottling, pits and a few hairline cracks; repeats every 3 m
    c = .80 + .16 * (tile_noise(n, 5, 1) - .5) + .12 * (tile_noise(n, 17, 2) - .5) + .09 * (tile_noise(n, 61, 3) - .5) + grain * .016
    r = np.random.default_rng(21)
    for _ in range(2):
        px, py, a = r.random(), r.random(), r.uniform(0, 6.28)
        turn = a
        for _ in range(360):
            a += r.normal(0, .16) + (turn - a) * .06
            px, py = (px + math.cos(a) / n) % 1, (py + math.sin(a) / n) % 1
            c[int(py * n) % n, int(px * n) % n] *= .82
    for _ in range(150):
        px, py, pr = r.integers(0, n), r.integers(0, n), r.uniform(.6, 1.9)
        yy, xx = np.mgrid[-3:4, -3:4]
        c[(py + yy) % n, (px + xx) % n] *= 1 - .30 * np.exp(-(xx ** 2 + yy ** 2) / pr ** 2)
    # painted block wall: 4 courses of 2 blocks, 0.8 m square, running bond
    b = np.full((n, n), .84) + .05 * (tile_noise(n, 24, 5) - .5) + .07 * (tile_noise(n, 90, 6) - .5) + grain * .012
    for row in range(4):
        v = y * 4 - row
        inside = (v >= 0) & (v < 1)
        u = (x * 2 + (.5 if row % 2 else 0)) % 1
        d = np.minimum(np.minimum(u, 1 - u) * .4, np.minimum(v, 1 - v) * .2)
        joint = np.exp(-(d / .0052) ** 2)
        lip = np.exp(-((d - .010) / .005) ** 2)
        tint = r.uniform(-.025, .025, 3)
        which = np.floor(x * 2 + (.5 if row % 2 else 0)).astype(int) % 2
        b = np.where(inside, (b + tint[which]) * (1 - .34 * joint) + .035 * lip * (v > .5), b)
    # wood: long grain with board joints every quarter
    g = np.zeros((n, n))
    stretch = np.repeat(tile_noise(n, 64, 8)[:, ::16], 16, 1)
    for k, (cells, amp) in enumerate(((9, .07), (33, .08), (97, .08))):
        line = np.random.default_rng(30 + k).random(cells)
        pos = (y + .010 * np.sin(2 * PI * x * (1 + k)) + .004 * stretch) % 1 * cells
        i = np.floor(pos).astype(int)
        f = pos - i
        f = f * f * (3 - 2 * f)
        g += amp * (line[i % cells] * (1 - f) + line[(i + 1) % cells] * f - .5)
    w = .82 + g * 1.5 + grain * .012
    seam = np.abs(((y * 4) % 1) - .5)
    w *= 1 - .34 * np.exp(-((.5 - seam) / .012) ** 2)
    out = {}
    for name, tex, q in (('concrete', c, 72), ('block', b, 78), ('wood', w, 68)):
        out[name], size = encode_image(np.repeat(np.clip(tex, 0, 1)[..., None], 3, 2), q, name)
        print(f'   {name} texture {size // 1024} KB', flush=True)
    return out


def car_mesh(model, scale):
    verts, faces = [], []
    pieces = [(p['position'], p['index'], (0, 0, 0)) for p in model['parts'].values()]
    pieces += [(model['wheel']['position'], model['wheel']['index'], tuple(w)) for w in model['wheelPositions']]
    for pos, idx, at in pieces:
        off = len(verts)
        verts += [bl(((pos[i] + at[0]) * scale[0], pos[i + 1] + at[1], (pos[i + 2] + at[2]) * scale[1])) for i in range(0, len(pos), 3)]
        faces += [[off + k for k in idx[i:i + 3]] for i in range(0, len(idx), 3)]
    mesh = bpy.data.meshes.new('car')
    mesh.from_pydata(verts, [], faces)
    return mesh


def car_shadows():
    """Soft contact shadow under each car, from the same overhead light the shops use."""
    out = {}
    W, L = 3.4, 6.4
    for key, path, name, scale in (('stock', 'assets/cars/legacy-stock-car-model.js', 'SC_LEGACY_STOCK_CAR_MODEL', (.91, .9)),
                                   ('gen7', 'assets/cars/stock-car-model.js', 'SC_STOCK_CAR_MODEL', (1, 1))):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = 'CYCLES'
        use_gpu(scene)
        mat = bpy.data.materials.new('white')
        mat.use_nodes = True
        target = mat.node_tree.nodes.new('ShaderNodeTexImage')
        mat.node_tree.nodes.active = target
        mesh = bpy.data.meshes.new('ground')
        mesh.from_pydata([bl((-W / 2, 0, L / 2)), bl((W / 2, 0, L / 2)), bl((W / 2, 0, -L / 2)), bl((-W / 2, 0, -L / 2))], [], [[0, 1, 2, 3]])
        uv = mesh.uv_layers.new(name='light')
        for li, co in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[li].uv = co
        mesh.materials.append(mat)
        ground = bpy.data.objects.new('ground', mesh)
        scene.collection.objects.link(ground)
        car = bpy.data.objects.new('car', car_mesh(read_bundle(path, name), scale))
        dark = bpy.data.materials.new('dark')
        dark.use_nodes = True
        dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.05, .05, .05, 1)
        car.data.materials.append(dark)
        scene.collection.objects.link(car)
        LIGHTS.clear()
        for z in (-1.8, 1.8):
            LIGHTS.append(dict(pos=Vector((0, 3.3, z)), target=Vector((0, 0, z)), size=(2.6, 1.0), power=60, color=(1, 1, 1), spread=170, shape='RECTANGLE', when='room'))
        set_lights('room')
        w = bpy.data.worlds.new('w')
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
        w.node_tree.nodes['Background'].inputs[1].default_value = .18
        scene.world = w
        pair = []
        for hidden in (False, True):
            car.hide_render = hidden
            px = bake([ground], target, 256, 256 if DRAFT else 2048, f'{key} shadow {"off" if hidden else "on"}')
            pair.append(px[..., :3].mean(-1))
        ratio = np.clip(pair[0] / np.maximum(pair[1], 1e-5), 0, 1)
        shade = 1 - ratio
        yy, xx = np.mgrid[0:256, 0:256] / 255 * 2 - 1
        shade *= np.clip((1 - np.maximum(np.abs(xx), np.abs(yy))) / .16, 0, 1)
        small = shade.reshape(128, 2, 256).mean(1).reshape(128, 128, 2).mean(2)
        out[key], size = encode_image(np.repeat(small[..., None], 3, 2), 82, key)
        print(f'   {key} shadow {size / 1024:.1f} KB', flush=True)
    out['w'], out['l'] = W, L
    return out


def shelf_trophies(target=620):
    """Light copies of the real trophies, for the shelf seen across the room."""
    names = ('grassroots-win', 'grassroots-championship', 'challenger-win', 'challenger-championship', 'premier-win', 'premier-championship', 'premier-regular')
    models = {key: json.loads((ROOT / f'assets/preview/trophies/{key}.js').read_text(encoding='utf8').split('] = ', 1)[1].rstrip().rstrip(';')) for key in names}
    tones = {'gold': '#d9ad52', 'silver': '#cbd3dc', 'dark': '#20252c', 'wood': '#4a3226', 'blue': '#286397', 'graphite': '#414448', 'satin': '#d6dbe0', 'steel': '#6a727b'}
    out = {}
    for key, model in models.items():
        # One that comes with its own light copy is taken as it is.
        ready = model.get('light')
        if ready: model = {'parts': ready}
        total = sum(len(p['indices']) if p.get('indices') else len(p['positions']) // 3 for p in model['parts']) / 3
        parts, count = [], 0
        for p in model['parts']:
            pos = p['positions']
            idx = p.get('indices') or list(range(len(pos) // 3))
            mesh = bpy.data.meshes.new(key)
            mesh.from_pydata([pos[i:i + 3] for i in range(0, len(pos), 3)], [], [idx[i:i + 3] for i in range(0, len(idx), 3)])
            bm = bmesh.new()
            bm.from_mesh(mesh)
            if not ready: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
            bm.to_mesh(mesh)
            bm.free()
            ob = bpy.data.objects.new(key, mesh)
            bpy.context.scene.collection.objects.link(ob)
            mod = ob.modifiers.new('light', 'DECIMATE')
            mod.ratio = 1 if ready else min(1, target / total)
            done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            done.calc_loop_triangles()
            P = np.array([[round(c * 1000) for c in v.co] for v in done.vertices], '<i2')
            N = np.array([[round(c * 127) for c in p['normals'][i:i + 3]] for i in range(0, len(p['normals']), 3)] if ready else [[round(c * 127) for c in v.normal] for v in done.vertices], np.int8)
            I = np.array([list(t.vertices) for t in done.loop_triangles], '<u2')
            parts.append(dict(p=b64(P), d=b64(N), i=b64(I), c=tones[p['material']]))
            count += len(I)
            ob.to_mesh_clear()
            bpy.data.objects.remove(ob)
        h = max(max(p['positions'][1::3]) for p in model['parts'])
        out[key] = dict(h=round(h, 3), parts=parts)
        print(f'   shelf {key}: {count} triangles', flush=True)
    return out


def make_shared():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = dict(textures=surface_textures(), shadows=car_shadows(), trophies=shelf_trophies())
    path = OUT / 'shared.js'
    path.write_text('// Generated by tools/build_shop.py. Surface textures, car shadows and light shelf trophies.\n'
                    f'window.SC_SHOP_KIT = {json.dumps(data, separators=(",", ":"))};\n', encoding='utf8')
    print(f'shared: file {path.stat().st_size // 1024} KB', flush=True)


if not ONLY or 'shared' in ONLY:
    make_shared()
for shop in SHOPS:
    if not ONLY or shop in ONLY:
        make_shop(shop)
for room in ROOMS:
    if not ONLY or room in ONLY:
        make_room(room)
print('Shop build finished.', flush=True)
