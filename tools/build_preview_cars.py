"""Preview cars: one body for each series, built from cross-sections.

Grassroots looks like an ARCA car, Challenger like an O'Reilly Auto Parts Series car and Premier like a
Next Gen Cup car. Each car keeps the game's 4.6 x 2.15 footprint, 0.4 wheels and seven part colors.

Run: blender --background --factory-startup --python tools/build_preview_cars.py -- [out folder] [series,...]
Units are the game's: x across the car (+x is the driver's side), y up, z toward the nose.
Writes assets/preview/cars/<series>.js, each with the convex hull the race uses for wall contact.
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

    def add(self, part, a, b, c, na=None, nb=None, nc=None):
        a, b, c = Vector(a), Vector(b), Vector(c)
        f = (b - a).cross(c - a)
        if f.length < 1e-9:
            return
        f.normalize()
        self.tris[part].append(((a, b, c), (Vector(na) if na else f, Vector(nb) if nb else f, Vector(nc) if nc else f)))

    def count(self):
        return sum(len(v) for v in self.tris.values())


def shade(points, faces, groups, angle):
    """Corner normals: smooth across faces of the same group that bend less than angle."""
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
                if gr[u] == gr[t] and unit[u].dot(unit[t]) > cos:
                    s += fn[u]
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
            tri_pts, tris = cdt(flat, [], s.get('cap_step', .13))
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

    def emit(self, mesh):
        for (a, b, c), (na, nb, nc), part in zip(self.tris, self.normals, self.parts):
            mesh.add(part, self.verts[a], self.verts[b], self.verts[c], na, nb, nc)

    # ------------------------------------------------------------ projection onto the body
    AXES = {'+x': ((1, 0, 0), lambda u, v: (5, v, u)), '-x': ((-1, 0, 0), lambda u, v: (-5, v, u)),
            'top': ((0, 1, 0), lambda u, v: (u, 5, v)), 'front': ((0, 0, 1), lambda u, v: (u, v, 6)),
            'rear': ((0, 0, -1), lambda u, v: (u, v, -6))}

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


def cdt(outline, holes, step):
    """Triangulates a closed 2D outline (with holes) and adds inner points so it can bend."""
    # Long edges get points along them so the drawing can follow a curved panel.
    seg = step or .045
    loops = []
    for loop in [outline] + list(holes):
        dense = []
        for i in range(len(loop)):
            a, b = Vector(loop[i]), Vector(loop[(i + 1) % len(loop)])
            k = max(1, math.ceil((b - a).length / seg))
            dense += [tuple(a.lerp(b, j / k)) for j in range(k)]
        loops.append(dense)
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
    res = geometry.delaunay_2d_cdt(verts, [], faces, 2, 1e-6)
    out_verts, out_faces = res[0], res[2]
    tris = []
    for f in out_faces:
        for i in range(1, len(f) - 1):
            tris.append((f[0], f[i], f[i + 1]))
    # Keep only triangles inside the outline and outside the holes (output 2 already does; this is a guard).
    keep = []
    for t in tris:
        c = sum((out_verts[i] for i in t), Vector((0, 0))) / 3
        if inside(c, outline) and not any(inside(c, h) for h in holes):
            keep.append(t)
    return [tuple(v) for v in out_verts], keep


def ccw(tri_pts, t):
    a, b, c = (Vector(tri_pts[i]) for i in t)
    return (b - a).cross(c - a) > 0 if hasattr(Vector, 'cross') else True


# ---------------------------------------------------------------- overlays
class Decals:
    """Flat drawings laid onto the body along an axis, lifted off it by a small gap."""

    def __init__(self, body, mesh):
        self.body, self.mesh = body, mesh

    def lay(self, part, plane, outline, gap=.004, holes=(), step=.06, uv=None, into=None):
        pts, tris = cdt(outline, holes, step)
        hits = [self.body.hit(plane, u, v) for u, v in pts]
        d = Vector(Body.AXES[plane][0])
        data = into
        for t in tris:
            if any(hits[i][0] is None for i in t):
                continue
            # A corner that slipped past the panel edge lands far away: leave that triangle out.
            depth = [hits[i][0].dot(d) for i in t]
            if max(depth) - min(depth) > .2:
                continue
            # Face outward: the triangle's normal must point along the axis the drawing was laid from.
            a, b, c = (hits[i][0] + hits[i][1] * gap for i in t)
            na, nb, nc = (hits[i][1] for i in t)
            f = (b - a).cross(c - a)
            order = (0, 1, 2) if f.dot(na + nb + nc) >= 0 else (0, 2, 1)
            corners = [t[k] for k in order]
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
def wheel(kind, around=18):
    """One wheel, colored by its points: the wheel on its outer face, a plain dark disc on the inner one.
    js/preview/cars.js turns the left-side wheels round so the face always looks out.
    kind 'steel': 15-inch black steel wheel with five lug nuts and a tall tire (Grassroots, Challenger).
    kind 'center': 18-inch wheel with ten spokes and one center-lock nut (Premier)."""
    data = {'position': [], 'normal': [], 'color': [], 'index': []}
    hw = .172
    rubber, wall, bead = (.020, .022, .025), (.032, .034, .038), (.014, .016, .018)
    if kind == 'steel':
        rim = .222
        lip, face, hub, nut = (.11, .115, .12), (.05, .053, .057), (.028, .03, .033), (.74, .75, .76)
    else:
        rim = .268
        lip, face, hub, nut = (.2, .21, .22), (.13, .135, .145), (.02, .022, .025), (.6, .62, .64)
    # Bands from the middle of the tread out and down the outer face: points (axial x, radius), color, segments.
    prof = [
        [(0, .400), (hw - .034, .400), rubber, around],
        [(hw - .034, .400), (hw - .004, .385), (hw, .368), rubber, around],
        [(hw, .368), (hw + .006, (rim + .368) / 2 + .008), (hw - .004, rim + .016), wall, around],
        [(hw - .004, rim + .016), (hw - .014, rim + .004), bead, around],
        [(hw - .014, rim + .004), (hw - .024, rim - .010), lip, around],
    ]
    if kind == 'steel':
        prof += [[(hw - .024, rim - .010), (hw - .052, rim - .036), (hw - .056, .115), face, around],
                 [(hw - .056, .115), (hw - .046, .055), (hw - .040, 0), hub, 10]]
    else:
        prof += [[(hw - .024, rim - .010), (hw - .048, rim - .028), lip, around],
                 [(hw - .048, rim - .028), (hw - .060, .072), None, 30],
                 [(hw - .060, .072), (hw - .040, .055), (hw - .036, 0), hub, 10]]

    def band(p0, p1, n0, n1, color, n):
        base = len(data['position']) // 3
        for (x, r), (nx, nr) in ((p0, n0), (p1, n1)):
            for k in range(n + 1):
                a = 2 * math.pi * k / n
                data['position'] += [x, r * math.cos(a), r * math.sin(a)]
                data['normal'] += [nx, nr * math.cos(a), nr * math.sin(a)]
                data['color'] += list(color)
        for k in range(n):
            a, b, c, d = base + k, base + k + 1, base + n + 1 + k + 1, base + n + 1 + k
            data['index'] += [a, b, c, a, c, d]

    def seg_normal(p, q):
        dx, dr = q[0] - p[0], q[1] - p[1]
        L = math.hypot(dx, dr) or 1
        return (-dr / L, dx / L)

    tire_end = None
    for j, item in enumerate(prof):
        if j == 4:
            # The tire ends here: only this much is copied to the inner side.
            tire_end = (len(data['position']), len(data['index']))
        *pts, color, n = item
        if color is None:
            # Spokes: ten pairs of light wedges with dark gaps set back between them.
            (x0, r0), (x1, r1) = pts
            for k in range(n):
                spoke = k % 3 != 2
                col = face if spoke else (.006, .007, .008)
                xa, xb = (x0, x1) if spoke else (x0 - .016, x1 - .016)
                a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
                b = len(data['position']) // 3
                for x, r, a in ((xa, r0, a0), (xa, r0, a1), (xb, r1, a1), (xb, r1, a0)):
                    data['position'] += [x, r * math.cos(a), r * math.sin(a)]
                    data['normal'] += [1, 0, 0]
                    data['color'] += list(col)
                data['index'] += [b, b + 1, b + 2, b, b + 2, b + 3]
            continue
        normals = []
        for i in range(len(pts)):
            a = seg_normal(pts[i - 1], pts[i]) if i else seg_normal(pts[0], pts[1])
            b = seg_normal(pts[i], pts[i + 1]) if i < len(pts) - 1 else a
            v = (a[0] + b[0], a[1] + b[1])
            L = math.hypot(*v) or 1
            normals.append((v[0] / L, v[1] / L))
        for i in range(len(pts) - 1):
            band(pts[i], pts[i + 1], normals[i], normals[i + 1], color, n)

    def nut_at(cx, cy, cz, r, h, sides, col):
        base = len(data['position']) // 3
        for k in range(sides):
            a = 2 * math.pi * (k + .5) / sides
            for x in (cx - .004, cx + h):
                data['position'] += [x, cy + r * math.cos(a), cz + r * math.sin(a)]
                data['normal'] += [0, math.cos(a), math.sin(a)]
                data['color'] += list(col)
        for k in range(sides):
            j = (k + 1) % sides
            data['index'] += [base + 2 * k, base + 2 * j, base + 2 * j + 1, base + 2 * k, base + 2 * j + 1, base + 2 * k + 1]
        cap = len(data['position']) // 3
        data['position'] += [cx + h + .003, cy, cz]
        data['normal'] += [1, 0, 0]
        data['color'] += list(col)
        for k in range(sides):
            a = 2 * math.pi * (k + .5) / sides
            data['position'] += [cx + h, cy + r * math.cos(a), cz + r * math.sin(a)]
            data['normal'] += [.6, .8 * math.cos(a), .8 * math.sin(a)]
            data['color'] += list(col)
        for k in range(sides):
            data['index'] += [cap, cap + 1 + k, cap + 1 + (k + 1) % sides]
    if kind == 'steel':
        for k in range(5):
            a = 2 * math.pi * k / 5 + .3
            nut_at(hw - .054, .084 * math.cos(a), .084 * math.sin(a), .015, .02, 5, nut)
    else:
        nut_at(hw - .040, 0, 0, .04, .026, 6, nut)
    # The inner side is the same tire with a plain dark disc for the wheel, so all four corners share one wheel.
    pos_end, idx_end = tire_end
    n = len(data['position']) // 3
    data['position'] += [v * (-1 if i % 3 == 0 else 1) for i, v in enumerate(data['position'][:pos_end])]
    data['normal'] += [v * (-1 if i % 3 == 0 else 1) for i, v in enumerate(data['normal'][:pos_end])]
    data['color'] += list(data['color'][:pos_end])
    idx = data['index'][:idx_end]
    for i in range(0, len(idx), 3):
        data['index'] += [idx[i] + n, idx[i + 2] + n, idx[i + 1] + n]
    base = len(data['position']) // 3
    x = -(hw - .014)
    data['position'] += [x, 0, 0]
    data['normal'] += [-1, 0, 0]
    data['color'] += list(face)
    for k in range(around):
        a = 2 * math.pi * k / around
        data['position'] += [x, (rim + .006) * math.cos(a), (rim + .006) * math.sin(a)]
        data['normal'] += [-1, 0, 0]
        data['color'] += list(face)
    for k in range(around):
        data['index'] += [base, base + 1 + (k + 1) % around, base + 1 + k]
    return data


# ---------------------------------------------------------------- export
def pack(mesh):
    """Shares identical corners and rounds numbers so the file stays small."""
    parts = {}
    for part, tris in mesh.tris.items():
        lookup, d = {}, {'position': [], 'normal': [], 'index': []}
        for ps, ns in tris:
            for p, n in zip(ps, ns):
                n = n.normalized()
                k = (round(p.x, 4), round(p.y, 4), round(p.z, 4), round(n.x, 3), round(n.y, 3), round(n.z, 3))
                if k not in lookup:
                    lookup[k] = len(lookup)
                    d['position'] += k[:3]
                    d['normal'] += k[3:]
                d['index'].append(lookup[k])
        if d['index']:
            parts[part] = d
    return parts


def tidy(d):
    out = {}
    for k, v in d.items():
        if k == 'index':
            out[k] = v
        elif k in ('position', 'uv'):
            out[k] = [round(x, 4) for x in v]
        else:
            out[k] = [round(x, 3) for x in v]
    return out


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
        if band == 'house':
            if zn.b_front < zm < zn.cowl or zn.q_rear < zm < zn.b_rear:
                return 'trim'
            return 'paint'
        if band == 'roof':
            if zn.header < zm < zn.cowl or zn.deck < zm < zn.bg_top:
                return 'trim'
            return 'paint'
        return 'paint'
    return part_of


def side_glass(body, dec, z_from, z_to, inset=.028, top_inset=.022, part='glass', gap=.0055, plane='+x'):
    """Glass laid on the greenhouse side between two z values, following the sill and the rail."""
    top, bot = [], []
    n = 14
    for i in range(n + 1):
        z = lerp(z_from, z_to, i / n)
        sec, info = body.section(z)
        yb, yt = info['B'].y + inset, info['R0'].y - top_inset
        if yt - yb < .01:
            continue
        bot.append((z, yb))
        top.append((z, yt))
    if len(bot) < 2:
        return
    outline = bot + top[::-1]
    dec.lay(part, plane, outline, gap, step=.1)
    return outline


def top_glass(body, dec, z_from, z_to, inset=.03, part='glass', gap=.0055, n=12):
    """Glass laid from above between the two rails (windshield or back glass)."""
    right = []
    for i in range(n + 1):
        z = lerp(z_from, z_to, i / n)
        sec, info = body.section(z)
        right.append((info['R1'].x - inset, z))
    outline = [(x, z) for x, z in right] + [(-x, z) for x, z in right[::-1]]
    dec.lay(part, 'top', outline, gap, step=.12)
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
    d = Vector((0, math.cos(lean), -math.sin(lean)))
    t = Vector((0, math.sin(lean), math.cos(lean))) * thick
    for i in range(n + 1):
        x = -half + 2 * half * i / n
        loc, nrm = body.hit('top', x, z)
        y = loc.y - .012 if loc is not None else .85
        p = Vector((x, y, z))
        base.append(p)
        tip.append(p + d * height)
        back_base.append(p - t)
        back_tip.append(p + d * height - t)
    sheet(mesh, part, [base, tip])
    sheet(mesh, part, [back_tip, back_base])
    sheet(mesh, part, [tip, back_tip])
    if plates:
        for i, s in ((0, -1), (n, 1)):
            p = base[i]
            a, b, c = p + Vector((0, 0, .1)), p + d * (height + .01) + Vector((0, 0, -.015)), p + Vector((0, 0, -.05))
            for off in (0, -.008 * s):
                o = Vector((off, 0, 0))
                mesh.add(part, a + o, b + o, c + o)
                mesh.add(part, a + o, c + o, b + o)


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


# ---------------------------------------------------------------- Premier: Next Gen Cup car
def premier():
    zn = Zones(cowl=.99, header=.42, b_front=-.17, b_rear=-.29, q_rear=-.64, bg_top=-.64, deck=-1.58)
    YB = C((-2.275, .79), (-2.2, .858), (-2.05, .875), (-1.75, .89), (-1.45, .902), (-1.1, .905), (.85, .905), (.97, .878),
           (1.1, .852), (1.45, .835), (1.8, .806), (2.05, .76), (2.18, .71), (2.27, .632))
    house = C((-1.58, .9), (-1.3, .985), (-1.0, 1.085), (-.8, 1.155), (-.64, 1.2), (-.42, 1.232), (.15, 1.236), (.42, 1.212),
              (.6, 1.11), (.8, .99), (.99, .878))
    WG0 = C((-2.275, .7), (-2.15, .8), (-1.75, .86), (-1.45, .925), (-1.1, .935), (.85, .935), (1.05, .9), (1.4, .80),
            (1.9, .76), (2.27, .62))
    corner = C((-1.58, .86), (-1.2, .80), (-.9, .772), (-.64, .762), (.42, .762), (.7, .8), (.99, .86))
    s = dict(
        name='Preview Premier', nose=2.27, tail=-2.275, axles=(-1.3, 1.3), wheel_y=.4, arch_r=.452, arch_steps=12,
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
        YB=YB, YRT=greenhouse(house, YB, zn.deck, zn.cowl), WG0=WG0, WGK=greenhouse(corner, WG0, zn.deck, zn.cowl),
        YC=C((-2.275, .79), (-2.22, .852), (-2.15, .876), (-1.9, .886), (-1.58, .9), (-1.3, 1.0), (-1.0, 1.12), (-.8, 1.21),
             (-.64, 1.262), (-.4, 1.294), (0, 1.302), (.3, 1.292), (.42, 1.265), (.6, 1.145), (.8, 1.0), (.99, .862),
             (1.1, .838), (1.5, .8), (1.9, .755), (2.1, .718), (2.2, .682), (2.27, .622)),
        RR=C((-1.6, .02), (-1.0, .045), (.9, .045), (1.0, .02)),
        side_bulge=.008, flare=.013, flare_w=.11,
        nose_from=2.0, nose_dz=lambda x, y: .04 * (1 - min(1, (x / .95) ** 2)) - .02 * smooth((y - .45) / .25),
        tail_from=-2.1, tail_dz=lambda x, y: .025 * min(1, (x / .95) ** 2),
        smooth_angle=36, cap_part='paint', zones=zn, logo_rear=(.445, .612), logo_side=(-.81, .03, .33, .79),
    )
    s['part_of'] = window_parts(zn, 'trim', (-2.1, 1.98))
    return s


def windows(body, dec, zn, net, inset=.028, top_inset=.022):
    """Side windows. The driver's window has no glass: a dark opening with the window net across it."""
    for plane in ('+x', '-x'):
        side_glass(body, dec, zn.b_front - .025, zn.cowl, inset, top_inset, part='trim' if plane == '+x' else 'glass', plane=plane)
        side_glass(body, dec, zn.q_rear + .025, zn.b_rear - .025, inset, top_inset, plane=plane)
    window_net(body, dec, *net)


def window_net(body, dec, z0, z1, cords=5, rows=4, width=.012):
    """Light gray cords across the open driver's window."""
    def span(z):
        sec, info = body.section(z)
        return info['B'].y + .04, info['R0'].y - .035
    for k in range(cords):
        z = lerp(z0, z1, k / (cords - 1))
        lo, hi = span(z)
        if hi - lo > .05:
            dec.lay('metal', '+x', strip([(z, lo), (z, hi)], width), .0095, step=0)
    for k in range(rows):
        f = (k + 1) / (rows + 1)
        pts = []
        for i in range(9):
            z = lerp(z0, z1, i / 8)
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
    put = dec.pair if pair else dec.lay
    put('trim', plane, grow(outline, border), gap=gap - .002, step=0)
    put(part, plane, outline, gap=gap, step=0)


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
            high.append(Vector((x, p.y + h, z)))
        sheet(mesh, part, [low, high])
        sheet(mesh, part, [high, low])


def cockpit(body, mesh, dec, zn):
    """The center windshield bar of the roll cage and the driver's side mirror."""
    dec.lay('trim', 'top', strip([(0, zn.cowl - .02), (0, zn.header + .03)], .032), .0075, step=0)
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
    dec.lay('trim', '+x', ellipse(z, y, .05, .05, 12), .005, step=0)
    dec.lay('metal', '+x', ellipse(z, y, .032, .032, 10), .0075, step=0)


def dress_premier(body, mesh, dec, s):
    zn = s['zones']
    # Glass: windshield, back glass, side and quarter windows, each inside a dark frame.
    top_glass(body, dec, zn.header - .02, zn.cowl + .01, inset=.035)
    top_glass(body, dec, zn.deck + .03, zn.bg_top - .02, inset=.035)
    windows(body, dec, zn, (-.12, .5))
    cockpit(body, mesh, dec, zn)
    # Nose: a wide black grille with level slats, a slot above it, black headlight pods each with a
    # light line along the top, corner ducts and a splitter.
    dec.lay('trim', 'front', rounded([(-.8, .168), (.8, .168), (.69, .405), (-.69, .405)], .05), .004, step=.08)
    for y in (.215, .26, .305, .35):
        half = .74 - (y - .168) * .44
        dec.lay('metal', 'front', strip([(-half, y), (half, y)], .011), .007, step=0)
    dec.lay('trim', 'front', rounded([(-.34, .5), (.34, .5), (.31, .532), (-.31, .532)], .012, 2), .004, step=0)
    head = rounded([(.38, .5), (.84, .515), (.93, .58), (.92, .615), (.47, .598)], .02)
    dec.pair('trim', 'front', head, .005, step=.06)
    dec.pair('headlight', 'front', strip([(.44, .585), (.86, .595), (.91, .565)], .016), .0085, step=0)
    dec.pair('trim', 'front', rounded([(.8, .19), (.94, .21), (.93, .39), (.8, .41)], .025), .004, step=0)
    splitter(body, mesh, .118, .99, .07, 1.92)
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
    diffuser(mesh, .84, -1.95, -2.35, .135, .25, (-.6, -.36, -.12, .12, .36, .6), .15)
    spoiler(body, mesh, -2.2, .95, .19, math.radians(12))
    # A thin accent line along the top of the black skirt between the wheels, as on the VERSION 184 car.
    dec.both('accent', strip([(-.8, .305), (.8, .305)], .016), .005, step=.2)
    # Exhaust exits ahead of the rear wheels on both sides, roof rails, hood pins, fuel filler.
    dec.both('trim', rounded([(-.8, .2), (-.6, .2), (-.6, .248), (-.8, .248)], .02), .005, step=0)
    ridge(body, mesh, zn.bg_top + .06, zn.header - .04, .014)
    hood_pins(dec, [(.6, 2.02), (-.6, 2.02), (.66, -2.1), (-.66, -2.1)])
    fuel_filler(dec, -1.9, .8)


# ---------------------------------------------------------------- Challenger: O'Reilly Auto Parts Series car
def challenger():
    zn = Zones(cowl=.93, header=.37, b_front=-.2, b_rear=-.31, q_rear=-.7, bg_top=-.56, deck=-1.45)
    YB = C((-2.275, .9), (-2.2, .94), (-2.0, .952), (-1.6, .958), (-1.3, .935), (.85, .935), (.92, .918), (1.05, .9),
           (1.5, .885), (1.85, .862), (2.08, .83), (2.2, .79), (2.27, .74))
    house = C((-1.45, .962), (-1.2, 1.045), (-.9, 1.15), (-.7, 1.21), (-.56, 1.24), (-.35, 1.265), (.2, 1.268), (.37, 1.25),
              (.55, 1.14), (.75, 1.02), (.93, .918))
    WG0 = C((-2.275, .8), (-2.15, .86), (-1.6, .88), (-1.35, .93), (.85, .93), (1.0, .9), (1.4, .82), (1.95, .8), (2.27, .7))
    corner = C((-1.45, .85), (-1.1, .8), (-.8, .78), (-.56, .775), (.37, .775), (.65, .82), (.93, .87))
    s = dict(
        name='Preview Challenger', nose=2.27, tail=-2.275, axles=(-1.3, 1.3), wheel_y=.4, arch_r=.452, arch_steps=11,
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
        YB=YB, YRT=greenhouse(house, YB, zn.deck, zn.cowl), WG0=WG0, WGK=greenhouse(corner, WG0, zn.deck, zn.cowl),
        YC=C((-2.275, .9), (-2.22, .94), (-2.15, .956), (-1.8, .963), (-1.45, .97), (-1.2, 1.07), (-.95, 1.17), (-.75, 1.245),
             (-.56, 1.29), (-.35, 1.316), (0, 1.322), (.25, 1.316), (.37, 1.295), (.55, 1.175), (.75, 1.05), (.93, .925),
             (1.05, .912), (1.5, .898), (1.9, .875), (2.1, .846), (2.2, .81), (2.27, .755)),
        RR=C((-1.5, .02), (-1.0, .04), (.85, .04), (.95, .02)),
        side_bulge=.006, flare=.012, flare_w=.1,
        nose_from=2.0, nose_dz=lambda x, y: .03 * (1 - min(1, (x / .95) ** 2)) - .012 * smooth((y - .5) / .25),
        tail_from=-2.1, tail_dz=lambda x, y: .02 * min(1, (x / .95) ** 2),
        smooth_angle=36, cap_part='paint', zones=zn, door=(0, .55, .8, .48), roof=(.46, -.53, .33, .43),
    )
    s['part_of'] = window_parts(zn, 'accent', (-2.06, 1.96))
    return s


def hood_pins(dec, spots):
    for x, z in spots:
        dec.lay('metal', 'top', ellipse(x, z, .022, .022, 8), .005, step=0)
        dec.lay('trim', 'top', ellipse(x, z, .034, .034, 8), .0035, step=0)


def dress_challenger(body, mesh, dec, s):
    zn = s['zones']
    top_glass(body, dec, zn.header - .02, zn.cowl + .01, inset=.035)
    top_glass(body, dec, zn.deck + .03, zn.bg_top - .02, inset=.035)
    windows(body, dec, zn, (-.15, .45))
    cockpit(body, mesh, dec, zn)
    # Nose: big black grille in the middle with bars, black lower band, swept headlights, brake ducts.
    dec.lay('trim', 'front', rounded([(-.52, .33), (.52, .33), (.4, .6), (-.4, .6)], .045), .004, step=.1)
    for y in (.4, .465, .53):
        half = lerp(.5, .41, (y - .33) / .27)
        dec.lay('glass', 'front', strip([(-half, y), (half, y)], .011), .0065, step=0)
    dec.lay('trim', 'front', rounded([(-.86, .17), (.86, .17), (.84, .29), (-.84, .29)], .03), .004, step=.1)
    head = rounded([(.46, .56), (.8, .575), (.94, .66), (.93, .705), (.52, .635)], .025)
    lamp(dec, 'front', head, part='glass', border=.012, gap=.006)
    dec.pair('headlight', 'front', ellipse(.62, .605, .042, .028, 10), .0085, step=0)
    dec.pair('headlight', 'front', ellipse(.76, .628, .038, .026, 10), .0085, step=0)
    dec.pair('headlight', 'front', strip([(.54, .625), (.9, .68)], .009), .0085, step=0)
    dec.pair('trim', 'front', ellipse(.74, .38, .06, .055, 12), .004, step=0)
    splitter(body, mesh, .125, .99, .055, 1.92)
    hood_pins(dec, [(.62, 1.98), (-.62, 1.98), (.68, -2.12), (-.68, -2.12)])
    # Tail: wide flat face, twin taillights each side under the deck lip, black lower valance, tall spoiler.
    dec.pair('trim', 'rear', rounded([(.27, .772), (.945, .772), (.945, .882), (.27, .882)], .025), gap=.0045, step=0)
    dec.pair('taillight', 'rear', rounded([(.31, .79), (.585, .79), (.585, .865), (.31, .865)], .015), gap=.0065, step=0)
    dec.pair('taillight', 'rear', rounded([(.625, .79), (.91, .79), (.91, .865), (.625, .865)], .015), gap=.0065, step=0)
    dec.lay('trim', 'rear', rounded([(-.96, .225), (.96, .225), (.94, .39), (-.94, .39)], .04), .004, step=.1)
    spoiler(body, mesh, -2.2, .92, .17, math.radians(22))
    # Exhaust out the right side, roof rails, fuel filler.
    dec.lay('trim', '-x', rounded([(-.8, .2), (-.6, .2), (-.6, .245), (-.8, .245)], .02), .005, step=0)
    ridge(body, mesh, zn.bg_top + .06, zn.header - .04, .014)
    fuel_filler(dec, -1.85, .78)


# ---------------------------------------------------------------- Grassroots: ARCA car
def grassroots():
    zn = Zones(cowl=.9, header=.5, b_front=-.1, b_rear=-.19, q_rear=-.56, bg_top=-.46, deck=-1.1)
    YB = C((-2.275, .93), (-2.2, .965), (-2.0, .975), (-1.3, .978), (-1.1, .962), (.82, .962), (.88, .948), (1.0, .932),
           (1.5, .92), (1.9, .905), (2.1, .885), (2.2, .855), (2.27, .81))
    house = C((-1.1, .985), (-.9, 1.07), (-.7, 1.17), (-.55, 1.24), (-.46, 1.27), (-.3, 1.287), (.35, 1.29), (.5, 1.275),
              (.62, 1.18), (.76, 1.07), (.9, .948))
    WG0 = C((-2.275, .86), (-2.15, .9), (-1.3, .91), (-1.0, .95), (.82, .95), (.95, .93), (1.3, .86), (1.95, .84), (2.27, .76))
    corner = C((-1.1, .9), (-.8, .83), (-.55, .805), (-.46, .8), (.5, .8), (.7, .85), (.9, .905))
    s = dict(
        name='Preview Grassroots', nose=2.27, tail=-2.275, axles=(-1.28, 1.28), wheel_y=.4, arch_r=.455, arch_steps=11,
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
        smooth_angle=34, cap_part='paint', zones=zn, door=(0, .58, .76, .56), roof=(.45, -.43, .41, .49),
    )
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
    dec.pair('glass', 'front', head, .005, step=.07)
    dec.pair('headlight', 'front', ellipse(.64, .63, .045, .035, 10), .0085, step=0)
    dec.pair('headlight', 'front', ellipse(.81, .67, .04, .032, 10), .0085, step=0)
    dec.pair('trim', 'front', ellipse(.86, .3, .055, .05, 12), .004, step=0)
    splitter(body, mesh, .155, 1.0, .045, 1.95, thick=.022)
    hood_pins(dec, [(.64, 1.98), (-.64, 1.98), (.7, -2.12), (-.7, -2.12)])
    # Tail: tall panel, wedge taillights that wrap round the corners, black lower valance, tall spoiler.
    lamp(dec, 'rear', rounded([(.47, .858), (.962, .885), (.962, .745)], .02), border=.015)
    for plane in ('+x', '-x'):
        lamp(dec, plane, rounded([(-2.256, .885), (-2.256, .745), (-2.15, .862)], .015), border=.015, pair=False)
    dec.lay('trim', 'rear', rounded([(-.98, .225), (.98, .225), (.97, .4), (-.97, .4)], .04), .004, step=.1)
    dec.lay('glass', 'rear', strip([(-.9, .31), (.9, .31)], .012), .0065, step=0)
    spoiler(body, mesh, -2.2, .94, .2, math.radians(20))
    # Deck fin on the driver's side of the back glass, exhaust out the right side, fuel filler.
    ridge(body, mesh, zn.deck + .02, zn.bg_top + .02, .045, sides=(1,), n=10)
    dec.lay('trim', '-x', rounded([(-.78, .22), (-.6, .22), (-.6, .265), (-.78, .265)], .02), .005, step=0)
    fuel_filler(dec, -1.85, .8)


SERIES = {'grassroots': (grassroots, dress_grassroots), 'challenger': (challenger, dress_challenger), 'premier': (premier, dress_premier)}


def build(name):
    spec, dress = SERIES[name]
    s = spec()
    body = Body(s).build()
    mesh = Mesh()
    body.emit(mesh)
    dec = Decals(body, mesh)
    dress(body, mesh, dec, s)
    zn = s['zones']
    model = {'version': 1, 'name': s['name'], 'preview': True, 'wheelRadius': .4, 'wheelPositions': s['wheels']}
    model['parts'] = {k: tidy(v) for k, v in pack(mesh).items()}
    model['wheel'] = tidy(wheel('center' if name == 'premier' else 'steel'))
    roof = s.get('roof', (.46, -.62, .3, .4))
    model['roofDecal'] = tidy(roof_mark(body, roof[0], roof[1], roof[2], .0055))
    model['teamBand'] = tidy(roof_mark(body, roof[0] + .22, roof[2], roof[3], .0045))
    door = s.get('door', (.42, .55, .74, .52))
    model['doors'] = [tidy(d) for d in door_marks(body, *door)]
    model['hoodLogo'] = tidy(hood_logo(body, 1.08, 1.93, side=s.get('logo_side'), rear=s.get('logo_rear')))
    lanes = stripes(body, [(zn.cowl + .04, 2.16), (zn.bg_top + .04, zn.header - .03), (-2.17, zn.deck - .02)], .07, .22, .0035)
    if name == 'grassroots':
        # Grassroots stripes are the car's accent part, so they take the stripe color in the engine.
        model['parts']['accent'] = tidy({'position': lanes['position'], 'normal': lanes['normal'], 'index': lanes['index']})
        model['stripes'] = None
    else:
        model['stripes'] = tidy(lanes)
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
    body = json.dumps(model, separators=(',', ':'))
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
