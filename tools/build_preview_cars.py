"""Preview cars: the makers' cars of each series, built from cross-sections.

Grassroots looks like an ARCA car, Challenger like an O'Reilly Auto Parts Series car and Premier like a
Next Gen Cup car. Each car keeps the game's 4.6 x 2.15 footprint, 0.4 wheels and seven part colors.

Run: blender --background --factory-startup --python tools/build_preview_cars.py -- [out folder] [car,...]
Units are the game's: x across the car (+x is the driver's side), y up, z toward the nose.
Writes assets/preview/cars/<car>.js, each with the convex hull the race uses for wall contact.
"""
import json
import math
import os
import sys
from bisect import bisect_right

import bmesh
from mathutils import Vector, geometry
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(ARGS[0]) if ARGS else os.path.join(ROOT, 'assets', 'preview', 'cars')
ONLY = ARGS[1].split(',') if len(ARGS) > 1 else None
PARTS = ['paint', 'accent', 'trim', 'glass', 'metal', 'headlight', 'taillight']


# ---------------------------------------------------------------- small math
def lerp(a, b, t):
    return a + (b - a) * t


def clamp(v, a, b):
    return max(a, min(b, v))


def smooth(t):
    t = clamp(t, 0, 1)
    return t * t * (3 - 2 * t)


class Curve:
    """A smooth curve through (z, value) keys that never overshoots them."""

    def __init__(self, *keys):
        keys = sorted(keys)
        self.x, self.y = [k[0] for k in keys], [k[1] for k in keys]
        n = len(keys)
        if n == 1:
            self.m = [0]
            return
        d = [(self.y[i + 1] - self.y[i]) / (self.x[i + 1] - self.x[i]) for i in range(n - 1)]
        m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else (d[i - 1] + d[i]) / 2 for i in range(1, n - 1)] + [d[-1]]
        for i in range(n - 1):
            if d[i] == 0:
                m[i] = m[i + 1] = 0
                continue
            a, b = m[i] / d[i], m[i + 1] / d[i]
            if a * a + b * b > 9:
                t = 3 / math.sqrt(a * a + b * b)
                m[i], m[i + 1] = t * a * d[i], t * b * d[i]
        self.m = m

    def __call__(self, z):
        x, y, m = self.x, self.y, self.m
        if len(x) == 1 or z <= x[0]:
            return y[0]
        if z >= x[-1]:
            return y[-1]
        i = bisect_right(x, z) - 1
        h = x[i + 1] - x[i]
        t = (z - x[i]) / h
        return ((2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i]
                + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1])


def C(*keys):
    return Curve(*keys)


def inside(p, poly):
    x, y, hit = p[0], p[1], False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i - 1], poly[i]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            hit = not hit
    return hit


def edge_distance(p, poly):
    best = 1e9
    for i in range(len(poly)):
        a, b = Vector(poly[i - 1]), Vector(poly[i])
        ab = b - a
        t = clamp((Vector(p) - a).dot(ab) / max(ab.length_squared, 1e-12), 0, 1)
        best = min(best, (Vector(p) - (a + ab * t)).length)
    return best


def rounded(poly, r, steps=3):
    """Rounds every corner of a closed outline by r (clamped to a third of the shorter side)."""
    out = []
    n = len(poly)
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        a, b = p0 - p1, p2 - p1
        rr = min(r, a.length / 3, b.length / 3)
        if rr < 1e-4:
            out.append(tuple(p1))
            continue
        s, e = p1 + a.normalized() * rr, p1 + b.normalized() * rr
        for k in range(steps + 1):
            t = k / steps
            q = s * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + e * t * t
            out.append((q.x, q.y))
    return out


def strip(points, width):
    """A closed outline around a polyline."""
    left, right = [], []
    for i, p in enumerate(points):
        p = Vector(p)
        a = Vector(points[max(i - 1, 0)])
        b = Vector(points[min(i + 1, len(points) - 1)])
        d = (b - a).normalized()
        n = Vector((-d.y, d.x)) * width / 2
        left.append(tuple(p + n))
        right.append(tuple(p - n))
    return left + right[::-1]


def ellipse(cx, cy, rx, ry, n=12, start=0):
    return [(cx + rx * math.cos(start + 2 * math.pi * i / n), cy + ry * math.sin(start + 2 * math.pi * i / n)) for i in range(n)]


# ---------------------------------------------------------------- mesh collector
class Mesh:
    """Triangles grouped by part. Each triangle keeps its corner positions and normals."""

    def __init__(self):
        self.tris = {k: [] for k in PARTS}
        # Where the spoiler's corners are. Playoff cars have a green one (spoiler_runs).
        self.blade = set()

    def add(self, part, a, b, c, na=None, nb=None, nc=None):
        a, b, c = Vector(a), Vector(b), Vector(c)
        f = (b - a).cross(c - a)
        if f.length < 1e-9:
            return
        f.normalize()
        self.tris[part].append(((a, b, c), (Vector(na) if na else f, Vector(nb) if nb else f, Vector(nc) if nc else f)))

    def count(self):
        return sum(len(v) for v in self.tris.values())


def blends(a, b, down):
    """The flat nose and tail run on into the panels beside them, so the light turns the corner with them, but not
    into the ones that turn under the car (down): those would put a gray smear along the bottom edge."""
    return a == b or bool({'nose', 'tail'} & {a, b}) and not down and not {'under', 'well'} & {a, b}


def shade(points, faces, groups, angle):
    """Corner normals: smooth across faces of the same group that bend less than angle. Each face counts by the
    angle it has at the corner, so which way a panel was cut into triangles does not show in its shine."""
    key = lambda p: (round(p[0], 5), round(p[1], 5), round(p[2], 5))
    ids, verts = {}, []
    for p in points:
        k = key(p)
        if k not in ids:
            ids[k] = len(verts)
            verts.append(Vector(p))
    remap = [ids[key(p)] for p in points]
    tris, fn, gr = [], [], []
    for f, g in zip(faces, groups):
        a, b, c = (remap[i] for i in f)
        if len({a, b, c}) < 3:
            continue
        n = (verts[b] - verts[a]).cross(verts[c] - verts[a])
        if n.length < 1e-10:
            continue
        tris.append((a, b, c))
        fn.append(n)
        gr.append(g)
    around = [[] for _ in verts]
    for t, tri in enumerate(tris):
        for v in tri:
            around[v].append(t)
    cos = math.cos(math.radians(angle))
    unit = [n.normalized() for n in fn]
    normals = []
    for t, tri in enumerate(tris):
        corner = []
        for v in tri:
            s = Vector()
            for u in around[v]:
                if blends(gr[u], gr[t], min(unit[u].y, unit[t].y) < -.3) and unit[u].dot(unit[t]) > cos:
                    k = tris[u].index(v)
                    e, f = verts[tris[u][k - 1]] - verts[v], verts[tris[u][k - 2]] - verts[v]
                    s += unit[u] * e.angle(f, 0)
            corner.append(s.normalized() if s.length > 0 else unit[t])
        normals.append(corner)
    return verts, tris, normals, gr


# ---------------------------------------------------------------- the body
class Body:
    """A car body lofted through cross-sections. section(z) gives half a cross-section from the
    middle of the floor round to the middle of the roof; the other half is its mirror."""

    NAMES = ['floor0', 'floor1', 'well', 'skin0', 'skin1', 'skin2', 'skin3', 'skin4', 'skin5', 'belt', 'sh1', 'sh2',
             'top', 'base', 'side', 'r0', 'rm', 'r1', 'roof1', 'roof2', 'crown']
    # Which part and smoothing group each band between two section points belongs to.
    BANDS = ['under', 'under', 'well', 'rocker', 'rocker', 'step', 'side', 'side', 'side', 'side', 'side',
             'side', 'shelf', 'house', 'house', 'rail', 'rail', 'roof', 'roof', 'roof']

    def __init__(self, s):
        self.s = s

    def arch(self, z):
        s, top = self.s, None
        for az in s['axles']:
            d = abs(z - az)
            if d <= s['arch_r']:
                y = s['wheel_y'] + math.sqrt(s['arch_r'] ** 2 - d * d)
                top = y if top is None else max(top, y)
        return top

    def flare(self, z, y):
        """Fender lips: the side swells a little round each wheel opening."""
        s, best = self.s, 0
        if not s.get('flare'):
            return 0
        for az in s['axles']:
            dz = abs(z - az)
            d = math.hypot(dz, y - s['wheel_y']) - s['arch_r'] if y >= s['wheel_y'] else dz - s['arch_r']
            if d >= -.002:
                best = max(best, 1 - max(d, 0) / s['flare_w'])
        return s['flare'] * smooth(best)

    def section(self, z):
        s = self.s
        yr, w = s['YR'](z), s['W'](z)
        ya = self.arch(z)
        ya = yr if ya is None else max(ya, yr)
        # The side from the rocker up to the belt, as (height, half-width) pairs.
        ysk = s['YSK'](z)
        skin = [(yr, s['WR'](z)), (yr + s['rocker_round'], s['WR'](z) + s['rocker_bulge']), (ysk, s['WSK'](z)),
                (ysk + .004, w - s['step_in']), (lerp(ysk, s['YCR'](z), .55), w + s['low_bulge']),
                (s['YCR'](z), w + s['crease_out']), (s['YBELT'](z), w - s['tumble'])]

        def side_x(y):
            if y <= skin[0][0]:
                return skin[0][1]
            for (y0, x0), (y1, x1) in zip(skin, skin[1:]):
                if y <= y1:
                    return lerp(x0, x1, (y - y0) / max(y1 - y0, 1e-9))
            return skin[-1][1]

        out = [(0, yr), (s['XI'], yr), (s['XI'], ya)]
        for y, x in skin:
            y = max(y, ya)
            x = side_x(ya) if y == ya and y > skin[0][0] else x
            out.append((x + self.flare(z, y), y))
        # Shoulder: a round from the belt over to the top.
        xb, yb0 = out[-1]
        rs = s['RSH'](z)
        for a in (30, 60, 86):
            t = math.radians(a)
            out.append((xb - rs + rs * math.cos(t), yb0 + rs * math.sin(t)))
        top = out[-1]
        # Greenhouse: base B, corner K, roof edge and crown.
        B = Vector((min(s['WG0'](z), top[0] - .004), s['YB'](z)))
        yc = s['YC'](z)
        K = Vector((min(s['WGK'](z), B.x), max(s['YRT'](z), B.y)))
        gh = K.y - B.y
        rr = min(s['RR'](z), gh * .42, max((B - K).length * .45, 0))
        C0 = Vector((0, yc))
        if (B - K).length > 1e-6:
            R0 = K + (B - K).normalized() * rr
        else:
            R0 = K.copy()
        R1 = K + (C0 - K).normalized() * rr if (C0 - K).length > 1e-6 else K.copy()
        Rm = R0 * .25 + K * .5 + R1 * .25
        G1 = (B + R0) / 2
        if gh > 1e-4:
            out_dir = Vector((R0.y - B.y, -(R0.x - B.x))).normalized()
            G1 = G1 + out_dir * s['side_bulge'] * min(1, gh / .2)
        out += [tuple(B), tuple(G1), tuple(R0), tuple(Rm), tuple(R1)]
        for f in (2 / 3, 1 / 3):
            x = R1.x * f
            out.append((x, R1.y + (yc - R1.y) * (1 - f * f)))
        out.append((0, yc))
        # The ceiling of a wheel well slopes down inboard, so it stays under a low hood instead of coming up through it.
        if ya > yr:
            f = clamp(s['XI'] / max(R1.x, 1e-6), 0, 1)
            out[2] = (s['XI'], min(ya, R1.y + (yc - R1.y) * (1 - f * f) - .022))
        return out, {'ya': ya, 'B': B, 'K': K, 'R0': R0, 'R1': R1, 'yc': yc, 'gh': gh}

    def rings(self):
        s = self.s
        zs = set(s['rings'])
        r, wy = s['arch_r'], s['wheel_y']
        for az in s['axles']:
            n = s['arch_steps']
            for i in range(n + 1):
                zs.add(round(az + r * math.cos(math.pi * i / n), 4))
            zs.add(round(az - r - .003, 4))
            zs.add(round(az + r + .003, 4))
        zs = sorted(z for z in zs if s['tail'] <= z <= s['nose'])
        # No band longer than max_gap, so the light runs smoothly over long panels.
        gap, out = s.get('max_gap', .18), [zs[0]]
        for z in zs[1:]:
            k = math.ceil((z - out[-1]) / gap - 1e-6)
            out += [round(lerp(out[-1], z, i / k), 4) for i in range(1, k)] + [z]
        return out

    def point3(self, x, y, z):
        """Moves a section point toward the ends so the nose and tail curve in plan and side view."""
        s = self.s
        dz = 0
        if z > s['nose_from']:
            b = smooth((z - s['nose_from']) / (s['nose'] - s['nose_from']))
            dz += b * s['nose_dz'](x, y)
        if z < s['tail_from']:
            b = smooth((s['tail_from'] - z) / (s['tail_from'] - s['tail']))
            dz += b * s['tail_dz'](x, y)
        return (x, y, z + dz)

    def build(self):
        s = self.s
        zs = self.rings()
        self.zs = zs
        secs = [self.section(z) for z in zs]
        self.infos = [info for _, info in secs]
        n = len(secs[0][0])
        pts, faces, groups, parts = [], [], [], []
        grid = []
        for z, (sec, info) in zip(zs, secs):
            row = []
            for x, y in sec:
                row.append(len(pts))
                pts.append(self.point3(x, y, z))
            grid.append(row)
        mgrid = []
        for row in grid:
            mrow = []
            for i in row:
                x, y, z = pts[i]
                mrow.append(len(pts))
                pts.append((-x, y, z))
            mgrid.append(mrow)
        for k in range(len(zs) - 1):
            zm = (zs[k] + zs[k + 1]) / 2
            for j in range(n - 1):
                band = self.BANDS[j]
                part = s['part_of'](band, zm, j, self, secs[k][1], secs[k + 1][1])
                # The edge of a wheel opening belongs to the black well, not to the skirt beside it.
                if band in ('rocker', 'step') and part != 'paint' and (self.arch(zs[k]) is None) != (self.arch(zs[k + 1]) is None):
                    part = 'trim'
                group = s['group_of'](band, zm) if 'group_of' in s else band
                for g, flip in ((grid, False), (mgrid, True)):
                    a, b, c, d = g[k][j], g[k][j + 1], g[k + 1][j + 1], g[k + 1][j]
                    quad = (a, b, c, d) if not flip else (a, d, c, b)
                    pa, pb, pc, pd = (Vector(pts[i]) for i in quad)
                    if (pa - pc).length < (pb - pd).length:
                        tri = [(quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3])]
                    else:
                        tri = [(quad[0], quad[1], quad[3]), (quad[1], quad[2], quad[3])]
                    for t in tri:
                        faces.append(t)
                        groups.append(group)
                        parts.append(part)
        # Caps close the nose and the tail.
        for k, sign in ((len(zs) - 1, 1), (0, -1)):
            loop = [pts[i] for i in grid[k]] + [pts[i] for i in mgrid[k]][::-1]
            flat = []
            for p in loop:
                q = (round(p[0], 5), round(p[1], 5))
                if not flat or flat[-1] != q:
                    flat.append(q)
            if flat[0] == flat[-1]:
                flat.pop()
            z0 = zs[k]
            # Its rim keeps the body's own corner points and no others, so no crack opens between the two.
            tri_pts, tris = cdt(flat, [], s.get('cap_step', .13), dense=False)
            base = len(pts)
            for x, y in tri_pts:
                pts.append(self.point3(x, y, z0))
            for t in tris:
                faces.append(tuple(base + i for i in (t if sign > 0 else t[::-1])))
                groups.append('nose' if sign > 0 else 'tail')
                parts.append(s['cap_part'])
        self.raw = (pts, faces, groups, parts)
        verts, tris, normals, gr = shade(pts, faces, groups, s['smooth_angle'])
        # Map back to parts: shade() may drop faces, so rebuild the list alongside.
        part_of_face = {}
        key = lambda p: (round(p[0], 5), round(p[1], 5), round(p[2], 5))
        ids = {}
        for p in pts:
            ids.setdefault(key(p), len(ids))
        kept = []
        for f, p in zip(faces, parts):
            a, b, c = (ids[key(pts[i])] for i in f)
            if len({a, b, c}) < 3:
                continue
            if (verts[b] - verts[a]).cross(verts[c] - verts[a]).length < 1e-10:
                continue
            kept.append(p)
        self.verts, self.tris, self.normals, self.parts = verts, tris, normals, kept
        self.bvh = BVHTree.FromPolygons([tuple(v) for v in verts], tris)
        return self

    def edge(self, z):
        """Where the window lines run at z on the finished body, which is straight between its cross-sections."""
        i = clamp(bisect_right(self.zs, z) - 1, 0, len(self.zs) - 2)
        t = clamp((z - self.zs[i]) / (self.zs[i + 1] - self.zs[i]), 0, 1)
        return {k: self.infos[i][k].lerp(self.infos[i + 1][k], t) for k in ('B', 'K', 'R0', 'R1')}

    def stops(self, z0, z1):
        """z0, z1 and every cross-section between them, going the same way."""
        lo, hi = min(z0, z1), max(z0, z1)
        zs = [lo] + [z for z in self.zs if lo + .004 < z < hi - .004] + [hi]
        return zs if z0 <= z1 else zs[::-1]

    def emit(self, mesh):
        for (a, b, c), (na, nb, nc), part in zip(self.tris, self.normals, self.parts):
            mesh.add(part, self.verts[a], self.verts[b], self.verts[c], na, nb, nc)

    # ------------------------------------------------------------ projection onto the body
    AXES = {'+x': ((1, 0, 0), lambda u, v: (5, v, u)), '-x': ((-1, 0, 0), lambda u, v: (-5, v, u)),
            'top': ((0, 1, 0), lambda u, v: (u, 5, v)), 'front': ((0, 0, 1), lambda u, v: (u, v, 6)),
            'rear': ((0, 0, -1), lambda u, v: (u, v, -6))}

    FLAT = {'+x': lambda p: (p.z, p.y), '-x': lambda p: (p.z, p.y), 'top': lambda p: (p.x, p.z), 'front': lambda p: (p.x, p.y),
            'rear': lambda p: (p.x, p.y)}

    def folds(self, plane, box):
        """The body's own edges as seen from a drawing's side, near that drawing (u0, v0, u1, v1)."""
        if not hasattr(self, 'seen'):
            self.seen = {}
        if plane not in self.seen:
            d, flat, out = Vector(self.AXES[plane][0]), self.FLAT[plane], []
            for t, (a, b, c) in enumerate(self.tris):
                A, B, C = self.verts[a], self.verts[b], self.verts[c]
                n = (B - A).cross(C - A)
                if n.length < 1e-12 or n.normalized().dot(d) < .02:
                    continue
                m = (A + B + C) / 3
                if any(self.first(plane, *flat(q)) == t for q in (m, A.lerp(m, .1), B.lerp(m, .1), C.lerp(m, .1))):
                    out.append([flat(q) for q in (A, B, C)])
            self.seen[plane] = out
        u0, v0, u1, v1 = box
        return [t for t in self.seen[plane] if min(p[0] for p in t) < u1 and max(p[0] for p in t) > u0
                and min(p[1] for p in t) < v1 and max(p[1] for p in t) > v0]

    def first(self, plane, u, v):
        d, origin = self.AXES[plane]
        return self.bvh.ray_cast(Vector(origin(u, v)), -Vector(d), 20)[2]

    def hit(self, plane, u, v):
        d, origin = self.AXES[plane]
        o = Vector(origin(u, v))
        loc, nrm, idx, dist = self.bvh.ray_cast(o, -Vector(d), 20)
        if loc is None:
            return None, None
        a, b, c = (self.verts[i] for i in self.tris[idx])
        na, nb, nc = self.normals[idx]
        w = barycentric(loc, a, b, c)
        n = (na * w[0] + nb * w[1] + nc * w[2]).normalized()
        return loc, n


def barycentric(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-14:
        return (1, 0, 0)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return (1 - v - w, v, w)


def cdt(outline, holes, step, dense=True, folds=()):
    """Triangulates a closed 2D outline (with holes) and adds inner points so it can bend. folds: triangles whose
    edges the drawing is cut along, so each piece of it lies flat on one of them."""
    # Long edges get points along them so the drawing can follow a curved panel.
    seg = step or .045
    loops = []
    for loop in [outline] + list(holes):
        if not dense:
            loops.append(list(loop))
            continue
        points = []
        for i in range(len(loop)):
            a, b = Vector(loop[i]), Vector(loop[(i + 1) % len(loop)])
            k = max(1, math.ceil((b - a).length / seg))
            points += [tuple(a.lerp(b, j / k)) for j in range(k)]
        loops.append(points)
    outline, holes = loops[0], loops[1:]
    verts, faces = [], []
    for loop in loops:
        base = len(verts)
        verts += [Vector(p) for p in loop]
        faces.append(list(range(base, base + len(loop))))
    if step:
        xs = [p[0] for p in outline]
        ys = [p[1] for p in outline]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        nx, ny = max(1, int((x1 - x0) / step)), max(1, int((y1 - y0) / step))
        for i in range(1, nx):
            for j in range(1, ny):
                p = (x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny)
                if inside(p, outline) and not any(inside(p, h) for h in holes) and \
                        all(edge_distance(p, l) > step * .35 for l in loops):
                    verts.append(Vector(p))
    if folds:
        ids, cuts = {}, set()
        for tri in folds:
            row = []
            for q in tri:
                k = (round(q[0], 6), round(q[1], 6))
                if k not in ids:
                    ids[k] = len(verts)
                    verts.append(Vector(q))
                row.append(ids[k])
            cuts |= {(min(a, b), max(a, b)) for a, b in zip(row, row[1:] + row[:1]) if a != b}
        for f in faces:
            cuts |= {(a, b) for a, b in zip(f, f[1:] + f[:1])}
        res = geometry.delaunay_2d_cdt(verts, list(cuts), [], 0, 1e-6)
    else:
        res = geometry.delaunay_2d_cdt(verts, [], faces, 2, 1e-6)
    out_verts, out_faces = res[0], res[2]
    tris = []
    for f in out_faces:
        for i in range(1, len(f) - 1):
            tris.append((f[0], f[i], f[i + 1]))
    # Keep only triangles inside the outline and outside the holes (output 2 already does; this is a guard).
    keep, got = [], 0
    for t in tris:
        c = sum((out_verts[i] for i in t), Vector((0, 0))) / 3
        if inside(c, outline) and not any(inside(c, h) for h in holes):
            keep.append(t)
            a, b, d = (out_verts[i] for i in t)
            got += abs((b - a).cross(d - a)) / 2
    want = area(outline) - sum(area(h) for h in holes)
    if folds and abs(got - want) > want * .002 + 1e-6:
        print(f'   drawing cut wrong: {got:.5f} for {want:.5f}, {len(outline)} points', flush=True)
    return [tuple(v) for v in out_verts], keep


def area(loop):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1]))) / 2


def ccw(tri_pts, t):
    a, b, c = (Vector(tri_pts[i]) for i in t)
    return (b - a).cross(c - a) > 0 if hasattr(Vector, 'cross') else True


# ---------------------------------------------------------------- overlays
class Decals:
    """Flat drawings laid onto the body along an axis, lifted off it by a small gap."""

    def __init__(self, body, mesh):
        self.body, self.mesh = body, mesh

    def lay(self, part, plane, outline, gap=.004, holes=(), step=0, uv=None, into=None):
        """The drawing is cut along the body's own triangles, so every piece lies flat on the panel under it. Drawings
        laid one over another therefore never cut through each other or the paint; the larger gap is always on top.
        (Until Preview 42 they had triangles of their own, and corners of one came through the next.)"""
        us, vs = [p[0] for p in outline], [p[1] for p in outline]
        pts, tris = cdt(outline, holes, 0, False, self.body.folds(plane, (min(us), min(vs), max(us), max(vs))))
        hits = {}
        for i in {i for t in tris for i in t}:
            u, v = pts[i]
            for du, dv in ((0, 0), (1e-4, 0), (-1e-4, 0), (0, 1e-4), (0, -1e-4)):
                hits[i] = self.body.hit(plane, u + du, v + dv)
                if hits[i][0] is not None:
                    break
        d = Vector(Body.AXES[plane][0])
        data = into
        for t in tris:
            if any(hits[i][0] is None for i in t):
                continue
            # A corner past the panel's edge lands on whatever is behind it: leave that piece out.
            mid, _ = self.body.hit(plane, sum(pts[i][0] for i in t) / 3, sum(pts[i][1] for i in t) / 3)
            if mid is None or abs(mid.dot(d) - sum(hits[i][0].dot(d) for i in t) / 3) > .01:
                continue
            # Face outward: the triangle's normal must point along the axis the drawing was laid from.
            a, b, c = (hits[i][0] + hits[i][1] * gap for i in t)
            na, nb, nc = (hits[i][1] for i in t)
            f = (b - a).cross(c - a)
            # A panel seen edge-on is round the corner from the drawing (the tail, from the side): not part of it.
            if f.length < 1e-9 or abs(f.normalized().dot(d)) < .08:
                continue
            corners = [t[k] for k in ((0, 1, 2) if f.dot(na + nb + nc) >= 0 else (0, 2, 1))]
            if data is not None:
                base = len(data['position']) // 3
                for i in corners:
                    p = hits[i][0] + hits[i][1] * gap
                    data['position'] += [p.x, p.y, p.z]
                    data['normal'] += list(hits[i][1])
                    if uv:
                        data['uv'] += list(uv(*pts[i]))
                data['index'] += [base, base + 1, base + 2]
            else:
                ps = [hits[i][0] + hits[i][1] * gap for i in corners]
                ns = [hits[i][1] for i in corners]
                self.mesh.add(part, ps[0], ps[1], ps[2], ns[0], ns[1], ns[2])

    def both(self, part, outline_plus, gap=.004, step=.06, holes=()):
        """Lays a side drawing (z, y) on the driver's side and its mirror on the other."""
        self.lay(part, '+x', outline_plus, gap, holes, step)
        self.lay(part, '-x', outline_plus, gap, holes, step)

    def pair(self, part, plane, outline, gap=.004, step=.06, holes=()):
        """Lays a front/rear/top drawing (x, y or x, z) and its mirror across the middle."""
        self.lay(part, plane, outline, gap, holes, step)
        self.lay(part, plane, [(-x, y) for x, y in outline][::-1], gap, [[(-x, y) for x, y in h][::-1] for h in holes], step)


def within(inner, outer, room=.003):
    """Stops the build if a light would hang over the edge of the lamp it sits in."""
    for p in inner:
        if not inside(p, outer) or edge_distance(p, outer) < room:
            raise SystemExit(f'light at ({p[0]:.3f}, {p[1]:.3f}) is off its lamp by {edge_distance(p, outer):.4f}')
    return inner


def new_data(uv=False):
    d = {'position': [], 'normal': [], 'index': []}
    if uv:
        d['uv'] = []
    return d


# ---------------------------------------------------------------- solids
def box_between(mesh, part, corners):
    """Eight corners: bottom four then top four, each going round the same way."""
    b, t = corners[:4], corners[4:]
    quads = [(b[3], b[2], b[1], b[0]), (t[0], t[1], t[2], t[3])]
    for i in range(4):
        j = (i + 1) % 4
        quads.append((b[i], b[j], t[j], t[i]))
    for q in quads:
        mesh.add(part, q[0], q[1], q[2])
        mesh.add(part, q[0], q[2], q[3])


def sheet(mesh, part, rows, thick=0):
    """A surface through rows of points (each row the same length); thick adds a back face and edges."""
    for r in range(len(rows) - 1):
        for i in range(len(rows[r]) - 1):
            a, b, c, d = rows[r][i], rows[r][i + 1], rows[r + 1][i + 1], rows[r + 1][i]
            mesh.add(part, a, b, c)
            mesh.add(part, a, c, d)


def extrude(mesh, part, outline, y0, y1, plane='xz'):
    """A slab: outline in (x, z) from height y0 to y1."""
    pts, tris = cdt(outline, [], 0)
    for t in tris:
        a, b, c = (Vector((pts[i][0], y1, pts[i][1])) for i in t)
        if (b - a).cross(c - a).y < 0:
            b, c = c, b
        mesh.add(part, a, b, c)
        a2, b2, c2 = (Vector((p.x, y0, p.z)) for p in (a, c, b))
        mesh.add(part, a2, b2, c2)
    n = len(outline)
    for i in range(n):
        (x0, z0), (x1, z1) = outline[i], outline[(i + 1) % n]
        a, b = Vector((x0, y0, z0)), Vector((x1, y0, z1))
        c, d = Vector((x1, y1, z1)), Vector((x0, y1, z0))
        f = (b - a).cross(c - a)
        mid = (a + c) / 2
        cen = Vector((sum(p[0] for p in outline) / n, mid.y, sum(p[1] for p in outline) / n))
        if f.dot(mid - cen) < 0:
            a, b, c, d = b, a, d, c
        mesh.add(part, a, b, c)
        mesh.add(part, a, c, d)


# ---------------------------------------------------------------- wheels
class Rim(tuple):
    """A part of the rim itself. Its finish and color are the player's (js/preview/rims.js); this is only how light it is."""


def rim_tone(k):
    return Rim((k, k, k))


RIMS = {
    # rim radius, nut and brake disc colors; each series has its own design.
    'premier': dict(rim=.268, nut=(.62, .07, .08), rotor=(.24, .24, .25)),
    'challenger': dict(rim=.25, nut=(.78, .79, .8), rotor=(.22, .22, .23)),
    'grassroots': dict(rim=.235, nut=(.74, .74, .7), rotor=None),
}


# How far a spoke's face leans at its edges.
CROWN = .55


def wheel(series, around=24):
    """One wheel, colored by its points, its face toward +x. js/preview/cars.js turns the left-side wheels
    round so the face always looks out. Dished spokes stand in front of a dark barrel, so the rim has depth.
    premier: 10 Y-shaped split spokes, a brake disc behind them and a red center-lock nut.
    challenger: five pairs of spokes, five lug nuts and a brake disc.
    grassroots: 12 thin spokes and a six-sided center cap."""
    k = RIMS[series]
    data = {'position': [], 'normal': [], 'color': [], 'rim': [], 'index': []}
    hw, rim = .172, k['rim']
    spoke, lip, hub, barrel = rim_tone(1), rim_tone(1), rim_tone(.9), rim_tone(.3)
    rubber, wall, bead, dark, back = (.020, .022, .025), (.032, .034, .038), (.014, .016, .018), (.035, .037, .04), (.01, .011, .012)

    def band(p0, p1, color, n=around, normal=None, round_to=None):
        (x0, r0), (x1, r1) = p0, p1
        dx, dr = x1 - x0, r1 - r0
        L = math.hypot(dx, dr) or 1
        nx, nr = normal if normal else (-dr / L, dx / L)
        base = len(data['position']) // 3
        for x, r in (p0, p1):
            if round_to and r == r1:
                nx, nr = round_to
            for i in range(n + 1):
                a = 2 * math.pi * i / n
                data['position'] += [x, r * math.cos(a), r * math.sin(a)]
                data['normal'] += [nx, nr * math.cos(a), nr * math.sin(a)]
                data['color'] += list(color)
                data['rim'].append(int(isinstance(color, Rim)))
        for i in range(n):
            a, b, c, d = base + i, base + i + 1, base + n + 2 + i, base + n + 1 + i
            data['index'] += [a, b, c, a, c, d]

    def disc(x, r, color, n=around, facing=1, dome=0):
        base = len(data['position']) // 3
        data['position'] += [x, 0, 0]
        data['normal'] += [facing, 0, 0]
        data['color'] += list(color)
        data['rim'].append(int(isinstance(color, Rim)))
        for i in range(n):
            a = 2 * math.pi * i / n
            data['position'] += [x, r * math.cos(a), r * math.sin(a)]
            data['normal'] += [facing * math.cos(dome), math.sin(dome) * math.cos(a), math.sin(dome) * math.sin(a)]
            data['color'] += list(color)
            data['rim'].append(int(isinstance(color, Rim)))
        for i in range(n):
            j = (i + 1) % n
            data['index'] += [base, base + 1 + i, base + 1 + j] if facing > 0 else [base, base + 1 + j, base + 1 + i]

    def quad(ps, color, lean=None):
        a, b, c = (Vector(p) for p in ps[:3])
        nrm = (b - a).cross(c - a).normalized()
        base = len(data['position']) // 3
        for i, p in enumerate(ps):
            data['position'] += list(p)
            data['normal'] += list((nrm + lean[i]).normalized() if lean else nrm)
            data['color'] += list(color)
            data['rim'].append(int(isinstance(color, Rim)))
        data['index'] += [base, base + 1, base + 2, base, base + 2, base + 3]

    def face_x(r):
        # Dished: the face sits deeper toward the hub.
        return lerp(hw - .058, hw - .03, clamp((r - .07) / (rim - .08), 0, 1))

    def bar(r0, a0, r1, a1, w0, w1, color, depth=.024):
        """A spoke from (r0, a0) to (r1, a1): its face and both sides."""
        p0 = Vector((0, r0 * math.cos(a0), r0 * math.sin(a0)))
        p1 = Vector((0, r1 * math.cos(a1), r1 * math.sin(a1)))
        d = (p1 - p0).normalized()
        side = Vector((0, -d.z, d.y))
        x0, x1 = face_x(r0), face_x(r1)
        f = [p0 - side * w0 / 2, p0 + side * w0 / 2, p1 + side * w1 / 2, p1 - side * w1 / 2]
        xs = [x0, x0, x1, x1]
        front = [(xs[i], f[i].y, f[i].z) for i in range(4)]
        backs = [(xs[i] - depth, f[i].y, f[i].z) for i in range(4)]
        # Shaded as if the face were rounded, so light runs along each spoke instead of filling it flat.
        quad([front[0], front[3], front[2], front[1]], color, [-side * CROWN, -side * CROWN, side * CROWN, side * CROWN])
        shade_side = Rim(c * .6 for c in color)
        quad([front[0], backs[0], backs[3], front[3]], shade_side)
        quad([front[1], front[2], backs[2], backs[1]], shade_side)

    def nut(cx, cy, cz, r, h, sides, color):
        base = len(data['position']) // 3
        for i in range(sides):
            a = 2 * math.pi * (i + .5) / sides
            for x in (cx, cx + h):
                data['position'] += [x, cy + r * math.cos(a), cz + r * math.sin(a)]
                data['normal'] += [0, math.cos(a), math.sin(a)]
                data['color'] += list(color)
                data['rim'].append(int(isinstance(color, Rim)))
        for i in range(sides):
            j = (i + 1) % sides
            data['index'] += [base + 2 * i, base + 2 * j, base + 2 * j + 1, base + 2 * i, base + 2 * j + 1, base + 2 * i + 1]
        cap = len(data['position']) // 3
        data['position'] += [cx + h + .004, cy, cz]
        data['normal'] += [1, 0, 0]
        data['color'] += list(color)
        data['rim'].append(int(isinstance(color, Rim)))
        for i in range(sides):
            a = 2 * math.pi * (i + .5) / sides
            data['position'] += [cx + h, cy + r * math.cos(a), cz + r * math.sin(a)]
            data['normal'] += [.6, .8 * math.cos(a), .8 * math.sin(a)]
            data['color'] += list(color)
            data['rim'].append(int(isinstance(color, Rim)))
        for i in range(sides):
            data['index'] += [cap, cap + 1 + i, cap + 1 + (i + 1) % sides]

    # Tire: tread across the full width, round shoulders, sidewalls down to the bead.
    band((-(hw - .034), .4), (hw - .034, .4), rubber, normal=(0, 1))
    for sgn in (1, -1):
        band((sgn * (hw - .034), .4), (sgn * (hw - .004), .385), rubber)
        band((sgn * (hw - .004), .385), (sgn * hw, .368), rubber)
        band((sgn * hw, .368), (sgn * (hw + .006), (rim + .368) / 2 + .008), wall)
        band((sgn * (hw + .006), (rim + .368) / 2 + .008), (sgn * (hw - .004), rim + .016), wall)
    disc(-(hw - .004), rim + .016, dark, facing=-1)
    # Rim: bead seat, a bright lip, then the dark barrel back to a dark wall.
    # The rim has the tire's 24 sides; its bead starts a little outside the sidewall to close the seam.
    band((hw - .002, rim + .021), (hw - .014, rim + .004), bead, 24)
    band((hw - .014, rim + .004), (hw - .03, rim - .012), lip, 24, normal=(.92, -.4), round_to=(.35, -.94))
    band((hw - .03, rim - .012), (hw - .13, rim - .012), barrel, 24, normal=(0, -1))
    disc(hw - .13, rim - .012, back, 24)
    if k['rotor']:
        # The brake disc, seen through the spokes.
        band((hw - .095, rim - .045), (hw - .095, .1), k['rotor'], normal=(1, 0))
    if series == 'premier':
        for i in range(10):
            a = 2 * math.pi * i / 10
            bar(.07, a, .165, a, .036, .03, spoke)
            for t in (-1, 1):
                bar(.16, a + t * .03, rim - .014, a + t * .145, .024, .018, spoke)
        disc(face_x(.07) + .002, .075, hub, dome=.5)
        nut(face_x(.07), 0, 0, .045, .03, 6, k['nut'])
    elif series == 'challenger':
        for i in range(5):
            a = 2 * math.pi * i / 5
            for t in (-1, 1):
                bar(.07, a + t * .07, rim - .014, a + t * .2, .03, .024, spoke)
        disc(face_x(.07) + .002, .1, hub, dome=.4)
        for i in range(5):
            a = 2 * math.pi * i / 5 + math.pi / 5
            nut(face_x(.07) + .002, .072 * math.cos(a), .072 * math.sin(a), .013, .018, 6, k['nut'])
        disc(face_x(.07) + .02, .032, (.06, .062, .066))
    else:
        for i in range(12):
            a = 2 * math.pi * i / 12
            bar(.07, a, rim - .014, a, .026, .02, spoke)
        disc(face_x(.07) + .002, .075, hub, dome=.5)
        nut(face_x(.07), 0, 0, .042, .026, 6, k['nut'])
    return data


# ---------------------------------------------------------------- export
def pack(mesh):
    """Shares identical corners and rounds numbers so the file stays small."""
    parts = {}
    for part, tris in mesh.tris.items():
        lookup, d = {}, {'position': [], 'normal': [], 'index': []}
        for ps, ns in tris:
            row = []
            for p, n in zip(ps, ns):
                n = n.normalized()
                k = (round(p.x, 4), round(p.y, 4), round(p.z, 4), round(n.x, 3), round(n.y, 3), round(n.z, 3))
                if k not in lookup:
                    lookup[k] = len(lookup)
                    d['position'] += k[:3]
                    d['normal'] += k[3:]
                row.append(lookup[k])
            # A sliver that rounds away to a line is left out.
            if len({tuple(d['position'][3 * i:3 * i + 3]) for i in row}) == 3:
                d['index'] += row
        if d['index']:
            parts[part] = d
    return parts


def tidy(d):
    out = {}
    for k, v in d.items():
        if k == 'index':
            out[k] = v
        elif k == 'rim':
            out[k] = v
        elif k in ('position', 'uv'):
            out[k] = [round(x, 4) for x in v]
        else:
            out[k] = [round(x, 3) for x in v]
    return out


def weld(d):
    """The same for one laid-on drawing: corners shared, slivers left out."""
    out, lookup = {k: [] for k in d}, {}
    size = {'position': (3, 4), 'normal': (3, 3), 'uv': (2, 4)}
    for t in range(0, len(d['index']), 3):
        row = [tuple(round(x, size[k][1]) for k in d if k != 'index' for x in d[k][i * size[k][0]:(i + 1) * size[k][0]]) for i in d['index'][t:t + 3]]
        if len({r[:3] for r in row}) < 3:
            continue
        for i, r in zip(d['index'][t:t + 3], row):
            if r not in lookup:
                lookup[r] = len(lookup)
                for k in d:
                    if k != 'index':
                        out[k] += d[k][i * size[k][0]:(i + 1) * size[k][0]]
            out['index'].append(lookup[r])
    return tidy(out)


def tri_count(d):
    return len(d['index']) // 3


# ---------------------------------------------------------------- shared dressing
class Zones:
    """Where the glass sits along the car: cowl (windshield foot), header, B-pillar, quarter glass, back glass, deck."""

    def __init__(self, **k):
        self.__dict__.update(k)


def greenhouse(curve_in, base, z0, z1):
    """Height or width inside the greenhouse; outside it the value follows base so the roof folds flat."""
    return lambda z: base(z) if z <= z0 or z >= z1 else max(curve_in(z), base(z)) if curve_in is not None else base(z)


def window_parts(zn, rocker, span=(-9, 9)):
    """rocker: the part the lower side takes, 'accent', 'paint' or 'trim' (a black skirt), between the
    z values in span; past them, round the corners, it is paint."""
    def part_of(band, zm, j, body, a, b):
        if band in ('under', 'well'):
            return 'trim'
        if band in ('rocker', 'step'):
            if band == 'step' and rocker == 'trim' or not span[0] < zm < span[1]:
                return 'paint'
            return rocker
        return 'paint'
    return part_of


def framed(dec, part, plane, outline, border, gap):
    """Glass or a lamp in a black frame. The frame is a ring that runs just under the glass, never all the way behind it."""
    dec.lay('trim', plane, grow(outline, border), gap - .003, holes=[grow(outline, -.006)])
    dec.lay(part, plane, outline, gap)


def side_glass(body, dec, z_from, z_to, inset=.028, top_inset=.022, part='glass', gap=.0055, plane='+x'):
    """Glass laid on the greenhouse side between two z values, following the sill and the rail."""
    top, bot = [], []
    for z in body.stops(z_from, z_to):
        info = body.edge(z)
        yb, yt = info['B'].y + inset, info['R0'].y - top_inset
        if yt - yb < .012:
            continue
        bot.append((z, yb))
        top.append((z, yt))
    if len(bot) < 2:
        return
    outline = bot + top[::-1]
    framed(dec, part, plane, outline, .016, gap)
    return outline


def top_glass(body, dec, z_from, z_to, inset=.03, part='glass', gap=.0055):
    """Glass laid from above between the two rails (windshield or back glass)."""
    right = [(body.edge(z)['R1'].x - inset, z) for z in body.stops(z_from, z_to)]
    outline = [(x, z) for x, z in right] + [(-x, z) for x, z in right[::-1]]
    framed(dec, part, 'top', outline, .018, gap)
    return outline


def roof_mark(body, x0, z0, z1, gap):
    data = new_data(True)
    dec = Decals(body, None)
    outline = [(-x0, z0), (x0, z0), (x0, z1), (-x0, z1)]
    dec.lay(None, 'top', outline, gap, step=.08, uv=lambda x, z: ((x + x0) / (2 * x0), (z1 - z) / (z1 - z0)), into=data)
    return data


def door_marks(body, zc, yc, w, h, gap=.006):
    """The door number patches, driver's side last. Each reads correctly from its own side."""
    out = []
    for plane, sign in (('-x', -1), ('+x', 1)):
        data = new_data(True)
        dec = Decals(body, None)
        outline = [(zc - w / 2, yc - h / 2), (zc + w / 2, yc - h / 2), (zc + w / 2, yc + h / 2), (zc - w / 2, yc + h / 2)]
        uv = (lambda z, y: (.5 + (z - zc) / w, .5 + (y - yc) / h)) if sign < 0 else (lambda z, y: (.5 - (z - zc) / w, .5 + (y - yc) / h))
        dec.lay(None, plane, outline, gap, step=.09, uv=uv, into=data)
        out.append(data)
    return out


def hood_logo(body, z0, z1, gap=.0065, side=None, rear=None):
    data = new_data(True)
    del data['normal']
    dec = Decals(body, None)
    tmp = new_data(True)
    outline = [(-.77, z0), (.77, z0), (.77, z1), (-.77, z1)]
    dec.lay(None, 'top', outline, gap, step=.09, uv=lambda x, z: ((x + .77) / 1.54, (z1 - z) / (z1 - z0)), into=tmp)
    if side:
        zc0, zc1, y0, y1 = side
        for plane, sign in (('-x', -1), ('+x', 1)):
            outline = [(zc0, y0), (zc1, y0), (zc1, y1), (zc0, y1)]
            w = zc1 - zc0
            uv = (lambda z, y: ((z - zc0) / w, (y - y0) / (y1 - y0))) if sign < 0 else (lambda z, y: ((zc1 - z) / w, (y - y0) / (y1 - y0)))
            dec.lay(None, plane, outline, gap, step=.1, uv=uv, into=tmp)
    if rear:
        # The same logo across the rear panel, sized to the picture (512 x 284) so it is not stretched.
        y0, y1 = rear
        hw = (y1 - y0) * 512 / 284 / 2
        outline = [(-hw, y0), (hw, y0), (hw, y1), (-hw, y1)]
        dec.lay(None, 'rear', outline, gap, step=.1, uv=lambda x, y: ((hw - x) / (2 * hw), (y - y0) / (y1 - y0)), into=tmp)
    data['position'], data['uv'], data['index'] = tmp['position'], tmp['uv'], tmp['index']
    return data


def stripes(body, spans, x0, x1, gap):
    data = new_data()
    dec = Decals(body, None)
    for z0, z1 in spans:
        for a, b in ((x0, x1), (-x1, -x0)):
            dec.lay(None, 'top', [(a, z0), (b, z0), (b, z1), (a, z1)], gap, step=.12, into=data)
    return data


def spoiler(body, mesh, z, half, height, lean, thick=.012, part='trim', plates=True):
    """A blade standing on the deck lid, following its crown, leaning back by lean (radians from upright)."""
    n = 16
    base, tip, back_base, back_tip = [], [], [], []
    before = len(mesh.tris[part])
    d = Vector((0, math.cos(lean), -math.sin(lean)))
    t = Vector((0, math.sin(lean), math.cos(lean))) * thick
    for i in range(n + 1):
        x = -half + 2 * half * i / n
        loc, nrm = body.hit('top', x, z)
        y = loc.y - .012 if loc is not None else .85
        p = Vector((x, y, z))
        # The top edge follows the middle of the deck, not the drop at its shoulders, so the blade's ends do not sag.
        loc, _ = body.hit('top', clamp(x, -.72, .72), z)
        q = Vector((x, loc.y - .012, z)) + d * height
        base.append(p)
        tip.append(q)
        back_base.append(p - t)
        back_tip.append(q - t)
    sheet(mesh, part, [base, tip])
    sheet(mesh, part, [back_tip, back_base])
    sheet(mesh, part, [tip, back_tip])
    if plates:
        for i, s in ((0, -1), (n, 1)):
            p = base[i]
            a, b, c = p + Vector((0, 0, .1)), tip[i] + d * .01 + Vector((0, 0, -.015)), p + Vector((0, 0, -.05))
            for off in (0, -.008 * s):
                o = Vector((off, 0, 0))
                mesh.add(part, a + o, b + o, c + o)
                mesh.add(part, a + o, c + o, b + o)
    mesh.blade |= {tuple(round(v, 4) for v in p) for ps, _ in mesh.tris[part][before:] for p in ps}


def spoiler_runs(mesh, trim):
    """Which of the finished trim's corners draw the spoiler, as [first, end] runs of its index."""
    P, ix, runs = trim['position'], trim['index'], []
    for t in range(0, len(ix), 3):
        if all(tuple(P[3 * i:3 * i + 3]) in mesh.blade for i in ix[t:t + 3]):
            if runs and runs[-1][1] == t:
                runs[-1][1] = t + 3
            else:
                runs.append([t, t + 3])
    return runs


def diffuser(mesh, half, z_in, z_out, y_in, y_out, xs, low, thick=.016, part='trim'):
    """A floor that rises from y_in under the car to y_out past the tail, with fins hanging under it."""
    def ramp(z):
        return lerp(y_in, y_out, (z - z_in) / (z_out - z_in))
    box_between(mesh, part, [Vector(c) for c in (
        (-half, y_in, z_in), (half, y_in, z_in), (half, y_out, z_out), (-half, y_out, z_out),
        (-half, y_in + thick, z_in), (half, y_in + thick, z_in), (half, y_out + thick, z_out), (-half, y_out + thick, z_out))])
    # Fins: plates under the floor, from where it leaves the body back to its edge.
    za = z_in + .4 * (z_out - z_in)
    for x in xs:
        w = thick / 2
        box_between(mesh, part, [Vector(c) for c in (
            (x - w, low, za), (x + w, low, za), (x + w, low, z_out), (x - w, low, z_out),
            (x - w, ramp(za) + .005, za), (x + w, ramp(za) + .005, za), (x + w, y_out + .005, z_out), (x - w, y_out + .005, z_out))])


def splitter(body, mesh, y, half, reach, back, thick=.018, part='trim'):
    """A flat plate under the nose that follows its outline and sticks out by reach."""
    pts = []
    n = 16
    for i in range(n + 1):
        x = -half + 2 * half * i / n
        loc, nrm = body.hit('front', x, y + .05)
        zf = (loc.z if loc is not None else back) + reach * (1 - .55 * (x / half) ** 4)
        pts.append((x, zf))
    outline = [(half, back)] + pts[::-1] + [(-half, back)]
    outline = [(x, z) for x, z in outline]
    extrude(mesh, part, outline[::-1] if False else outline, y - thick, y)


# ---------------------------------------------------------------- one body, several makers
# The cars of a series share everything between the wheels: doors, roof, glass, sides, wheels. A maker's own model
# changes only the ends. Each entry of ends is a curve's name with new points for its tail (z below TAIL) and its nose
# (z above NOSE); between the two the curve keeps the series' points.
TAIL, NOSE = -1.85, 1.8


def reshaped(curve, points):
    keep = [(z, v) for z, v in zip(curve.x, curve.y) if (z > TAIL or not any(q < 0 for q, _ in points)) and (z < NOSE or not any(q > 0 for q, _ in points))]
    return Curve(*keep, *points)


# ---------------------------------------------------------------- Premier: Next Gen Cup car
def premier(ends=None, **own):
    zn = Zones(cowl=.99, header=.42, b_front=-.17, b_rear=-.29, q_rear=-.64, bg_top=-.64, deck=-1.58)
    YB = C((-2.275, .79), (-2.2, .858), (-2.05, .875), (-1.75, .89), (-1.45, .902), (-1.1, .905), (.85, .905), (.97, .878),
           (1.1, .852), (1.45, .835), (1.8, .806), (2.05, .76), (2.18, .71), (2.27, .632))
    house = C((-1.58, .9), (-1.3, .985), (-1.0, 1.085), (-.8, 1.155), (-.64, 1.2), (-.42, 1.232), (.15, 1.236), (.42, 1.212),
              (.6, 1.11), (.8, .99), (.99, .878))
    WG0 = C((-2.275, .7), (-2.15, .8), (-1.75, .86), (-1.45, .925), (-1.1, .935), (.85, .935), (1.05, .9), (1.4, .80),
            (1.9, .76), (2.27, .62))
    corner = C((-1.58, .86), (-1.2, .80), (-.9, .772), (-.64, .762), (.42, .762), (.7, .8), (.99, .86))
    s = dict(
        name='Preview Premier', nose=2.27, tail=-2.275, axles=(-1.3, 1.3), wheel_y=.4, arch_r=.452, arch_steps=14,
        wheels=[[-.87, .4, -1.3], [.87, .4, -1.3], [-.87, .4, 1.3], [.87, .4, 1.3]],
        rings=[-2.275, -2.27, -2.262, -2.25, -2.232, -2.21, -2.18, -2.14, -2.08, -2.0, -1.9, -1.58, -1.45, -1.3,
               -.98, -.84, -.72, -.64, -.5, -.36, -.29, -.17, -.02, .14, .29, .42, .55, .7, .84, .99, 1.85, 1.95,
               2.03, 2.1, 2.15, 2.19, 2.22, 2.24, 2.255, 2.265, 2.27],
        XI=.6,
        YR=C((-2.275, .205), (-2.2, .19), (-2.0, .17), (-1.8, .162), (1.8, .162), (2.05, .152), (2.2, .142), (2.27, .14)),
        WR=C((-2.275, .93), (-2.2, .99), (-2.05, 1.02), (-1.9, 1.03), (1.9, 1.03), (2.05, 1.0), (2.15, .95), (2.27, .78)),
        rocker_round=.02, rocker_bulge=.006,
        YSK=C((-2.275, .27), (-1.9, .29), (1.9, .29), (2.27, .27)),
        WSK=C((-2.275, .93), (-2.2, .99), (-2.05, 1.025), (-1.9, 1.04), (1.9, 1.04), (2.05, 1.01), (2.15, .955), (2.27, .785)),
        W=C((-2.275, .935), (-2.23, .985), (-2.15, 1.018), (-2.0, 1.028), (-1.3, 1.04), (-.8, 1.028), (.8, 1.028),
            (1.3, 1.04), (1.85, 1.028), (2.0, 1.01), (2.12, .965), (2.22, .88), (2.27, .78)),
        step_in=0, low_bulge=.004, crease_out=.007, tumble=.022,
        YCR=C((-2.275, .58), (2.27, .52)),
        YBELT=C((-2.275, .74), (-2.15, .79), (-1.9, .805), (-1.3, .812), (.0, .815), (1.3, .812), (1.8, .78), (2.05, .72),
                (2.18, .67), (2.27, .6)),
        RSH=C((-2.275, .04), (-2.1, .052), (2.0, .055), (2.27, .03)),
        YB=YB, WG0=WG0,
        YC=C((-2.275, .79), (-2.22, .852), (-2.15, .876), (-1.9, .886), (-1.58, .9), (-1.3, 1.0), (-1.0, 1.12), (-.8, 1.21),
             (-.64, 1.262), (-.4, 1.294), (0, 1.302), (.3, 1.292), (.42, 1.265), (.6, 1.145), (.8, 1.0), (.99, .862),
             (1.1, .838), (1.5, .8), (1.9, .755), (2.1, .718), (2.2, .682), (2.27, .622)),
        RR=C((-1.6, .02), (-1.0, .045), (.9, .045), (1.0, .02)),
        side_bulge=.008, flare=.013, flare_w=.11,
        nose_from=2.0, nose_dz=lambda x, y: .04 * (1 - min(1, (x / .95) ** 2)) - .02 * smooth((y - .45) / .25),
        tail_from=-2.1, tail_dz=lambda x, y: .025 * min(1, (x / .95) ** 2),
        smooth_angle=36, cap_part='paint', zones=zn, logo_rear=(.445, .612), logo_side=(-.81, .03, .33, .79),
    )
    for key, points in (ends or {}).items():
        s[key] = reshaped(s[key], points)
    s.update(own)
    s['YRT'] = greenhouse(house, s['YB'], zn.deck, zn.cowl)
    s['WGK'] = greenhouse(corner, s['WG0'], zn.deck, zn.cowl)
    skirt(s, 0.012)
    s['part_of'] = window_parts(zn, 'trim', (-2.1, 1.98))
    return s


def windows(body, dec, zn, net, inset=.028, top_inset=.022):
    """Side windows. The driver's window has no glass: a dark opening with the window net across it."""
    for plane in ('+x', '-x'):
        side_glass(body, dec, zn.b_front - .025, zn.cowl, inset, top_inset, part='trim' if plane == '+x' else 'glass', plane=plane)
        side_glass(body, dec, zn.q_rear + .025, zn.b_rear - .025, inset, top_inset, plane=plane)
    window_net(body, dec, *net)


def window_net(body, dec, z0, z1, cords=6, rows=5, width=.012):
    """Light gray cords across the open driver's window: a net with a cord along every edge, none hanging past it."""
    def span(z):
        info = body.edge(z)
        return info['B'].y + .046, info['R0'].y - .046
    for k in range(cords):
        z = lerp(z0, z1, k / (cords - 1))
        lo, hi = span(z)
        if hi - lo > .05:
            dec.lay('metal', '+x', strip([(z, lo), (z, hi)], width), .0095, step=0)
    for k in range(rows):
        f = k / (rows - 1)
        pts = []
        for z in body.stops(z0, z1):
            lo, hi = span(z)
            if hi - lo > .05:
                pts.append((z, lerp(lo, hi, f)))
        if len(pts) > 1:
            dec.lay('metal', '+x', strip(pts, width), .0095, step=0)


def grow(poly, d):
    """The outline pushed out by d, corners mitered."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    sgn = 1 if area > 0 else -1

    def nrm(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        return (sgn * dy / L, -sgn * dx / L)
    out = []
    for i in range(n):
        p0, p1, p2 = poly[i - 1], poly[i], poly[(i + 1) % n]
        n1, n2 = nrm(p0, p1), nrm(p1, p2)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        L = math.hypot(bx, by) or 1
        bx, by = bx / L, by / L
        cos = max(.35, bx * n1[0] + by * n1[1]) if n1 != (0, 0) else 1
        out.append((p1[0] + bx * d / cos, p1[1] + by * d / cos))
    return out


def lamp(dec, plane, outline, part='taillight', border=.016, pair=True, gap=.0065):
    """A light with a thin black border round it."""
    for side in (outline, [(-x, y) for x, y in outline][::-1]) if pair else (outline,):
        framed(dec, part, plane, side, border, gap)


def ridge(body, mesh, z0, z1, h, sides=(1, -1), n=12, part='trim', inset=.004):
    """Thin plates standing on the roof edge between z0 and z1 (roof rails, deck fins)."""
    for sign in sides:
        low, high = [], []
        for i in range(n + 1):
            z = lerp(z0, z1, i / n)
            sec, info = body.section(z)
            p = info['R1']
            x = sign * (p.x - inset)
            low.append(Vector((x, p.y - .004, z)))
            # Both ends run down into the roof.
            high.append(Vector((x, p.y + lerp(-.004, h, smooth(min(i, n - i) / 2)), z)))
        sheet(mesh, part, [low, high])
        sheet(mesh, part, [high, low])


def cockpit(body, mesh, dec, zn):
    """The center windshield bar of the roll cage and the driver's side mirror."""
    dec.lay('trim', 'top', strip([(0, zn.cowl + .01), (0, zn.header - .02)], .032), .0075, step=0)
    z = zn.cowl - .1
    sec, info = body.section(z)
    B = info['B']
    x0, y0 = B.x - .01, B.y + .06
    # Stalk out from the door top, then a small housing facing back.
    box_between(mesh, 'trim', [Vector(c) for c in (
        (x0, y0, z - .01), (x0 + .06, y0, z - .01), (x0 + .06, y0, z + .02), (x0, y0, z + .02),
        (x0, y0 + .018, z - .01), (x0 + .06, y0 + .018, z - .01), (x0 + .06, y0 + .018, z + .02), (x0, y0 + .018, z + .02))])
    box_between(mesh, 'trim', [Vector(c) for c in (
        (x0 + .04, y0 - .018, z - .028), (x0 + .12, y0 - .018, z - .028), (x0 + .12, y0 - .018, z + .028), (x0 + .04, y0 - .018, z + .028),
        (x0 + .04, y0 + .05, z - .028), (x0 + .12, y0 + .05, z - .028), (x0 + .12, y0 + .05, z + .028), (x0 + .04, y0 + .05, z + .028))])


def fuel_filler(dec, z, y):
    """The fuel filler on the driver's side rear quarter."""
    dec.lay('trim', '+x', ellipse(z, y, .05, .05, 20), .005, step=0)
    dec.lay('metal', '+x', ellipse(z, y, .032, .032, 16), .0075, step=0)


def dress_middle(body, mesh, dec, s):
    """What every Premier car has between its ends."""
    zn = s['zones']
    # Glass: windshield, back glass, side and quarter windows, each inside a dark frame.
    top_glass(body, dec, zn.header - .02, zn.cowl + .01, inset=.035)
    top_glass(body, dec, zn.deck + .03, zn.bg_top - .02, inset=.035)
    windows(body, dec, zn, (-.12, .5))
    cockpit(body, mesh, dec, zn)
    # A thin accent line along the top of the black skirt between the wheels, as on the VERSION 184 car.
    dec.both('accent', strip([(-.8, .305), (.8, .305)], .016), .005, step=.2)
    # Exhaust exits ahead of the rear wheels on both sides, roof rails, hood pins, fuel filler.
    dec.both('trim', rounded([(-.8, .2), (-.6, .2), (-.6, .248), (-.8, .248)], .02), .005, step=0)
    ridge(body, mesh, zn.bg_top + .06, zn.header - .04, .014)
    hood_pins(dec, [(.6, 2.02), (-.6, 2.02), (.66, -2.1), (-.66, -2.1)])
    fuel_filler(dec, -1.9, .725)


def dress_premier(body, mesh, dec, s):
    """Stratton Venom."""
    dress_middle(body, mesh, dec, s)
    # Nose: a wide black grille with level slats, a slot above it, black headlight pods each with a
    # light line along the top, corner ducts and a splitter.
    dec.lay('trim', 'front', rounded([(-.8, .168), (.8, .168), (.69, .405), (-.69, .405)], .05), .004, step=.08)
    for y in (.215, .26, .305, .35):
        half = .74 - (y - .168) * .44
        dec.lay('metal', 'front', strip([(-half, y), (half, y)], .011), .007, step=0)
    dec.lay('trim', 'front', rounded([(-.34, .5), (.34, .5), (.31, .532), (-.31, .532)], .012, 2), .004, step=0)
    head = rounded([(.38, .5), (.84, .515), (.93, .58), (.92, .615), (.47, .598)], .02)
    dec.pair('trim', 'front', head, .005, step=.06)
    dec.pair('headlight', 'front', within(strip([(.476, .581), (.865, .596), (.896, .576)], .015), head), .0085, step=0)
    dec.pair('trim', 'front', rounded([(.8, .19), (.94, .21), (.93, .39), (.8, .41)], .025), .004, step=0)
    splitter(body, mesh, .146, .99, .07, 1.92, thick=.026)
    # Hood vents near the nose.
    for side in (1, -1):
        for k in range(3):
            z = 1.72 + .07 * k
            dec.lay('trim', 'top', strip([(side * .5, z), (side * .72, z - .03)], .026), .004, step=0)
    # Tail, after the VERSION 184 car: a black band holding the taillights and the light line between them,
    # the sponsor, a wide black panel below, then the diffuser sticking out under it, and a tall spoiler.
    dec.lay('trim', 'rear', rounded([(-.94, .62), (.94, .62), (.94, .755), (-.94, .755)], .03), .004, step=.1)
    dec.pair('taillight', 'rear', rounded([(.5, .642), (.912, .642), (.912, .728), (.54, .728)], .02), .0065, step=0)
    dec.lay('taillight', 'rear', strip([(-.5, .684), (.5, .684)], .012), .0065, step=0)
    dec.lay('trim', 'rear', rounded([(-.7, .215), (.7, .215), (.82, .425), (-.82, .425)], .04), .004, step=.1)
    diffuser(mesh, .84, -1.95, -2.35, .135, .206, (-.6, -.36, -.12, .12, .36, .6), .15)
    spoiler(body, mesh, -2.2, .95, .19, math.radians(12))


def dress_cheetah(body, mesh, dec, s):
    """Vander Cheetah: a square, upright nose split in two. A black mask runs from light to light with a pair of square
    lights in each end, over a wide mouth with upright bars and an intake at each corner. Two square taillights a side."""
    dress_middle(body, mesh, dec, s)
    mask = rounded([(-.88, .535), (.88, .535), (.9, .635), (.62, .628), (.5, .592), (-.5, .592), (-.62, .628), (-.9, .635)], .018)
    dec.lay('trim', 'front', mask, .0045)
    for x0, x1 in ((.6, .715), (.745, .86)):
        light = rounded([(x0, .553), (x1, .553), (x1 + .004, .612), (x0 + .004, .609)], .012)
        dec.pair('headlight', 'front', within(light, mask), .008)
    dec.lay('metal', 'front', within(strip([(-.46, .563), (.46, .563)], .01), mask), .0075)
    # The mouth: wider at the foot, upright bars.
    dec.lay('trim', 'front', rounded([(-.62, .175), (.62, .175), (.55, .44), (-.55, .44)], .04), .004)
    for k in range(-4, 5):
        x = .122 * k
        dec.lay('metal', 'front', strip([(x * 1.04, .2), (x * .95, .415)], .012), .007)
    dec.pair('trim', 'front', rounded([(.7, .19), (.95, .2), (.93, .43), (.82, .43)], .022), .004)
    dec.pair('metal', 'front', strip([(.735, .235), (.9, .235)], .01), .007)
    splitter(body, mesh, .146, .99, .07, 1.92, thick=.026)
    for side in (1, -1):
        dec.lay('trim', 'top', rounded([(side * .52, 1.7), (side * .7, 1.67), (side * .66, 1.8), (side * .55, 1.82)], .015), .004)
    # Tail: two square lights a side, each in its own black surround with paint between them, a slot at each corner,
    # and a narrow black panel in the middle over the diffuser.
    for x0, x1 in ((.375, .595), (.665, .885)):
        lamp(dec, 'rear', rounded([(x0, .635), (x1, .635), (x1, .755), (x0, .755)], .02), border=.02, gap=.0075)
        dec.pair('trim', 'rear', rounded([(x0 + .05, .668), (x1 - .05, .668), (x1 - .05, .722), (x0 + .05, .722)], .012), .0105)
    dec.pair('trim', 'rear', rounded([(.76, .27), (.93, .25), (.93, .53), (.83, .5)], .02), .004)
    dec.lay('trim', 'rear', rounded([(-.52, .215), (.52, .215), (.6, .4), (-.6, .4)], .035), .004)
    diffuser(mesh, .84, -1.95, -2.35, .135, .206, (-.62, -.21, .21, .62), .13)
    spoiler(body, mesh, -2.2, .95, .19, math.radians(12))


def dress_phenom(body, mesh, dec, s):
    """Calder Phenom: a low, round nose with one tall six-sided mouth, slim lights swept back up the corners and a light
    blade down each side of the mouth. At the back one thin light runs from side to side and turns down at the ends."""
    dress_middle(body, mesh, dec, s)
    mouth = rounded([(-.3, .168), (.3, .168), (.56, .33), (.4, .5), (-.4, .5), (-.56, .33)], .035)
    dec.lay('trim', 'front', mouth, .004)
    # A mesh of crossing lines, kept inside the mouth.
    for y, half in ((.225, .345), (.28, .43), (.335, .5), (.39, .455), (.445, .4)):
        dec.lay('metal', 'front', within(strip([(-half, y), (0, y - .022), (half, y)], .009), mouth), .007)
    head = rounded([(.42, .515), (.7, .53), (.86, .585), (.875, .625), (.68, .585), (.44, .55)], .014)
    dec.pair('trim', 'front', head, .005)
    dec.pair('headlight', 'front', within(strip([(.46, .533), (.69, .555), (.845, .603)], .016), head), .0085)
    blade = rounded([(.66, .2), (.8, .23), (.88, .46), (.79, .46)], .018)
    dec.pair('trim', 'front', blade, .004)
    dec.pair('headlight', 'front', within(strip([(.782, .262), (.846, .435)], .016), blade), .0075)
    splitter(body, mesh, .146, .99, .07, 1.92, thick=.026)
    for side in (1, -1):
        for k in range(2):
            x = side * (.54 + .1 * k)
            dec.lay('trim', 'top', strip([(x, 1.68), (x + side * .03, 1.82)], .03), .004)
    # Tail.
    case = rounded([(-.9, .775), (-.9, .47), (-.77, .5), (-.82, .695), (.82, .695), (.77, .5), (.9, .47), (.9, .775)], .018)
    dec.lay('trim', 'rear', case, .0045)
    dec.lay('taillight', 'rear', within(rounded([(-.88, .756), (-.88, .503), (-.803, .521), (-.846, .726), (.846, .726), (.803, .521), (.88, .503), (.88, .756)], .012), case), .0075)
    dec.lay('trim', 'rear', rounded([(-.88, .215), (.88, .215), (.9, .33), (.62, .42), (-.62, .42), (-.9, .33)], .03), .004)
    dec.lay('metal', 'rear', strip([(-.86, .345), (-.61, .405), (.61, .405), (.86, .345)], .01), .007)
    diffuser(mesh, .84, -1.95, -2.35, .135, .206, (-.7, -.5, -.3, 0, .3, .5, .7), .15)
    spoiler(body, mesh, -2.2, .93, .19, math.radians(12))


# The Cheetah stands square and tall at both ends; the Phenom comes to a round point and its tail kicks up.
def cheetah():
    return premier(name='Preview Vander Cheetah', ends=dict(
        YB=((-2.275, .812), (-2.2, .868), (-2.05, .882), (2.05, .782), (2.18, .742), (2.27, .676)),
        YC=((-2.275, .812), (-2.22, .86), (-2.15, .882), (-1.9, .888), (1.9, .768), (2.1, .742), (2.2, .714), (2.27, .664)),
        YBELT=((-2.275, .765), (-2.15, .802), (-1.9, .806), (2.05, .742), (2.18, .7), (2.27, .645)),
        WG0=((-2.275, .74), (-2.15, .81), (1.9, .77), (2.27, .68)),
        W=((-2.275, .955), (-2.23, .998), (-2.15, 1.022), (-2.0, 1.028), (1.85, 1.028), (2.0, 1.018), (2.12, .985), (2.22, .925), (2.27, .845))),
        nose_dz=lambda x, y: .022 * (1 - min(1, (x / .95) ** 2)) + .022 * smooth((y - .47) / .06) - .03 * smooth((y - .6) / .12),
        tail_dz=lambda x, y: .02 * min(1, (x / .95) ** 2) + .016 * (1 - smooth((y - .53) / .06)))


def phenom():
    return premier(name='Preview Calder Phenom', ends=dict(
        YB=((-2.275, .822), (-2.2, .872), (-2.05, .868), (2.05, .738), (2.18, .682), (2.27, .598)),
        YC=((-2.275, .824), (-2.22, .872), (-2.15, .886), (-1.9, .882), (1.9, .742), (2.1, .698), (2.2, .655), (2.27, .59)),
        YBELT=((-2.275, .772), (-2.15, .808), (-1.9, .806), (2.05, .7), (2.18, .645), (2.27, .57)),
        W=((-2.275, .915), (-2.23, .968), (-2.15, 1.006), (-2.0, 1.026), (1.85, 1.026), (2.0, .998), (2.12, .935), (2.22, .835), (2.27, .72))),
        nose_dz=lambda x, y: .068 * (1 - min(1, (x / .9) ** 2)) - .04 * smooth((y - .4) / .25),
        tail_dz=lambda x, y: .045 * min(1, (x / .95) ** 2) - .012 * smooth((y - .66) / .1))


# ---------------------------------------------------------------- Challenger: O'Reilly Auto Parts Series car
def challenger(ends=None, **own):
    zn = Zones(cowl=.93, header=.37, b_front=-.2, b_rear=-.31, q_rear=-.7, bg_top=-.56, deck=-1.45)
    YB = C((-2.275, .9), (-2.2, .94), (-2.0, .952), (-1.6, .958), (-1.3, .935), (.85, .935), (.92, .918), (1.05, .9),
           (1.5, .885), (1.85, .862), (2.08, .83), (2.2, .79), (2.27, .74))
    house = C((-1.45, .962), (-1.2, 1.045), (-.9, 1.15), (-.7, 1.21), (-.56, 1.24), (-.35, 1.265), (.2, 1.268), (.37, 1.25),
              (.55, 1.14), (.75, 1.02), (.93, .918))
    WG0 = C((-2.275, .8), (-2.15, .86), (-1.6, .88), (-1.35, .93), (.85, .93), (1.0, .9), (1.4, .82), (1.95, .8), (2.27, .7))
    corner = C((-1.45, .85), (-1.1, .8), (-.8, .78), (-.56, .775), (.37, .775), (.65, .82), (.93, .87))
    s = dict(
        name='Preview Challenger', nose=2.27, tail=-2.275, axles=(-1.3, 1.3), wheel_y=.4, arch_r=.452, arch_steps=14,
        wheels=[[-.87, .4, -1.3], [.87, .4, -1.3], [-.87, .4, 1.3], [.87, .4, 1.3]],
        rings=[-2.275, -2.27, -2.262, -2.25, -2.232, -2.21, -2.18, -2.13, -2.06, -1.98, -1.9, -1.45, -1.3,
               -.96, -.84, -.7, -.56, -.43, -.31, -.2, -.05, .1, .25, .37, .5, .64, .78, .93, 1.86, 1.95,
               2.03, 2.1, 2.15, 2.19, 2.22, 2.24, 2.255, 2.265, 2.27],
        XI=.6,
        YR=C((-2.275, .225), (-2.2, .2), (-2.0, .18), (-1.8, .17), (1.8, .17), (2.05, .16), (2.2, .152), (2.27, .15)),
        WR=C((-2.275, .95), (-2.2, 1.0), (-2.05, 1.022), (-1.9, 1.03), (1.9, 1.03), (2.05, 1.005), (2.15, .96), (2.27, .82)),
        rocker_round=.018, rocker_bulge=.005,
        YSK=C((-2.275, .27), (-1.9, .275), (1.9, .275), (2.27, .26)),
        WSK=C((-2.275, .95), (-2.2, 1.0), (-2.05, 1.026), (-1.9, 1.038), (1.9, 1.038), (2.05, 1.012), (2.15, .965), (2.27, .825)),
        W=C((-2.275, .955), (-2.23, .995), (-2.15, 1.02), (-2.0, 1.028), (-1.3, 1.038), (-.8, 1.028), (.8, 1.028),
            (1.3, 1.038), (1.85, 1.028), (2.02, 1.012), (2.14, .975), (2.22, .905), (2.27, .82)),
        step_in=0, low_bulge=.003, crease_out=.008, tumble=.02,
        YCR=C((-2.275, .68), (2.27, .66)),
        YBELT=C((-2.275, .84), (-2.15, .865), (-1.9, .87), (1.6, .868), (1.9, .85), (2.1, .8), (2.2, .76), (2.27, .71)),
        RSH=C((-2.275, .04), (-2.1, .05), (2.0, .052), (2.27, .03)),
        YB=YB, WG0=WG0,
        YC=C((-2.275, .9), (-2.22, .94), (-2.15, .956), (-1.8, .963), (-1.45, .97), (-1.2, 1.07), (-.95, 1.17), (-.75, 1.245),
             (-.56, 1.29), (-.35, 1.316), (0, 1.322), (.25, 1.316), (.37, 1.295), (.55, 1.175), (.75, 1.05), (.93, .925),
             (1.05, .912), (1.5, .898), (1.9, .875), (2.1, .846), (2.2, .81), (2.27, .755)),
        RR=C((-1.5, .02), (-1.0, .04), (.85, .04), (.95, .02)),
        side_bulge=.006, flare=.012, flare_w=.1,
        nose_from=2.0, nose_dz=lambda x, y: .03 * (1 - min(1, (x / .95) ** 2)) - .012 * smooth((y - .5) / .25),
        tail_from=-2.1, tail_dz=lambda x, y: .02 * min(1, (x / .95) ** 2),
        smooth_angle=36, cap_part='paint', zones=zn, door=(0, .55, .8, .48), roof=(.46, -.53, .33, .43),
    )
    for key, points in (ends or {}).items():
        s[key] = reshaped(s[key], points)
    s.update(own)
    s['YRT'] = greenhouse(house, s['YB'], zn.deck, zn.cowl)
    s['WGK'] = greenhouse(corner, s['WG0'], zn.deck, zn.cowl)
    skirt(s, 0.01)
    s['part_of'] = window_parts(zn, 'accent', (-2.06, 1.96))
    return s


def skirt(s, out, under=.008):
    """The side skirt stands out by out between the bumpers and runs flush into them, with no ledge round the corners."""
    s['WSK'] = lambda z: s['W'](z) + out * smooth((2.1 - abs(z)) / .3)
    s['WR'] = lambda z: s['WSK'](z) - under


def hood_pins(dec, spots):
    for x, z in spots:
        dec.lay('metal', 'top', ellipse(x, z, .022, .022, 12), .005, step=0)
        dec.lay('trim', 'top', ellipse(x, z, .034, .034, 12), .0035, step=0)


def dress_challenger_middle(body, mesh, dec, s):
    """What every Challenger car has between its ends."""
    zn = s['zones']
    top_glass(body, dec, zn.header - .02, zn.cowl + .01, inset=.035)
    top_glass(body, dec, zn.deck + .03, zn.bg_top - .02, inset=.035)
    windows(body, dec, zn, (-.15, .45))
    cockpit(body, mesh, dec, zn)
    # Exhaust out the right side, roof rails, fuel filler.
    dec.lay('trim', '-x', rounded([(-.8, .2), (-.6, .2), (-.6, .245), (-.8, .245)], .02), .005, step=0)
    ridge(body, mesh, zn.bg_top + .06, zn.header - .04, .014)
    fuel_filler(dec, -1.85, .78)


def dress_challenger(body, mesh, dec, s):
    """Calder Pursuit."""
    dress_challenger_middle(body, mesh, dec, s)
    # Nose: big black grille in the middle with bars, black lower band, swept headlights, brake ducts.
    dec.lay('trim', 'front', rounded([(-.52, .33), (.52, .33), (.4, .6), (-.4, .6)], .045), .004, step=.1)
    for y in (.4, .465, .53):
        half = lerp(.5, .41, (y - .33) / .27)
        dec.lay('glass', 'front', strip([(-half, y), (half, y)], .011), .0065, step=0)
    dec.lay('trim', 'front', rounded([(-.86, .17), (.86, .17), (.84, .29), (-.84, .29)], .03), .004, step=.1)
    head = rounded([(.46, .56), (.8, .575), (.94, .66), (.93, .705), (.52, .635)], .025)
    lamp(dec, 'front', head, part='glass', border=.012, gap=.006)
    dec.pair('headlight', 'front', within(ellipse(.62, .601, .04, .025, 18), head), .0085, step=0)
    dec.pair('headlight', 'front', within(ellipse(.76, .623, .036, .024, 18), head), .0085, step=0)
    dec.pair('headlight', 'front', within(strip([(.545, .6275), (.9, .682)], .009), head), .0085, step=0)
    dec.pair('trim', 'front', ellipse(.74, .38, .06, .055, 20), .004, step=0)
    splitter(body, mesh, .157, .99, .055, 1.92, thick=.026)
    hood_pins(dec, [(.62, 1.98), (-.62, 1.98), (.68, -2.12), (-.68, -2.12)])
    # Tail: wide flat face, twin taillights each side under the deck lip, black lower valance, tall spoiler.
    # One black band across the tail holds both pairs of taillights and the badge panel between them.
    dec.lay('trim', 'rear', rounded([(-.932, .772), (.932, .772), (.932, .88), (-.932, .88)], .02), gap=.0045, step=.05)
    dec.pair('taillight', 'rear', rounded([(.31, .79), (.585, .79), (.585, .865), (.31, .865)], .015), gap=.0075, step=0)
    dec.pair('taillight', 'rear', rounded([(.625, .79), (.91, .79), (.91, .865), (.625, .865)], .015), gap=.0075, step=0)
    dec.lay('metal', 'rear', rounded([(-.2, .805), (.2, .805), (.2, .85), (-.2, .85)], .012), gap=.0075, step=0)
    # Below it: a body line, a black recess in the middle with a bright edge, reflectors at the corners,
    # then the lower valance with tow hooks.
    dec.lay('trim', 'rear', strip([(-.93, .7), (.93, .7)], .014), .0055, step=0)
    dec.lay('metal', 'rear', rounded([(-.47, .44), (.47, .44), (.5, .64), (-.5, .64)], .03), .0045, step=.05)
    dec.lay('trim', 'rear', rounded([(-.455, .452), (.455, .452), (.485, .628), (-.485, .628)], .025), .0065, step=.05)
    dec.pair('taillight', 'rear', rounded([(.72, .47), (.88, .47), (.88, .5), (.72, .5)], .01), .0065, step=0)
    dec.lay('trim', 'rear', rounded([(-.915, .229), (.915, .229), (.925, .39), (-.925, .39)], .03), .004, step=.1)
    dec.pair('metal', 'rear', rounded([(.55, .27), (.63, .27), (.63, .33), (.55, .33)], .012), .0065, step=0)
    spoiler(body, mesh, -2.2, .92, .17, math.radians(22))


def dress_liberty(body, mesh, dec, s):
    """Stratton Liberty: a tall, flat nose. One wide grille runs between two square headlights with a bright bar across
    it, over a lower intake with round lights either side. Three upright taillights a side."""
    dress_challenger_middle(body, mesh, dec, s)
    grille = rounded([(-.53, .5), (.53, .5), (.56, .69), (-.56, .69)], .03)
    dec.lay('trim', 'front', grille, .004)
    dec.lay('metal', 'front', within(strip([(-.5, .595), (.5, .595)], .018), grille), .0072)
    for y, half in ((.547, .49), (.643, .505)):
        dec.lay('glass', 'front', within(strip([(-half, y), (half, y)], .011), grille), .0065)
    head = rounded([(.63, .535), (.9, .55), (.915, .69), (.64, .69)], .025)
    lamp(dec, 'front', head, part='glass', border=.013, gap=.006)
    dec.pair('headlight', 'front', within(ellipse(.71, .612, .044, .042, 20), head), .0085)
    dec.pair('headlight', 'front', within(ellipse(.832, .618, .044, .042, 20), head), .0085)
    dec.lay('trim', 'front', rounded([(-.56, .175), (.56, .175), (.5, .4), (-.5, .4)], .04), .004)
    for y, half in ((.24, .51), (.3, .49)):
        dec.lay('glass', 'front', strip([(-half, y), (half, y)], .011), .0065)
    dec.pair('trim', 'front', rounded([(.68, .19), (.95, .2), (.95, .42), (.71, .42)], .035), .004)
    dec.pair('headlight', 'front', ellipse(.8, .31, .046, .046, 20), .0075)
    splitter(body, mesh, .157, .99, .055, 1.92, thick=.026)
    hood_pins(dec, [(.62, 1.98), (-.62, 1.98), (.68, -2.12), (-.68, -2.12)])
    # Tail: three upright lights a side in one black surround, a raised black panel for the plate, a full black valance.
    case = rounded([(.4, .665), (.93, .665), (.93, .875), (.4, .875)], .025)
    dec.pair('trim', 'rear', case, .0045)
    for k in range(3):
        x = .43 + .165 * k
        dec.pair('taillight', 'rear', within(rounded([(x, .69), (x + .125, .69), (x + .125, .85), (x, .85)], .016), case), .0075)
    dec.lay('metal', 'rear', strip([(-.36, .77), (.36, .77)], .016), .005)
    dec.lay('trim', 'rear', strip([(-.93, .6), (.93, .6)], .014), .0055)
    dec.lay('trim', 'rear', rounded([(-.3, .43), (.3, .43), (.3, .565), (-.3, .565)], .025), .0045)
    dec.lay('trim', 'rear', rounded([(-.915, .229), (.915, .229), (.925, .33), (.7, .37), (-.7, .37), (-.925, .33)], .03), .004)
    for x in (.3, .6):
        dec.pair('metal', 'rear', rounded([(x, .25), (x + .02, .25), (x + .02, .345), (x, .345)], .006), .0065)
    spoiler(body, mesh, -2.2, .92, .17, math.radians(22))


def liberty():
    return challenger(name='Preview Stratton Liberty', ends=dict(
        YB=((-2.275, .915), (-2.2, .945), (-2.0, .953), (2.08, .846), (2.2, .816), (2.27, .775)),
        YC=((-2.275, .915), (-2.22, .945), (-2.15, .958), (-1.9, .963), (1.9, .882), (2.1, .86), (2.2, .835), (2.27, .79)),
        YBELT=((-2.275, .872), (-2.15, .882), (-1.9, .872), (1.9, .855), (2.1, .822), (2.2, .79), (2.27, .75)),
        W=((-2.275, .97), (-2.23, 1.002), (-2.15, 1.022), (-2.0, 1.028), (1.85, 1.028), (2.02, 1.018), (2.14, .99), (2.22, .94), (2.27, .87))),
        nose_dz=lambda x, y: .02 * (1 - min(1, (x / .95) ** 2)) + .02 * smooth((y - .43) / .05) - .025 * smooth((y - .68) / .08),
        tail_dz=lambda x, y: .015 * min(1, (x / .95) ** 2) + .018 * (1 - smooth((y - .6) / .05)))


# ---------------------------------------------------------------- Grassroots: ARCA car
def grassroots():
    zn = Zones(cowl=.9, header=.5, b_front=-.1, b_rear=-.19, q_rear=-.56, bg_top=-.46, deck=-1.1)
    YB = C((-2.275, .93), (-2.2, .965), (-2.0, .975), (-1.3, .978), (-1.1, .962), (.82, .962), (.88, .948), (1.0, .932),
           (1.5, .92), (1.9, .905), (2.1, .885), (2.2, .855), (2.27, .81))
    house = C((-1.1, .97), (-.9, 1.07), (-.7, 1.17), (-.55, 1.24), (-.46, 1.27), (-.3, 1.287), (.35, 1.29), (.5, 1.275),
              (.62, 1.18), (.76, 1.07), (.9, .948))
    WG0 = C((-2.275, .86), (-2.15, .9), (-1.3, .91), (-1.0, .95), (.82, .95), (.95, .93), (1.3, .86), (1.95, .84), (2.27, .76))
    corner = C((-1.1, .9), (-.8, .83), (-.55, .805), (-.46, .8), (.5, .8), (.7, .85), (.9, .905))
    s = dict(
        name='Preview Grassroots', nose=2.27, tail=-2.275, axles=(-1.28, 1.28), wheel_y=.4, arch_r=.455, arch_steps=14,
        wheels=[[-.89, .4, -1.28], [.89, .4, -1.28], [-.89, .4, 1.28], [.89, .4, 1.28]],
        rings=[-2.275, -2.27, -2.262, -2.25, -2.232, -2.21, -2.18, -2.13, -2.06, -1.98, -1.9, -1.1, -.95,
               -.82, -.66, -.56, -.46, -.32, -.19, -.1, .05, .2, .35, .5, .62, .76, .9, 1.86, 1.95,
               2.03, 2.1, 2.15, 2.19, 2.22, 2.24, 2.255, 2.265, 2.27],
        XI=.62,
        YR=C((-2.275, .225), (-2.2, .205), (-2.0, .185), (-1.8, .175), (1.8, .175), (2.05, .168), (2.2, .162), (2.27, .16)),
        WR=C((-2.275, .97), (-2.2, 1.02), (-2.05, 1.04), (-1.9, 1.045), (1.9, 1.045), (2.05, 1.03), (2.15, 1.0), (2.27, .9)),
        rocker_round=.016, rocker_bulge=.006,
        YSK=C((-2.275, .28), (-1.9, .3), (1.9, .3), (2.27, .28)),
        WSK=C((-2.275, .97), (-2.2, 1.022), (-2.05, 1.044), (-1.9, 1.05), (1.9, 1.05), (2.05, 1.035), (2.15, 1.004), (2.27, .905)),
        W=C((-2.275, .975), (-2.23, 1.01), (-2.15, 1.03), (-2.0, 1.036), (-1.28, 1.044), (-.8, 1.036), (.8, 1.036),
            (1.28, 1.044), (1.85, 1.036), (2.04, 1.028), (2.16, 1.0), (2.23, .95), (2.27, .9)),
        step_in=0, low_bulge=.002, crease_out=.006, tumble=.012,
        YCR=C((-2.275, .64), (2.27, .62)),
        YBELT=C((-2.275, .9), (-2.15, .918), (-1.9, .922), (1.6, .92), (1.95, .9), (2.12, .87), (2.22, .835), (2.27, .79)),
        RSH=C((-2.275, .03), (-2.1, .036), (2.0, .036), (2.27, .025)),
        YB=YB, YRT=greenhouse(house, YB, zn.deck, zn.cowl), WG0=WG0, WGK=greenhouse(corner, WG0, zn.deck, zn.cowl),
        YC=C((-2.275, .93), (-2.22, .965), (-2.15, .98), (-1.6, .99), (-1.1, .995), (-.9, 1.1), (-.7, 1.21), (-.55, 1.29),
             (-.46, 1.318), (-.3, 1.335), (0, 1.34), (.35, 1.336), (.5, 1.318), (.62, 1.22), (.76, 1.1), (.9, .962),
             (1.0, .955), (1.5, .945), (1.9, .93), (2.1, .91), (2.2, .878), (2.27, .82)),
        RR=C((-1.15, .015), (-.8, .032), (.8, .032), (.88, .015)),
        side_bulge=.004, flare=.012, flare_w=.1,
        nose_from=2.02, nose_dz=lambda x, y: .02 * (1 - min(1, (x / .98) ** 2)),
        tail_from=-2.1, tail_dz=lambda x, y: .015 * min(1, (x / .98) ** 2),
        smooth_angle=34, cap_part='paint', zones=zn, door=(0, .595, .73, .54), roof=(.45, -.43, .41, .49),
    )
    skirt(s, 0.012)
    s['part_of'] = window_parts(zn, 'paint')
    return s


def dress_grassroots(body, mesh, dec, s):
    zn = s['zones']
    top_glass(body, dec, zn.header - .02, zn.cowl + .01, inset=.03)
    top_glass(body, dec, zn.deck + .03, zn.bg_top - .02, inset=.03)
    windows(body, dec, zn, (-.05, .5), inset=.022, top_inset=.018)
    cockpit(body, mesh, dec, zn)
    ridge(body, mesh, zn.bg_top + .05, zn.header - .04, .014)
    # Nose: broad valance lip, big black mesh grille, thin upper grille, headlight decals sweeping up.
    grille = rounded([(-.72, .235), (.72, .235), (.7, .49), (-.7, .49)], .05)
    dec.lay('trim', 'front', grille, .004, step=.1)
    for k in range(4):
        y = .28 + .055 * k
        dec.lay('glass', 'front', strip([(-.68, y), (.68, y)], .01), .007, step=0)
    for k in range(7):
        x = -.6 + .2 * k
        dec.lay('glass', 'front', strip([(x, .25), (x, .475)], .01), .0075, step=0)
    dec.lay('trim', 'front', rounded([(-.44, .64), (.44, .64), (.42, .672), (-.42, .672)], .012, 2), .004, step=0)
    head = rounded([(.46, .56), (.84, .6), (.96, .72), (.95, .765), (.52, .66)], .025)
    lamp(dec, 'front', head, part='glass', border=.012, gap=.006)
    dec.pair('headlight', 'front', within(ellipse(.64, .63, .045, .035, 18), head), .0085, step=0)
    dec.pair('headlight', 'front', within(ellipse(.81, .67, .04, .032, 18), head), .0085, step=0)
    dec.pair('trim', 'front', ellipse(.84, .3, .055, .05, 20), .004, step=0)
    splitter(body, mesh, .167, 1.0, .045, 1.95, thick=.026)
    hood_pins(dec, [(.64, 1.98), (-.64, 1.98), (.7, -2.12), (-.7, -2.12)])
    # Tail: tall panel, wedge taillights that wrap round the corners, black lower valance, tall spoiler.
    lamp(dec, 'rear', rounded([(.505, .826), (.505, .862), (.962, .885), (.962, .745)], .012), border=.014)
    for plane in ('+x', '-x'):
        lamp(dec, plane, rounded([(-2.256, .885), (-2.256, .745), (-2.15, .862)], .015), border=.015, pair=False)
    # Between the taillights: a black panel under the deck lip with a bright strip along its top.
    dec.lay('trim', 'rear', rounded([(-.44, .7), (.44, .7), (.47, .858), (-.47, .858)], .03), .0045, step=.05)
    dec.lay('metal', 'rear', strip([(-.43, .842), (.43, .842)], .012), .0075, step=0)
    dec.lay('taillight', 'rear', strip([(-.38, .77), (.38, .77)], .014), .0075, step=0)
    # Lower down: a body line, a black bumper insert with reflectors and tow hooks, then the valance.
    dec.lay('trim', 'rear', strip([(-.95, .63), (.95, .63)], .014), .0055, step=0)
    dec.lay('trim', 'rear', rounded([(-.62, .43), (.62, .43), (.66, .56), (-.66, .56)], .03), .0045, step=.05)
    dec.pair('taillight', 'rear', rounded([(.68, .475), (.86, .475), (.86, .51), (.69, .51)], .01), .0065, step=0)
    dec.lay('metal', 'rear', strip([(-.5, .495), (.5, .495)], .01), .0065, step=0)
    dec.lay('trim', 'rear', rounded([(-.935, .229), (.935, .229), (.945, .4), (-.945, .4)], .03), .004, step=.1)
    dec.lay('glass', 'rear', strip([(-.9, .31), (.9, .31)], .012), .0065, step=0)
    dec.pair('metal', 'rear', rounded([(.5, .275), (.58, .275), (.58, .345), (.5, .345)], .012), .009, step=0)
    spoiler(body, mesh, -2.2, .94, .2, math.radians(20))
    # Deck fin on the driver's side of the back glass, exhaust out the right side, fuel filler.
    ridge(body, mesh, zn.deck + .05, zn.bg_top + .02, .045, sides=(1,), n=10)
    dec.lay('trim', '-x', rounded([(-.78, .22), (-.6, .22), (-.6, .265), (-.78, .265)], .02), .005, step=0)
    fuel_filler(dec, -1.85, .8)


# Each car: its shape, its dressing and the series whose wheels, rules and place in the game it has. The first car of a
# series carries the series' name: Calder Annex, Calder Pursuit and Stratton Venom.
SERIES = {
    'grassroots': (grassroots, dress_grassroots, 'grassroots'),
    'challenger': (challenger, dress_challenger, 'challenger'),
    'liberty': (liberty, dress_liberty, 'challenger'),
    'premier': (premier, dress_premier, 'premier'),
    'phenom': (phenom, dress_phenom, 'premier'),
    'cheetah': (cheetah, dress_cheetah, 'premier'),
}


def build(name):
    spec, dress, series = SERIES[name]
    s = spec()
    body = Body(s).build()
    mesh = Mesh()
    body.emit(mesh)
    dec = Decals(body, mesh)
    dress(body, mesh, dec, s)
    zn = s['zones']
    model = {'version': 1, 'name': s['name'], 'preview': True, 'wheelRadius': .4, 'wheelPositions': s['wheels']}
    model['parts'] = {k: tidy(v) for k, v in pack(mesh).items()}
    if series == 'premier':
        model['spoiler'] = spoiler_runs(mesh, model['parts']['trim'])
    model['wheel'] = tidy(wheel(series))
    roof = s.get('roof', (.46, -.62, .3, .4))
    # The band across the front of the roof marks a teammate or a rival. It stops at the windshield's black frame.
    front = zn.header - .046
    model['roofDecal'] = weld(roof_mark(body, roof[0], roof[1], front - .1, .0055))
    model['teamBand'] = weld(roof_mark(body, roof[0] + .22, front - .085, front, .0045))
    door = s.get('door', (.42, .556, .72, .5))
    model['doors'] = [weld(d) for d in door_marks(body, *door)]
    model['hoodLogo'] = weld(hood_logo(body, 1.08, 1.93, side=s.get('logo_side'), rear=s.get('logo_rear')))
    lanes = stripes(body, [(zn.cowl + .04, 2.16), (zn.bg_top + .04, zn.header - .03), (-2.17, zn.deck - .02)], .07, .22, .0035)
    if series == 'grassroots':
        # Grassroots stripes are the car's accent part, so they take the stripe color in the engine.
        model['parts']['accent'] = weld({'position': lanes['position'], 'normal': lanes['normal'], 'index': lanes['index']})
        model['stripes'] = None
    else:
        model['stripes'] = weld(lanes)
    return model


def wall_hull(model):
    """Corner points of the convex hull round the body and the four wheels, for wall contact."""
    # Points snapped to a 3 cm grid first: the same contact shape with about half the corners.
    snap = set()
    for part in model['parts'].values():
        P = part['position']
        for i in range(0, len(P), 3):
            snap.add(tuple(round(c / .03) * .03 for c in P[i:i + 3]))
    W = model['wheel']['position']
    for wx, wy, wz in model['wheelPositions']:
        for i in range(0, len(W), 3):
            snap.add(tuple(round(c / .03) * .03 for c in (W[i] + wx, W[i + 1] + wy, W[i + 2] + wz)))
    bm = bmesh.new()
    for p in snap:
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    seen, out = set(), []
    for v in res['geom']:
        if isinstance(v, bmesh.types.BMVert):
            key = tuple(round(c, 4) for c in v.co)
            if key not in seen:
                seen.add(key)
                out += list(key)
    bm.free()
    return out


def write(name, model):
    os.makedirs(OUT, exist_ok=True)
    model['hull'] = wall_hull(model)
    # Every car of a series has the same wheel, so only the series' first car carries it.
    series = SERIES[name][2]
    body = json.dumps(model if name == series else {k: v for k, v in model.items() if k != 'wheel'}, separators=(',', ':'))
    text = ('// Generated by tools/build_preview_cars.py. Preview car: ' + name + '.\n'
            '(globalThis.SC_PREVIEW_CARS = globalThis.SC_PREVIEW_CARS || {}).' + name + ' = ' + body + ';\n')
    with open(os.path.join(OUT, name + '.js'), 'w', encoding='utf8') as f:
        f.write(text)
    tris = sum(tri_count(p) for p in model['parts'].values())
    print(name, {k: tri_count(v) for k, v in model['parts'].items()}, 'hull points', len(model['hull']) // 3)
    print(name, 'body', tris, 'wheel', tri_count(model['wheel']), 'with 4 wheels', tris + 4 * tri_count(model['wheel']),
          'decals', sum(tri_count(model[k]) for k in ('roofDecal', 'teamBand', 'hoodLogo', 'stripes') if model[k]), 'bytes', len(text))


for name in ONLY or list(SERIES):
    write(name, build(name))
