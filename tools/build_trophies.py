"""Blender 5.x: author six original trophies and export game-ready indexed meshes.
Run: blender --background --python tools/build_trophies.py
Add  -- --preview  to write the Version 1.0 Preview's own set, one file for each trophy in assets/preview/trophies, and nothing else.
There the handles end inside the metal of the cup instead of coming through it, and there is a seventh trophy, for the
regular season of the Premier playoffs, with its own light copy for the shelves (thinning it out would tear its checkers).
The real game keeps its set.
Never opens or overwrites any car source file. Z-up Blender -> Y-up Three.js.
"""
import bpy, bmesh, math, json, sys
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
PREVIEW = '--preview' in sys.argv
LIGHT = False  # True while the small copy for the trophy room's shelves is made
OUT = ROOT / 'assets' / ('preview' if PREVIEW else 'trophies')
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
COLORS = {'gold':'d9ad52','silver':'cbd3dc','dark':'20252c','wood':'38251d','blue':'286397','graphite':'414448','satin':'d6dbe0','steel':'6a727b'}
materials = {}
for key, value in COLORS.items():
    m = bpy.data.materials.new(key); m.diffuse_color = tuple(int(value[i:i+2],16)/255 for i in (0,2,4))+(1,)
    m.use_nodes=True; p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=m.diffuse_color
    p.inputs['Metallic'].default_value=.8 if key in ('gold','silver','graphite') else .1
    p.inputs['Roughness'].default_value=.26 if key in ('gold','silver','graphite') else .45
    materials[key]=m

collection=None
def attach(obj, name, mat):
    obj.name=name
    for c in list(obj.users_collection): c.objects.unlink(obj)
    collection.objects.link(obj); obj.data.materials.append(materials[mat])
    return obj

def mesh(name, verts, faces, mat, smooth=True):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);collection.objects.link(obj);data.materials.append(materials[mat])
    for p in data.polygons:p.use_smooth=smooth
    return obj

def lathe(name, profile, mat, x=0, y=0, z=0, scale=1):
    n=48;verts=[];faces=[]
    for r,h in profile:
        for i in range(n):
            a=i*math.tau/n;verts.append((x+scale*r*math.cos(a),y+scale*r*math.sin(a),z+scale*h))
    for j in range(len(profile)-1):
        for i in range(n):
            k=j*n+i;q=j*n+(i+1)%n;faces.append((k,q,q+n,k+n))
    return mesh(name,verts,faces,mat)

def box(name, xyz, size, mat, bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz);o=attach(bpy.context.object,name,mat);o.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mod=o.modifiers.new('Soft machined edges','BEVEL');mod.width=bevel;mod.segments=2
    bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
    return o

def tube(name, points, radius, mat, closed=False, caps=False):
    verts=[];faces=[];n=8
    for i,p in enumerate(points):
        p=Vector(p);prev=Vector(points[(i-1)%len(points)] if closed or i else points[i]);nxt=Vector(points[(i+1)%len(points)] if closed or i<len(points)-1 else points[i]);t=(nxt-prev).normalized()
        u=t.cross(Vector((0,0,1)))
        if u.length<.01:u=t.cross(Vector((0,1,0)))
        u.normalize();v=t.cross(u).normalized()
        for j in range(n):
            a=j*math.tau/n;verts.append(tuple(p+radius*(u*math.cos(a)+v*math.sin(a))))
    for i in range(len(points) if closed else len(points)-1):
        for j in range(n):faces.append((i*n+j,i*n+(j+1)%n,((i+1)%len(points))*n+(j+1)%n,((i+1)%len(points))*n+j))
    if caps:
        faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))])
    return mesh(name,verts,faces,mat)

def ring(name,r,z,mat='gold',tube_r=.035,x=0,y=0):
    return tube(name,[(x+r*math.cos(a*math.tau/64),y+r*math.sin(a*math.tau/64),z) for a in range(64)],tube_r,mat,True)

def turning(name, profile, finish, x=0, z=0, scale=1, segments=48):
    """Spin a closed section. Each optional finish colors the band below its point."""
    verts, faces, bands = [], [], []
    previous = []
    for point in profile:
        radius, height = point[:2]
        count = segments if radius else 1
        current = []
        for i in range(count):
            angle = math.tau * i / segments
            current.append(len(verts))
            verts.append((x + scale * radius * math.cos(angle),
                          scale * radius * math.sin(angle), z + scale * height))
        if previous:
            material = point[2] if len(point) > 2 else finish
            for i in range(segments):
                j = (i + 1) % segments
                if len(previous) == 1:
                    face = (previous[0], current[j], current[i])
                elif len(current) == 1:
                    face = (previous[i], previous[j], current[0])
                else:
                    face = (previous[i], previous[j], current[j], current[i])
                faces.append(face)
                bands.append(material)
        previous = current
    obj = mesh(name, verts, faces, finish)
    slots = {finish: 0}
    for poly, material in zip(obj.data.polygons, bands):
        if material not in slots:
            slots[material] = len(slots)
            obj.data.materials.append(materials[material])
        poly.material_index = slots[material]
    return obj


def seat(outer, inner=None):
    """How far out a handle's end sits at a height: halfway into a cup's wall, or a little way into a solid stem."""
    def at(profile, h):
        for a, b in zip(profile, profile[1:]):
            lo, hi = sorted((a[1], b[1]))
            if lo <= h <= hi and hi > lo:
                return a[0] + (b[0]-a[0])*(h-a[1])/(b[1]-a[1])
        return min(profile, key=lambda q: abs(q[1]-h))[0]
    return lambda h: (at(outer, h) + at(inner, h))/2 if inner else at(outer, h) - .025


def cast_handles(name, curves, finish, width, depth, x=0, z=0, scale=1, seats=None):
    """Mirror a solid oval casting around the vessel, with both ends bedded in metal."""
    path = []
    for curve in curves:
        a, b, c, d = [Vector(p) for p in curve]
        for i in range(13):
            if path and i == 0:
                continue
            t = i / 12
            path.append((1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d)
    for side in (-1, 1):
        verts, faces = [], []
        for i, center in enumerate(path):
            tangent = (path[min(i+1, len(path)-1)] - path[max(0, i-1)]).normalized()
            # Slightly wider at the two solder joints; stable frame around the bends.
            flare = 1 + .35 * (2*i/(len(path)-1)-1)**4
            for j in range(10):
                angle = math.tau * j / 10
                offset = width * flare * math.cos(angle)
                out = center.x - tangent.y*offset
                if seats:
                    # Shape each end to the vessel: no corner outside it, none through to the inside.
                    up = i > len(path)/2
                    floor = math.sqrt(max(seats[up](center.y + tangent.x*offset)**2 - (depth*math.sin(angle))**2, 0))
                    out = floor if i in (0, len(path)-1) else max(out, floor)
                verts.append((x + side*scale*out,
                              side*scale*depth*math.sin(angle),
                              z + scale*(center.y + tangent.x*offset)))
        for i in range(len(path)-1):
            for j in range(10):
                a = i*10+j
                b = i*10+(j+1)%10
                faces.append((a, a+10, b+10, b))
        if not seats:
            faces += [tuple(range(10)), tuple(reversed(range(len(verts)-10, len(verts))))]
        mesh(name, verts, faces, finish)


def cup(name, x, z, scale, finish, handles=True, segments=48, handle_finish=None):
    profile = [(0,0),(.32,0),(.355,.018),(.355,.050),(.33,.070),(.26,.087),
               (.165,.119),(.112,.18),(.088,.26),(.083,.34),(.10,.388),
               (.142,.412),(.145,.438),(.128,.456),(.15,.494),(.219,.538),
               (.307,.608),(.39,.702),(.466,.815),(.528,.949),(.558,1.065),
               (.565,1.154),(.579,1.168),(.580,1.19),(.568,1.204),
               (.549,1.201),(.54,1.181),(.533,1.067),(.503,.957),
               (.444,.828),(.371,.721),(.287,.635),(.19,.578),(.095,.551),(0,.546)]
    turning(name, profile, finish, x, z, scale, segments)
    wall = seat(profile[:profile.index((.580,1.19))+1], profile[profile.index((.549,1.201)):])
    if handles:
        cast_handles('Cast ear handles',
            [((.553,1.14),(.646,1.13),(.735,1.244),(.792,1.135)),
             ((.792,1.135),(.85,1.00),(.73,.83),(.602,.805)),
             ((.602,.805),(.55,.795),(.50,.790),(.436,.790)) if PREVIEW else
             ((.602,.805),(.51,.782),(.455,.801),(.411,.751))],
            handle_finish or finish,.031,.044,x,z,scale,(wall, wall) if PREVIEW else None)
    return wall


def plinth(name, radius, finish, trim):
    turning(name, [(0,0),(.93,0),(.993,.018),(1,.040),(1,.067),
                   (.973,.083),(.951,.094),(.951,.113,trim),(.94,.124),
                   (.924,.222),(.904,.245),(.878,.252),(0,.252)], finish, scale=radius)


def crisp(profile, keep=.006):
    """The same section with a point just inside both ends of every longer side, so its flats stay flat and its edges sharp."""
    out = [profile[0]]
    if LIGHT:
        # Seen from across the room, the small steps are left out.
        for point in profile[1:]:
            if math.hypot(point[0]-out[-1][0], point[1]-out[-1][1]) > .012 or point is profile[-1]: out.append(point)
        return out
    for a, b in zip(profile, profile[1:]):
        long = math.hypot(b[0]-a[0], b[1]-a[1])
        if long > keep*3:
            for t in (keep/long, 1-keep/long):
                out.append((a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t) + tuple(b[2:]))
        out.append(b)
    return out


def along(points, at):
    """A smooth line through (at, value) points."""
    for i, (a, b) in enumerate(zip(points, points[1:])):
        if at <= b[0] or i == len(points)-2:
            slope = lambda k: (points[min(k+1, len(points)-1)][1]-points[max(k-1, 0)][1])/(points[min(k+1, len(points)-1)][0]-points[max(k-1, 0)][0])
            w = b[0]-a[0]; t = (at-a[0])/w
            return ((2*t**3-3*t**2+1)*a[1] + (t**3-2*t**2+t)*w*slope(i) + (3*t**2-2*t**3)*b[1] + (t**3-t**2)*w*slope(i+1))


def lettering(name, text, size, radius, height, mat):
    """Flat letters laid round a drum, centered on its front."""
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body, curve.size, curve.align_x, curve.align_y = text, size, 'CENTER', 'CENTER'
    curve.resolution_u, curve.offset, curve.space_character = 2, size*.02, 1.12
    obj = bpy.data.objects.new(name, curve); bpy.context.scene.collection.objects.link(obj)
    data = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    verts = []
    for v in data.vertices:
        a = math.radians(-90) + v.co.x/radius
        verts.append((radius*math.cos(a), radius*math.sin(a), height+v.co.y))
    faces = [tuple(f.vertices) for f in data.polygons if f.area > 1e-9]
    bpy.data.objects.remove(obj)
    made = mesh(name, verts, faces, mat, False)
    for f in made.data.polygons:
        if f.normal.x*f.center.x + f.normal.y*f.center.y < 0: f.flip()


def wrapped_cup():
    """The Premier regular season trophy, after the photos the user sent: a tall polished cup standing in two checkered
    leaves that wrap round each other, on a silver drum and a black foot. 70% as tall as the championship trophy."""
    n = 20 if LIGHT else 64
    spin = lambda name, profile, finish: turning(name, crisp(profile), finish, segments=n)
    spin('Silver foot', [(0,0),(.398,0),(.407,.009),(.407,.05),(.398,.062),(.385,.068),(0,.068)], 'silver')
    spin('Black base', [(0,.066),(.374,.066),(.383,.076),(.383,.338),(.374,.352),(0,.352)], 'dark')
    spin('Silver drum', [(0,.35),(.376,.35),(.384,.358),(.384,.385),(.378,.391),(.378,.430),(.371,.434),(.371,.482),(.378,.486),
                         (.378,.532),(.384,.538),(.384,.560),(.374,.574),(.330,.602),(.272,.622),(.256,.640),(.250,.652),(0,.652)], 'silver')
    # The small checkered band let into the drum.
    count = 20 if LIGHT else 64
    for row in range(1 if LIGHT else 2):
        z0, z1 = (.436, .480) if LIGHT else (.436+.022*row, .458+.022*row)
        verts, faces = [], []
        for i in range(count):
            k = len(verts)
            for a, z in ((i, z0), (i+1, z0), (i+1, z1), (i, z1)):
                a *= math.tau/count; r = .3835 if LIGHT else .3745; verts.append((r*math.cos(a), r*math.sin(a), z))
            faces.append((k, k+1, k+2, k+3))
        band = mesh('Drum checkers %d' % (row+1), verts, faces, 'steel')
        band.data.materials.append(materials['satin'])
        for i, f in enumerate(band.data.polygons): f.material_index = (i+row) % 2
    # The name plate bends with the base.
    verts, faces, steps = [], [], 4 if LIGHT else 12
    for r, z in ((.380,.128),(.3885,.128),(.391,.132),(.391,.288),(.3885,.292),(.380,.292)):
        for i in range(steps+1):
            a = math.radians(-90 + 28*(2*i/steps-1)); verts.append((r*math.cos(a), r*math.sin(a), z))
    for j in range(5):
        for i in range(steps):
            k = j*(steps+1)+i; faces.append((k, k+1, k+steps+2, k+steps+1))
    for i, ends in ((0, 1), (steps, -1)):
        faces.append(tuple(j*(steps+1)+i for j in range(6))[::-ends])
    mesh('Name plate', verts, faces, 'silver', False)
    if not LIGHT:
        lettering('Plate line 1', 'REGULAR SEASON', .036, .3945, .234, 'dark')
        lettering('Plate line 2', 'CHAMPION', .036, .3945, .186, 'dark')

    # The cup, open at the top, on the rod that carries it.
    outer = [(1.165,0),(1.172,.052),(1.19,.098),(1.22,.142),(1.26,.180),(1.32,.218),(1.40,.253),(1.50,.281),(1.62,.301),(1.75,.311),(1.90,.314),(2.012,.315)]
    heights = [1.172,1.20,1.27,1.40,1.62,2.012] if LIGHT else [1.166,1.168,1.172,1.18,1.19,1.205,1.22,1.24,1.265,1.295,1.33,1.37,1.42,1.48,1.55,1.63,1.72,1.82,1.92,2.012]
    wall = [(along(outer, h), h) for h in heights]
    lip = [(.306,2.016),(.306,2.024),(.317,2.028),(.323,2.034),(.323,2.150),(.319,2.158),(.312,2.160),(.305,2.158),(.301,2.150)]
    inside = [(r-.014, h+.004) for r, h in wall[::-1] if r > (.2 if LIGHT else .06)]
    turning('Tall cup', [(0,1.165)] + wall + crisp(lip) + inside + [(0,1.19)], 'silver', segments=n)
    turning('Cup rod', [(0,.60),(.047,.60),(.047,1.118),(.060,1.124),(.066,1.138),(.062,1.155),(.05,1.166),(.04,1.18),(0,1.18)], 'silver', segments=8 if LIGHT else 28)

    # Two equal leaves. Each edge falls from the tip at the side to the front, then runs on round the stem over the other leaf.
    waist = [(.640,.252),(.70,.226),(.78,.198),(.87,.182),(.95,.186),(1.05,.213),(1.16,.257),(1.28,.297),(1.40,.324),(1.50,.339),(1.585,.352)]
    edge = [(.640,124),(.76,108),(.90,90),(1.00,78),(1.18,64),(1.36,47),(1.49,28),(1.555,13),(1.585,0)]
    rows, columns, twist, thick = 7, 8, 38, .011
    across, up = (2, 1) if LIGHT else (4, 3)
    z0, z1 = edge[0][0], edge[-1][0]
    levels = [z0+(z1-z0)*i/(rows*up) for i in range(rows*up+1)]
    levels = levels[:-1] + [z0+(z1-z0)*k for k in ((.965,) if LIGHT else (.982,.994))] + [z1]
    lean = lambda z: twist*(z-.9)
    reach = lambda z: max(0, along(edge, z)) if z < z1 else 0
    step = 360/columns/across
    for leaf, middle in (('Left leaf', 180), ('Right leaf', 0)):
        spots, polys = {}, []
        def spot(psi, z):
            key = (round(psi, 5), round(z, 6))
            return spots.setdefault(key, len(spots))
        for low, high in zip(levels, levels[1:]):
            # Between two levels the leaf is a slice with straight sides. Each check is cut to it.
            sides = [(s*reach(low)-lean(low), s*reach(high)-lean(high)) for s in (-1, 1)]
            row = min(rows-1, int(((low+high)/2-z0)/(z1-z0)*rows))
            first, last = math.floor(min(sides[0])/step), math.ceil(max(sides[1])/step)
            for i in range(first, last):
                shape = [(i*step, 0), ((i+1)*step, 0), ((i+1)*step, 1), (i*step, 1)]
                for (a, b), s in zip(sides, (1, -1)):
                    gap = lambda q: s*(q[0]-(a+(b-a)*q[1]))
                    cut = []
                    for q, r in zip(shape, shape[1:]+shape[:1]):
                        if gap(q) >= -1e-9: cut.append(q)
                        if (gap(q) > 1e-9 and gap(r) < -1e-9) or (gap(q) < -1e-9 and gap(r) > 1e-9):
                            t = gap(q)/(gap(q)-gap(r)); cut.append((q[0]+(r[0]-q[0])*t, q[1]+(r[1]-q[1])*t))
                    shape = cut
                    if not shape: break
                ids = []
                for psi, t in shape:
                    k = spot(psi, low+(high-low)*t)
                    if k not in ids: ids.append(k)
                if len(ids) > 2: polys.append((tuple(ids), (i//across + row) % 2))
        places = [(psi+lean(z), z) for psi, z in spots]
        def skin(out):
            verts = []
            for phi, z in places:
                r = along(waist, z) + .014*phi/124 + out; a = math.radians(middle+phi)
                verts.append((r*math.cos(a), r*math.sin(a), z))
            return verts
        front, back = skin(thick/2), skin(-thick/2)
        made = mesh(leaf, front, [f for f, _ in polys], 'steel')
        made.data.materials.append(materials['satin'])
        for f, (_, tone) in zip(made.data.polygons, polys): f.material_index = tone
        mesh(leaf+' inside', back, [f[::-1] for f, _ in polys], 'silver')
        # The cut edge, from the foot up over the tip and down the other side.
        rim = []
        for s in (1, -1):
            side = [k for k, (phi, z) in enumerate(places) if abs(phi-s*edge_at(places[k][1], levels, reach)) < 1e-3]
            rim.append(sorted(side, key=lambda k: places[k][1]))
        ring_ids = rim[0] + rim[1][::-1][1:]
        verts = [front[k] for k in ring_ids] + [back[k] for k in ring_ids]; m = len(ring_ids)
        mesh(leaf+' edge', verts, [(i, i+m, i+m+1, i+1) for i in range(m-1)], 'silver')


def edge_at(z, levels, reach):
    """Where a leaf's edge is at a height, on the straight pieces it is built from."""
    for low, high in zip(levels, levels[1:]):
        if z <= high + 1e-9:
            t = max(0, (z-low)/(high-low)); return reach(low)+(reach(high)-reach(low))*t


def folded_standard():
    # Two folded sheets fan apart in depth. Matching projected sections keep
    # the metal skins clear of one another from socket to tip.
    for name, side in [('Near standard',-1), ('Far standard',1)]:
        cols, rows = 40, 24
        def point(u,v):
            phase = math.tau*(1.18*u + .075*v)
            along = -1.12*u + .94*v + .075*u*math.sin(phase)
            fold = .36*(math.sin(phase)-math.sin(math.tau*.075*v))
            depth = fold + side*(.105 + .25*v + .17*u)
            height = 1.06*u + 1.32*v + .055*u*math.sin(phase)
            return Vector((along,depth,.67+height))
        # Raise the cloth slightly above the socket on a short exposed silver staff.
        staff_start = point(0,0) - (point(0,1)-point(0,0))*.10
        tube(name+' staff',[staff_start, point(0,1)],.026,'silver',caps=True)
        verts, faces, tiles = [], [], []
        for j in range(rows+1):
            for i in range(cols+1):
                verts.append(point(i/cols,j/rows))
        for j in range(rows):
            for i in range(cols):
                a = j*(cols+1)+i
                faces.append((a,a+1,a+cols+2,a+cols+1))
                tiles.append((i//10+j//6)%2)
        obj = mesh(name, verts, faces, 'silver')
        obj.data.materials.append(materials['graphite'])
        for poly, tile in zip(obj.data.polygons, tiles):
            poly.material_index = tile
        shell = obj.modifiers.new('Folded metal sheet', 'SOLIDIFY')
        shell.thickness = .018
        shell.offset = 0
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=shell.name)


def build(key):
    global collection
    collection=bpy.data.collections.new(key);bpy.context.scene.collection.children.link(collection)
    if key=='grassroots-win':
        plinth('Turned walnut base',.53,'wood','gold')
        cup('Gold club cup',0,.13,1,'gold')
    elif key=='grassroots-championship':
        box('Walnut foot',(0,0,.075),(2.75,1.00,.15),'wood',.05)
        box('Brass reveal',(0,0,.155),(2.66,.93,.035),'gold',.016)
        box('Walnut presentation deck',(0,0,.215),(2.61,.91,.115),'wood',.037)
        turning('Center riser',[(0,0),(.46,0),(.46,.04),(.415,.066),
                                (.402,.13),(.385,.145),(0,.145)],'wood',z=.27)
        cup('Championship cup',0,.41,1.18,'gold')
        for side in (-1,1):
            cup('Flanking goblet',side*.99,.27,.65,'gold',True,32)
    elif key=='challenger-win':
        plinth('Ebonized base',.62,'dark','silver')
        turning('Enamel and silver pedestal',
                [(0,.15),(.403,.15),(.434,.176),(.431,.213),(.403,.233),
                 (.342,.252),(.321,.279),(.314,.322,'blue'),(.314,.344),
                 (.286,.362),(.235,.44),(.214,.576),(.239,.603),
                 (.268,.616),(.268,.644),(.25,.658),(0,.658)],'silver')
        cup('Challenger silver cup',0,.658,1.075,'silver',handle_finish='gold')
    elif key=='challenger-championship':
        turning('Chromed drum and graphite socket',
                [(0,0),(.68,0),(.729,.018),(.742,.039),(.742,.066),
                 (.733,.079),(.712,.087),(.709,.099),(.709,.205,'silver'),
                 (.708,.217,'silver'),(.698,.230),(.693,.249),(.675,.258),
                 (.601,.258),(.585,.274),(.568,.302),(.415,.587),
                 (.403,.604),(.384,.612),(0,.612)],'graphite')
        folded_standard()
    elif key=='premier-win':
        plinth('Black lacquer foot',.70,'dark','gold')
        stem = [(0,.174),(.433,.174),(.464,.192),(.466,.231),
                 (.432,.257),(.36,.267),(.292,.318),(.238,.401),(.183,.557),
                 (.171,.672),(.179,.733),(.229,.768),(.246,.79),(.246,.822),
                 (.225,.843),(0,.843)]
        turning('Gilded pedestal',stem,'gold')
        wall = cup('Victory chalice',0,.842,1.13,'silver',False)
        cast_handles('Gilded flying handles',
                [((.267,.356),(.391,.360),(.54,.526),(.72,.851)),
                 ((.72,.851),(.908,1.195),(.999,1.639),(.925,1.905)),
                 ((.925,1.905),(.865,2.121),(.754,2.126),(.628,2.108))],
                 'gold',.049,.072,seats=(seat(stem[1:-1]), lambda h: 1.13*wall((h-.842)/1.13)) if PREVIEW else None)
    elif key.startswith('premier-regular'):
        wrapped_cup()
    else:
        turning('Black lacquer championship plinth',
                [(0,0),(.85,0),(.89,.014),(.905,.039),(.905,.068),(.89,.085),
                 (.866,.095),(.866,.116,'gold'),(.85,.126),(.836,.22),
                 (.815,.259),(.786,.28),(0,.28)],'dark')
        (turning if PREVIEW else lathe)('Broad silver championship chalice',[(0,.28),(.55,.28),(.53,.46),(.35,.75),(.30,1.03),(.4,1.4),(.61,1.9),(.84,2.45),(1.02,2.9),(1.02,3.03),(.96,3.03),(.95,2.9),(.77,2.45),(.55,1.92),(.32,1.42),(0,1.3)],'silver')
        ring('Wide polished rim',.99,3.03,'silver',.055)
        # Abstract flowing loops replace copyrighted/track-specific silhouettes.
        wall = [(1.03,.30),(1.40,.40),(1.90,.61),(2.45,.84),(2.90,1.02)]
        for j in range(7):
            pts=[]
            for i in range(96):
                a=math.tau*i/96;z=1.15+j*.255+.075*math.sin(3*a+j*.65)
                for (low, inner), (high, outer) in zip(wall,wall[1:]):
                    if low <= z <= high:
                        r = inner + (outer-inner)*(z-low)/(high-low) + .012
                        break
                pts.append((r*math.cos(a),r*math.sin(a),z))
            tube('Encircling championship loop %d'%j,pts,.035,'silver',True)
        ring('Gold champion collar',.457,.59,'gold',.027)
    return collection

def export(c):
    parts={};bpy.context.view_layer.update()
    for o in c.objects:
        data=o.data;data.calc_loop_triangles()
        for tri in data.loop_triangles:
            if PREVIEW and tri.area < 1e-8:
                continue
            mat=data.materials[tri.material_index].name;part=parts.setdefault(mat,{'positions':[],'normals':[]})
            poly=data.polygons[tri.polygon_index]
            for vi in tri.vertices:
                p=o.matrix_world @ data.vertices[vi].co
                n=data.vertices[vi].normal if poly.use_smooth else poly.normal
                part['positions'].extend(round(v,5) for v in (p.x,p.z,-p.y))
                part['normals'].extend(round(v,5) for v in (n.x,n.z,-n.y))
    compact=[]
    for mat,p in parts.items():
        pos=[];norm=[];indices=[];seen={}
        for i in range(0,len(p['positions']),3):
            vertex=tuple(p['positions'][i:i+3]+p['normals'][i:i+3])
            if vertex not in seen:
                seen[vertex]=len(pos)//3;pos.extend(vertex[:3]);norm.extend(vertex[3:])
            indices.append(seen[vertex])
        compact.append({'material':mat,'positions':pos,'normals':norm,'indices':indices})
    return compact

bank={}
for key in ['grassroots-win','grassroots-championship','challenger-win','challenger-championship','premier-win','premier-championship']+(['premier-regular'] if PREVIEW else []):
    bank[key]={'parts':export(build(key))}
    if key=='premier-regular':
        LIGHT=True;bank[key]['light']=export(build(key+' light'));LIGHT=False
        print(key,'light',sum(len(p['indices'])//3 for p in bank[key]['light']),'triangles')
    print(key, sum(len(p['indices'])//3 for p in bank[key]['parts']),'triangles')
if PREVIEW:
    (OUT/'trophies').mkdir(exist_ok=True)
    for key,model in bank.items():
        (OUT/'trophies'/f'{key}.js').write_text(f"// Generated by tools/build_trophies.py -- --preview; original Stock Car Empire geometry.\n(globalThis.SC_TROPHY_MODELS ||= {{}})['{key}'] = "+json.dumps(model,separators=(',',':'))+';\n',encoding='utf-8')
    sys.exit(0)
# Arrange the editable Blender collection as a lineup after exporting local meshes.
for i,c in enumerate([bpy.data.collections[k] for k in bank]):
    for o in c.objects:o.location.x+=(i-2.5)*3.3
bpy.context.scene.world=bpy.data.worlds.new('Trophy studio');bpy.context.scene.world.color=(.12,.12,.12)
# Open the editable lineup from the front, at the same elevation as the game viewer.
from mathutils import Euler
bpy.ops.object.select_all(action='DESELECT')
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_rotation = Euler((math.radians(80),0,0)).to_quaternion()
            space.region_3d.view_location = (0,0,1.4)
            space.region_3d.view_distance = 23
            space.region_3d.view_perspective = 'ORTHO'
            space.shading.color_type = 'MATERIAL'
            space.overlay.show_overlays = False
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'empire-trophies.blend'))
(OUT/'trophy-models.js').write_text('// Generated by tools/build_trophies.py; original Stock Car Empire geometry.\nconst SC_TROPHY_MODELS = '+json.dumps(bank,separators=(',',':'))+';\n',encoding='utf-8')
