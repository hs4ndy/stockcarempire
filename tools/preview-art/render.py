"""Pictures for preview.html, made from the game's own tracks, grandstands and cars.
blender --background --python-exit-code 1 --python tools/preview-art/render.py -- <work folder> <out folder> [--only name,name] [--draft]
The work folder comes from dump.cjs. Every distance is in the game's units: x across the track, y up, z the way the cars race."""
import bpy, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
WORK, OUT = (os.path.abspath(p) for p in args[:2])
ONLY = args[args.index('--only') + 1].split(',') if '--only' in args else None
DRAFT = '--draft' in args
WORLD = json.load(open(os.path.join(WORK, 'world.json')))
CARS = json.load(open(os.path.join(WORK, 'cars.json')))
PER_FRAME = 1.9   # how far the field moves between frames, which sets the blur

spot = lambda p: Vector((p[0], -p[2], p[1]))
srgb = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
tone = lambda h: tuple(srgb(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))


def picture(name, alpha=False):
    image = bpy.data.images.get(name) or bpy.data.images.load(os.path.join(WORK, name + '.png'))
    image.name = name
    return image


def material(name, color=(1, 1, 1), rough=.6, metal=0, coat=0, image=None, alpha=False, glow=0, tint=1, tones=False, coat_rough=.04):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = coat_rough
    b.inputs['Base Color'].default_value = (*[c * tint for c in color], 1)
    if image:
        t = n.new('ShaderNodeTexImage')
        t.image = picture(image)
        mix = n.new('ShaderNodeVectorMath')
        mix.operation = 'MULTIPLY'
        mix.inputs[1].default_value = [c * tint for c in color]
        l.new(t.outputs['Color'], mix.inputs[0])
        l.new(mix.outputs[0], b.inputs['Base Color'])
        if alpha:
            l.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if tones:
        a = n.new('ShaderNodeAttribute')
        a.attribute_name = 'tone'
        mix = n.new('ShaderNodeVectorMath')
        mix.operation = 'MULTIPLY'
        mix.inputs[1].default_value = [c * tint for c in color]
        l.new(a.outputs['Color'], mix.inputs[0])
        l.new(mix.outputs[0], b.inputs['Base Color'])
    if glow:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = glow
    return m


def mesh(name, part, mat, smooth=False):
    p = np.array(part['position'], dtype=np.float32).reshape(-1, 3)
    i = np.array(part['index'], dtype=np.int32)
    if part.get('picture'):
        # Numbers and logos stand just off the paint, on the outside of it.
        a, b, c = (p[i[k::3]] for k in range(3))
        n, total = np.cross(b - a, c - a), np.zeros_like(p)
        n *= np.sign(np.einsum('ij,ij->i', n, (a + b + c) / 3 - np.array([0, .45, 0]) * [1, 1, 0] - np.stack([a[:, 0] * 0, a[:, 0] * 0, (a + b + c)[:, 2] / 3], 1)))[:, None]
        for k in range(3):
            np.add.at(total, i[k::3], n)
        p = p + total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-9) * .011
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], i.reshape(-1, 3).tolist())
    if part.get('uv'):
        uv = np.array(part['uv'], dtype=np.float32).reshape(-1, 2)
        me.uv_layers.new(name='UV').data.foreach_set('uv', uv[i].ravel())
    if part.get('tone'):
        t = np.array(part['tone'], dtype=np.float32).reshape(-1, 3)
        layer = me.color_attributes.new('tone', 'FLOAT_COLOR', 'CORNER')
        layer.data.foreach_set('color', np.concatenate([t[i], np.ones((len(i), 1), np.float32)], 1).ravel())
    me.materials.append(mat)
    if smooth:
        me.shade_smooth()
        bm_merge(me)
    me.update()
    return me


def bm_merge(me):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004)
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(34))


def put(me, at=(0, 0, 0), turn=0, parent=None):
    ob = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = Matrix.Translation(spot(at)) @ Matrix.Rotation(turn, 4, 'Z')
    if parent:
        ob.parent = parent
    return ob


def track(series, back, ahead):
    """The straight and both grandstands, from z = back to z = ahead."""
    age = 'old' if series == 'grassroots' else 'new'
    S = WORLD['colors']
    mats = {
        'asphalt': material(f'{age} asphalt', rough=.82, image=f'track-{age}-asphalt', tint=.30), 'wall': material(f'{age} wall', rough=.5, image=f'track-{age}-wall', tint=.8),
        'fence': material(f'{age} fence', rough=.5, metal=.6, image=f'track-{age}-mesh', alpha=True, tint=.6),
        'concrete': material('concrete', tone('#858984')), 'steel': material('steel', tone('#505b60'), .45, .6), 'absorber': material('absorber', tone('#252a28')), 'paint': material('paint', tone('#e2dfcf'), .5),
    }
    t, stand, ground = WORLD['track'][series], WORLD['stands'][series], WORLD['ground'][series]
    made = {k: mesh(f'{series} {k}', v, mats[k]) for k, v in t['parts'].items()}
    for z in np.arange(math.floor(back / t['length']), math.ceil(ahead / t['length']) + 1) * t['length']:
        for me in made.values():
            put(me, (0, 0, z))
    finish = {k: mesh(f'{series} finish {k}', v, mats[k]) for k, v in t['finish'].items()}
    dirt = {'grass': material('grass', rough=.9, image='grass', tint=.55), 'concrete': material('pavement', rough=.8, image='pavement', tint=.6)}
    earth = {k: mesh(f'{series} ground {k}', v, dirt[k]) for k, v in ground['parts'].items()}
    for z in np.arange(math.floor(back / 60), math.ceil(ahead / 60) + 1) * 60:
        for me in earth.values():
            put(me, (0, 0, z))
    seats = {k: material(f'stand {k}', S[k], {'glass': .08, 'aluminum': .38, 'steel': .45}.get(k, .7), {'aluminum': .7, 'steel': .5}.get(k, 0)) for k in S if k != 'crowd'}
    seats['crowd'] = material('crowd', image='crowd', alpha=True, rough=.9, tint=1.15)
    tiers = {k: mesh(f'{series} stand {k}', v, seats[k]) for k, v in stand['parts'].items()}
    for z in np.arange(math.floor(back / stand['pitch']), math.ceil(ahead / stand['pitch']) + 1) * stand['pitch']:
        for side in (-1, 1):
            for me in tiers.values():
                put(me, (side * stand['frontX'], 0, z + (60 if side < 0 else 0)), math.pi if side < 0 else 0)
    return finish


def car(series, i, at, turn=0, steer=0, moving=True):
    root = bpy.data.objects.new('car', None)
    bpy.context.scene.collection.objects.link(root)
    for k, part in enumerate(CARS[series][i]):
        name, color = part['name'], tone(part['color'])
        key = f"{series} {i} {name}{k if part['picture'] else ''}"
        if part['picture']:
            mat = material(part['picture'], image=part['picture'], alpha=True, rough=.3, coat=.6)
        elif name == 'paint':
            mat = material(key, color, .30, 0, 1, tones=True, tint=1.5)
        elif name in ('accent', 'Racing stripes'):
            mat = material(key, color, .30, 0, 1)
        elif name == 'glass':
            mat = material(f'{series} glass', (.012, .018, .024), .04, 0, 1)
        elif name == 'metal':
            mat = material('car metal', tone('#8d989e'), .3, .8)
        elif name == 'headlight':
            mat = material('headlight', tone('#e5ece3'), .2, glow=1.6)
        elif name == 'taillight':
            mat = material('taillight', tone('#d0182c'), .2, glow=2.2)
        elif name == 'wheel':
            mat = material('car wheel', (1, 1, 1), .55, tones=True)
        elif name == 'rim':
            mat = material('car rim', (1, 1, 1), .22, 0, 1, tones=True)
        else:
            mat = material('car trim', tone('#191d23'), .5)
        me = bpy.data.meshes.get(key) or mesh(key, part, mat, smooth=not part['picture'])
        ob = put(me)
        ob.parent = root
        if name in ('wheel', 'rim'):
            x, y, z = part['at']
            ob.location = spot((x, y, z))
            ob.rotation_mode = 'ZXY'
            yaw = steer if z > 0 else 0
            spin = PER_FRAME / .4 if moving else 0
            for f in (0, 2):
                ob.rotation_euler = (spin * (f - 1), 0, yaw)
                ob.keyframe_insert('rotation_euler', frame=f)
    root.rotation_euler = (0, 0, turn)
    travel(root, at, moving)
    return root


def straight(ob):
    for layer in ob.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'


def travel(ob, at, moving):
    for f in (0, 2):
        ob.location = spot((at[0], at[1], at[2] + (PER_FRAME * (f - 1) if moving else 0)))
        ob.keyframe_insert('location', frame=f)
    straight(ob)


def light(kind, at, target, power, color, size=1, size_y=None, spread=math.pi):
    data = bpy.data.lights.new('light', kind)
    data.energy, data.color = power, color
    if kind == 'AREA':
        data.shape, data.size, data.size_y, data.spread = 'RECTANGLE', size, size_y or size, spread
    if kind == 'SUN':
        data.angle = size
    ob = bpy.data.objects.new('light', data)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = spot(at)
    ob.rotation_euler = (spot(target) - spot(at)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def evening(series, back, ahead, flood=1):
    """Just after sunset, with the track floodlights on."""
    w = bpy.data.worlds.new('evening')
    bpy.context.scene.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    at, sep, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    l.new(at.outputs['Generated'], sep.inputs[0])
    l.new(sep.outputs['Z'], ramp.inputs[0])
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0, (*tone('#e9a98a'), 1)
    stops[1].position, stops[1].color = .62, (*tone('#0e1c33'), 1)
    for p, c in ((.05, '#c99aa0'), (.14, '#7f93b8'), (.32, '#33527d')):
        stops.new(p).color = (*tone(c), 1)
    l.new(ramp.outputs[0], n['Background'].inputs[0])
    n['Background'].inputs[1].default_value = 1.15
    floodlights(series, back, ahead, flood)


# The towers and grandstand lamps stand where js/preview/track.js puts them in a race.
POLES = {'grassroots': dict(gap=3, clear=9, bank=.72, every=1), 'challenger': dict(gap=4, clear=15, bank=1.15, every=1), 'premier': dict(gap=6, clear=22, bank=1.7, every=2)}


def stand_size(series):
    """How deep and tall a stand is, where its roof starts, and the lips its lamp rows hang from (standSize in track.js)."""
    parts = WORLD['stands'][series]['parts']
    every = [p['position'] for p in parts.values()]
    deep = max(max(v[0::3]) for v in every)
    tall = max(max(v[1::3]) for v in every)
    steel = parts.get('steel', {}).get('position', [])
    roof = [(steel[i], steel[i + 1]) for i in range(0, len(steel), 3) if steel[i + 1] > tall - 6]
    front = min(v[0] for v in roof) if roof else 0
    under = min(v[1] for v in roof if v[0] < front + .5) if roof else 0
    trim = parts.get('trim', {}).get('position', [])
    lips = sorted(((trim[i], trim[i + 1]) for i in range(0, len(trim), 3) if trim[i] > 2), key=lambda v: v[1])
    rows, group = [], []
    for v in lips + [(0, 1e9)]:
        if group and v[1] - group[-1][1] > 2.5:
            top = group[-1][1]
            if top < tall - 4:
                rows.append((min(g[0] for g in group if g[1] > top - 1.5) - .3, top - .5))
            group = []
        group.append(v)
    if front > 2:
        rows.append((front + 1.1, under - .45))
    return deep, tall, (front if front > 2 else None), rows[-4:]


def floodlights(series, back, ahead, flood=1):
    stand, kind = WORLD['stands'][series], POLES[series]
    deep, tall, roof, rows = stand_size(series)
    x = stand['frontX'] + deep + kind['gap']
    edge = stand['frontX'] + (roof if roof else deep)
    top = max(tall + kind['clear'], 3 + (tall - 3) / (edge - 5) * (x - 5) + 6 * kind['bank'])
    tilt, bank, span = math.atan2(top, x) * .9, kind['bank'], stand['pitch'] * kind['every']
    lampface = material('lamp face', (1, .97, .92), glow=60)
    steel = material('tower steel', tone('#2c3238'), .6)
    # The light reaching the track falls off with distance, so the farther towers are brighter.
    power = 3.3 * (top * top + x * x) * flood * (1.8 if series == 'grassroots' else 1)
    for z in np.arange(math.floor((back - 30) / span), math.ceil((ahead - 30) / span) + 1) * span + 30:
        for side in (-1, 1):
            # A head faces the track and leans down toward it: f points at the track, u up the face.
            head = Vector((side * x, top + 1.6 * bank, z))
            f, u = Vector((-side * math.cos(tilt), -math.sin(tilt), 0)), Vector((-side * math.sin(tilt), math.cos(tilt), 0))
            light('AREA', head + f * .6, head + f * 10, power, (1, .96, .90), 3.6 * bank, 7.6 * bank)
            thick = .45 + top / 110
            bpy.ops.mesh.primitive_cube_add(size=1, location=spot((side * (x + .5), (top + 1) / 2, z)))
            bpy.context.object.scale = (thick, thick, top + 1)
            bpy.context.object.data.materials.append(steel)
            bpy.ops.mesh.primitive_cube_add(size=1, location=spot(head))
            ob = bpy.context.object
            ob.scale = (.35, 7.6 * bank, 3.6 * bank)
            ob.rotation_euler = spot(f).to_track_quat('X', 'Z').to_euler()
            ob.data.materials.append(steel)
            for r in range(3):
                for k in range(6):
                    bpy.ops.mesh.primitive_plane_add(size=1, location=spot(head + f * .2 * bank + u * (-1.1 + r * 1.1) * bank + Vector((0, 0, (-3.2 + k * 1.28) * bank))))
                    ob = bpy.context.object
                    ob.scale = (1.0 * bank, .86 * bank, 1)
                    ob.rotation_euler = spot(f).to_track_quat('Z', 'Y').to_euler()
                    ob.data.materials.append(lampface)
    if not rows:
        return
    # Grandstand lamps under the roof and each deck's suites, lighting the seats below them.
    housing, lamp = material('lamp housing', tone('#23272b'), .6), material('stand lamp', (1, .96, .88), glow=30)
    pitch, front = stand['pitch'], stand['frontX']
    for z in np.arange(math.floor(back / pitch), math.ceil(ahead / pitch) + 1) * pitch:
        for side in (-1, 1):
            for out, under in rows:
                wx = side * (front + out)
                light('AREA', (wx, under - .1, z + 30), (wx - side * .4, under - 10, z + 30), 520 * flood * (1 + under / 40), (1, .94, .84), 1.0, 56)
                for dz in range(3, 60, 5):
                    bpy.ops.mesh.primitive_cube_add(size=1, location=spot((wx, under + .18, z + dz)))
                    bpy.context.object.scale = (1.1, 1.4, .35)
                    bpy.context.object.data.materials.append(housing)
                    bpy.ops.mesh.primitive_plane_add(size=1, location=spot((wx, under - .01, z + dz)))
                    bpy.context.object.scale = (.8, 1.1, 1)
                    bpy.context.object.rotation_euler = (math.pi, 0, 0)
                    bpy.context.object.data.materials.append(lamp)


def shoot(name, eye, at, fov, size, moving=True, exposure=0, samples=220, slide=0):
    scene = bpy.context.scene
    data = bpy.data.cameras.new('camera')
    data.sensor_fit = 'VERTICAL'
    data.angle = math.radians(fov)
    data.clip_end = 3000
    data.shift_x = slide
    ob = bpy.data.objects.new('camera', data)
    scene.collection.objects.link(ob)
    ob.rotation_euler = (spot(at) - spot(eye)).to_track_quat('-Z', 'Y').to_euler()
    travel(ob, eye, moving)
    scene.camera = ob
    scene.frame_set(1)
    scene.render.use_motion_blur = moving
    scene.render.motion_blur_shutter = .5
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 50 if DRAFT else 100
    scene.cycles.samples = 48 if DRAFT else samples
    scene.view_settings.exposure = exposure
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 84
    scene.render.filepath = os.path.join(OUT, name + '.webp')
    bpy.ops.render.render(write_still=True)
    print(name, os.path.getsize(scene.render.filepath) // 1024, 'KB')


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    scene.cycles.device = 'GPU'
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.use_persistent_data = False


# name: series, cars [(look, x, z, turn)], camera and picture size
PACK = [(0, -1.9, 0), (1, 2.9, -2.4), (2, -.2, -9.0), (3, -3.7, -7.0), (4, 3.6, -9.0), (5, -1.2, -15.4), (6, 2.7, -16.2), (7, -4.3, -14.6), (8, .8, -23.0), (9, 4.4, -23.6), (10, -3.1, -22.6), (11, -.6, -30), (0, 3.4, -31), (3, -4, -30.4), (1, 1.2, -38), (4, -2.6, -38.6), (7, 4.2, -39), (2, -.4, -46), (6, 3, -47), (8, -4, -46.4)]
SHOTS = {
    'menu-quick': dict(series='premier', cars=PACK, eye=(-.6, .78, 9.2), at=(.5, 2.0, -6), fov=44, slide=-.25, size=(1920, 1080)),
    'menu-split': dict(series='premier', cars=[(0, -1.55, 0), (1, 1.15, -.35)] + [(n, x, z - 34) for n, x, z in PACK[2:9]], eye=(-4.0, .85, 6.6), at=(.2, 1.45, -2.2), fov=40, slide=-.15, size=(1920, 1080)),
    **{f'series-{s}': dict(series=s, cars=[(n, x * k, z) for n, x, z in PACK[:12]], eye=(-4.6, 2.5, 11), at=(1.6, 2.2, -12), fov=48, size=(720, 450)) for s, k in (('grassroots', .95), ('challenger', 1), ('premier', 1))},
    **{f'track-{s}': dict(series=s, cars=[], still=True, eye=(0, 2.2, 0), at=(0, 3.6, 60), fov=40, size=(1024, 448)) for s in ('grassroots', 'challenger', 'premier')},
}

for name, shot in SHOTS.items():
    if ONLY and name not in ONLY:
        continue
    fresh()
    series, still = shot['series'], shot.get('still', False)
    back, ahead = (-30, 900) if still else (-620, 90)
    track(series, back, ahead)
    evening(series, max(back, -260), min(ahead, 420) if still else 60)
    for i, x, z in shot['cars']:
        car(series, i, (x, 0, z))
    shoot(name, shot['eye'], shot['at'], shot['fov'], shot['size'], not still, shot.get('exposure', 0), slide=shot.get('slide', 0))
print('Pictures finished.')
