"""Light race models for the Version 1.0 Preview on slow computers. Nothing here is loaded by the real game.

Two things come out of the models the game already has:
 1. assets/preview/race/seen.js: for every stand, track and preview car, which triangles can ever be seen from where a
    race is watched. The rest (undersides, backs, whatever is behind something solid) is never sent to the graphics chip.
 2. assets/preview/cars/<car>-far.js: each preview car again with far fewer triangles, for cars further away.

Run: blender --background --factory-startup --python tools/build_light_race.py
Run again after a stand, a track or a preview car changes. Add  -- premier,phenom  to do only those cars.
"""
import base64
import json
import math
import os
import re
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def model(path):
    """The JSON object in a generated model file."""
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        text = f.read()
    start = re.search(r'=\s*\{"', text).end() - 2
    return json.JSONDecoder().raw_decode(text[start:])[0]


def triangles(data, at=(0, 0, 0), flip=False):
    p, out = data['position'], []
    v = [Vector((p[i] * (-1 if flip else 1) + at[0], p[i + 1] + at[1], p[i + 2] + at[2])) for i in range(0, len(p), 3)]
    ix = data['index']
    for i in range(0, len(ix), 3):
        out.append((v[ix[i]], v[ix[i + 1]], v[ix[i + 2]]))
    return out


def tree(tris):
    v, f = [], []
    for t in tris:
        f.append((len(v), len(v) + 1, len(v) + 2))
        v.extend(t)
    return BVHTree.FromPolygons(v, f, epsilon=0.0)


def samples(t, gap):
    """Points spread over a triangle, close enough together that nothing large hides between them."""
    a, b, c = t
    n = max(1, min(14, math.ceil(max((b - a).length, (c - a).length, (c - b).length) / gap)))
    out = []
    for i in range(n + 1):
        for j in range(n + 1 - i):
            u, v = i / n, j / n
            # Pulled in a little, so a point on a shared edge is not taken for hidden by its neighbor.
            u, v, w = u * .94 + .02, v * .94 + .02, 0
            w = 1 - u - v
            out.append(a * w + b * u + c * v)
    return out


def mask(flags):
    raw = bytearray((len(flags) + 7) // 8)
    for i, on in enumerate(flags):
        if on:
            raw[i >> 3] |= 1 << (i & 7)
    return base64.b64encode(bytes(raw)).decode()


# ---------------------------------------------------------------- stands and track, seen from the road
# Every race camera is inside this: the chase and roof cameras, both mirrors, the finish photo and the winner's lap.
EYES = [Vector((x, y, z)) for x in (-11, -4, 4, 11) for y in (.6, 3, 6.5, 9) for z in (-150, -70, -30, -8, 12, 30, 48, 68, 90, 130, 210)]


def seen_from_road(parts, solid, double=(), front_x=0):
    blockers = tree([t for name in solid if name in parts for t in triangles(parts[name], (front_x, 0, 0))])
    out, kept, total = {}, 0, 0
    for name, data in parts.items():
        flags = []
        for t in triangles(data, (front_x, 0, 0)):
            n = (t[1] - t[0]).cross(t[2] - t[0])
            see = False
            if n.length > 1e-12:
                n.normalize()
                eyes = [e for e in EYES if name in double or n.dot(e - t[0]) > 0]
                for p in samples(t, 2.0) if eyes else ():
                    for e in eyes:
                        way = e - p
                        far = way.length
                        way /= far
                        if blockers.ray_cast(p + way * .012, way, far - .02)[0] is None:
                            see = True
                            break
                    if see:
                        break
            flags.append(see)
        out[name] = mask(flags)
        kept += sum(flags)
        total += len(flags)
    return out, f'{total} > {kept}'


# ---------------------------------------------------------------- cars, seen from all around
ROUND = [Vector((math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)))
         for e in (math.radians(d) for d in (-4, 3, 10, 20, 35, 55, 78)) for a in (math.radians(k * 20 + d) for k in range(18) for d in (0,))]
# A livery without stripes shows the paint under them, so these never hide anything.
OVER = ('stripes', 'accent')


def car_parts(car):
    parts = dict(car['parts'])
    if car.get('stripes'):
        parts['stripes'] = car['stripes']
    return parts


def seen_from_around(tris, blockers):
    flags = []
    for t in tris:
        see = False
        for p in samples(t, .12):
            for d in ROUND:
                if blockers.ray_cast(p + d * .0015, d, 12)[0] is None:
                    see = True
                    break
            if see:
                break
        flags.append(see)
    return flags


def far_car(tris, kinds, target, lift):
    """tris joined, thinned out to about target triangles. Returns packed arrays."""
    mesh = bpy.data.meshes.new('car')
    key, verts, faces, mats = {}, [], [], []
    for t, kind in zip(tris, kinds):
        ids = []
        for p in t:
            # Laid-on parts keep their own points, so they are thinned on their own.
            k = (round(p.x, 3), round(p.y, 3), round(p.z, 3), kind in OVER)
            if k not in key:
                key[k] = len(verts)
                verts.append(tuple(p))
            ids.append(key[k])
        if len(set(ids)) == 3:
            faces.append(ids)
            mats.append(kind)
    names = sorted(set(mats))
    mesh.from_pydata(verts, [], faces)
    for name in names:
        mesh.materials.append(bpy.data.materials.new(name))
    # Building the mesh drops no faces and keeps their order.
    for poly, kind in zip(mesh.polygons, mats):
        poly.material_index = names.index(kind)
    ob = bpy.data.objects.new('car', mesh)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('thin', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.use_collapse_triangulate = True
    mod.ratio = min(1, target / len(faces))
    done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    v = [Vector(p.co) for p in done.vertices]
    polys = [(list(p.vertices), names[p.material_index], Vector(p.normal)) for p in done.polygons if p.area > 1e-7]
    around = {}
    for i, (ids, _, _) in enumerate(polys):
        for k in ids:
            around.setdefault(k, []).append(i)
    # Outward is away from the middle of the car: the car's surfaces are drawn from both sides, but lit from one.
    position, normal, part, index, seen, order = [], [], [], [], {}, list(names)
    for i, (ids, kind, n) in enumerate(polys):
        for k in ids:
            s = Vector((0, 0, 0))
            for j in around[k]:
                if polys[j][2].dot(n) > .76:
                    a, b, c = (v[q] for q in polys[j][0])
                    s += (b - a).cross(c - a)
            s = s.normalized() if s.length > 1e-12 else n
            p = v[k] + (s * lift if kind in OVER else Vector((0, 0, 0)))
            code = (*(round(x * 1000) for x in p), *(round(x * 20) for x in s), kind)
            if code not in seen:
                seen[code] = len(part)
                position.extend(code[:3])
                normal.extend(round(x * 127) for x in s)
                part.append(order.index(kind))
            index.append(seen[code])
    bpy.data.objects.remove(ob)
    return {'kinds': order, 'position': position, 'normal': normal, 'kind': part, 'index': index}


def split_spoiler(car, parts):
    """A car with its spoiler marked has it as a part of its own, so a playoff car far away has a green one too."""
    if not car.get('spoiler'):
        return parts
    trim, blade = parts['trim'], [i for a, b in car['spoiler'] for i in range(a, b)]
    on = set(blade)
    rest = [k for i, k in enumerate(trim['index']) if i not in on]
    return {**parts, 'trim': {**trim, 'index': rest}, 'spoiler': {**trim, 'index': [trim['index'][i] for i in blade]}}


def build_car(name, series):
    car = model(f'assets/preview/cars/{name}.js')
    # Every car of a series has the wheel of its first car.
    parts, wheel = car_parts(car), model(f'assets/preview/cars/{series}.js')['wheel']
    solid = [t for part, data in parts.items() if part not in OVER for t in triangles(data)]
    body = tree(solid)
    out = {part: mask(seen_from_around(triangles(data), body)) for part, data in parts.items()}
    # Wheels: each triangle takes the color of its middle. On the rim that is only how light it is; the car has the color.
    tones = [tuple(round(sum(wheel['color'][k * 3 + c] for k in wheel['index'][i:i + 3]) / 3, 1) for c in range(3)) for i in range(0, len(wheel['index']), 3)]
    rims = [wheel['rim'][wheel['index'][i]] for i in range(0, len(wheel['index']), 3)]
    tris, kinds = [], []
    for x, y, z in car['wheelPositions']:
        for t, tone, rim in zip(triangles(wheel, (0, 0, 0)), tones, rims):
            # The wheel's face looks out on both sides: the left one is turned half round.
            tris.append(tuple(Vector((-p.x + x, p.y + y, -p.z + z)) if x < 0 else Vector((p.x + x, p.y + y, p.z + z)) for p in t))
            kinds.append(f'rim {tone[0]}' if rim else 'wheel ' + ' '.join(map(str, tone)))
    for part, data in split_spoiler(car, parts).items():
        for t in triangles(data):
            tris.append(t)
            kinds.append(part)
    everything = tree([t for t, k in zip(tris, kinds) if k not in OVER])
    flags = seen_from_around(tris, everything)
    tris, kinds = [t for t, f in zip(tris, flags) if f], [k for k, f in zip(kinds, flags) if f]
    far = [far_car(tris, kinds, target, lift) for target, lift in FAR]
    path = os.path.join(ROOT, 'assets', 'preview', 'cars', f'{name}-far.js')
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(f'// Generated by tools/build_light_race.py from {name}.js. Do not edit.\n(globalThis.SC_FAR_CARS = globalThis.SC_FAR_CARS || {{}}).{name} = '
                + json.dumps(far, separators=(',', ':')) + ';\n')
    print(name, 'seen', len(tris), 'far', [len(d['index']) // 3 for d in far], os.path.getsize(path) // 1024, 'KB', flush=True)
    return out


# How many triangles each further car has, and how far its stripes stand off the paint.
FAR = [(2600, .012), (900, .03), (320, .05)]

ONLY = sys.argv[sys.argv.index('--') + 1].split(',') if '--' in sys.argv else None
seen = {'stands': {}, 'track': {}, 'cars': {}}
for car, series in (('grassroots', 'grassroots'), ('challenger', 'challenger'), ('liberty', 'challenger'), ('premier', 'premier'), ('phenom', 'premier'), ('cheetah', 'premier')):
    if ONLY and car not in ONLY:
        continue
    seen['cars'][car] = build_car(car, series)
if ONLY:
    path = os.path.join(ROOT, 'assets', 'preview', 'race', 'seen.js')
    before = open(path, encoding='utf-8').read()
    kept = json.loads(before[before.index('var SC_SEEN = ') + 14:].rstrip().rstrip(';'))
    kept['cars'].update(seen['cars'])
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(before[:before.index('var SC_SEEN = ')] + 'var SC_SEEN = ' + json.dumps(kept, separators=(',', ':')) + ';\n')
    sys.exit(0)
for name, path in (('speedway', 'assets/track/track-model.js'), ('grassroots', 'assets/track/grassroots/track-model.js')):
    parts = model(path)['parts']
    seen['track'][name], note = seen_from_road({k: v for k, v in parts.items() if k in ('steel', 'absorber', 'concrete')}, ('wall', 'concrete', 'absorber', 'steel'), ('steel', 'absorber', 'concrete'))
    print(name, note, flush=True)
for series, stand in model('assets/grandstands/grandstand-models.js')['models'].items():
    seen['stands'][series] = {}
    for key, short in (('parts', 'near'), ('distantParts', 'far')):
        parts = stand[key]
        seen['stands'][series][short], note = seen_from_road(parts, [k for k in parts if k != 'crowd'], ('crowd',), stand['frontX'])
        print(series, short, note, flush=True)
with open(os.path.join(ROOT, 'assets', 'preview', 'race', 'seen.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('// Generated by tools/build_light_race.py. One bit for each triangle that can be seen in a race. Do not edit.\nvar SC_SEEN = ' + json.dumps(seen, separators=(',', ':')) + ';\n')
