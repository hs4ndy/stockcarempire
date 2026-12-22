// The rooms: what a baked room is made of, and the trophy room with its floors.
// Lighting is baked into each room file, so nothing here works out light or shadow.

// One filmic curve for the room and the cars, so both sit in the same light.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  /vec3 CustomToneMapping\( vec3 color \) \{\s*return color;\s*\}/,
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    color = clamp( ( color * ( 2.51 * color + 0.03 ) ) / ( color * ( 2.43 * color + 0.59 ) + 0.14 ), 0.0, 1.0 );
    float shade = 1.0 - smoothstep( 0.0, 0.5, dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) );
    return color * mix( vec3( 1.0 ), vec3( 0.93, 0.99, 1.07 ), shade );
  }`);

const SHOP_VERTEX = `
attribute vec2 light;
attribute vec3 tone;
attribute vec3 dir;
attribute vec2 map;
varying vec2 vLight;
varying vec3 vTone;
varying vec3 vDir;
varying vec2 vMap;
varying vec3 vWorld;
#ifdef DOOR
uniform vec4 door;
uniform float lift;
vec2 track( float s ) {
  #ifdef STRAIGHT
    return vec2( s, 0.0 );
  #endif
  float over = s - door.y, r = 0.32, quarter = r * 1.5708;
  if ( over <= 0.0 ) return vec2( s, 0.0 );
  if ( over < quarter ) return vec2( door.y + r * sin( over / r ), r * ( 1.0 - cos( over / r ) ) );
  return vec2( door.y + r, r + over - quarter );
}
#endif
void main() {
  vec4 spot = modelMatrix * vec4( position, 1.0 );
  #ifdef DOOR
    float height = door.y / door.z;
    float row = clamp( floor( position.y / height + 0.001 ), 0.0, door.z - 1.0 );
    vec2 low = track( row * height + lift ), high = track( ( row + 1.0 ) * height + lift );
    vec2 along = normalize( high - low );
    float depth = spot.z - door.w;
    vec2 at = mix( low, high, position.y / height - row ) + vec2( - along.y, along.x ) * depth;
    spot.y = at.x;
    spot.z = door.w + at.y;
  #endif
  vLight = light;
  vTone = tone;
  vDir = dir;
  vMap = map;
  vWorld = spot.xyz;
  gl_Position = projectionMatrix * viewMatrix * spot;
}`;

const SHOP_FRAGMENT = `
uniform sampler2D lightMap;
uniform sampler2D spillMap;
uniform sampler2D detail;
uniform sampler2D print;
uniform samplerCube env;
uniform vec3 envAt;
uniform vec3 boxMin;
uniform vec3 boxMax;
uniform vec3 team;
uniform float lightRange;
uniform float spillRange;
uniform float spill;
uniform float power;
uniform float gloss;
uniform float blur;
uniform float detailScale;
uniform float detailDepth;
uniform vec2 front;
varying vec2 vLight;
varying vec3 vTone;
varying vec3 vDir;
varying vec2 vMap;
varying vec3 vWorld;

// Shop lights come on from the left wall to the last bay.
float lit() {
  float on = smoothstep( front.x, front.x - 1.4, vWorld.x );
  return on * mix( 1.0, front.y, smoothstep( front.x - 5.5, front.x - 4.4, vWorld.x ) );
}

void main() {
  vec3 color = vTone;
  float alpha = 1.0;
  #ifdef TEAM
    color = team;
  #endif
  #ifdef PRINT
    vec4 ink = texture2D( print, vMap );
    color = pow( ink.rgb, vec3( 2.2 ) );
    alpha = ink.a;
  #endif
  #ifdef DETAIL
    vec3 facing = abs( vDir );
    vec2 at = facing.y > 0.6 ? vWorld.xz : facing.x > 0.6 ? vWorld.zy : vWorld.xy;
    float grit = mix( 0.83, texture2D( detail, at * detailScale ).r, detailDepth );
    color *= grit * grit * 1.45;
  #endif
  #ifdef GLOW
    color *= power * lit();
  #else
    vec3 received = pow( texture2D( lightMap, vLight ).rgb, vec3( 2.2 ) ) * lightRange * lit();
    received += pow( texture2D( spillMap, vLight ).rgb, vec3( 2.2 ) ) * spillRange * spill;
    #ifdef TEAM
      received /= 1.0 + max( received.r - 0.9, 0.0 ) * 0.7;
    #endif
    color *= received;
  #endif
  #ifdef GLOSS
    vec3 look = normalize( vWorld - cameraPosition );
    vec3 side = normalize( vDir );
    vec3 bounce = reflect( look, side ) + 0.00001;
    vec3 reach = max( ( boxMax - vWorld ) / bounce, ( boxMin - vWorld ) / bounce );
    vec3 toward = vWorld + bounce * min( min( reach.x, reach.y ), reach.z ) - envAt;
    float edge = pow( 1.0 - clamp( dot( - look, side ), 0.0, 1.0 ), 4.0 );
    float shine = gloss + ( 1.0 - gloss ) * edge * GLOSS;
    #ifdef DETAIL
      shine *= mix( 0.35, 1.2, grit );
    #endif
    color += textureCube( env, toward, blur ).rgb * shine;
    #ifdef MIRROR
      alpha = 1.0 - clamp( shine * 1.6, 0.0, 0.55 );
      color /= max( alpha, 0.4 );
    #endif
  #endif
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
}`;

const shopEase = t => t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
const shopSmooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// The frosted checks on the regular season trophy: silver, but dull.
const SATIN = 0xd6dbe0;
const shopLinear = hex => new THREE.Color(hex).convertSRGBToLinear();

function shopBytes(text) {
  const raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

// Room geometry is stored as steps from the row before, which downloads far smaller.
function shopSteps(list, size) {
  for (let i = size; i < list.length; i++) list[i] += list[i - size];
  return list;
}

function shopTexture(url, options = {}) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = async () => {
      // Unpacked away from the page where the browser can, so a big picture does not stop it.
      const ready = window.createImageBitmap && await createImageBitmap(image, {imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'}).catch(() => null);
      const texture = new THREE.Texture(ready || image);
      Object.assign(texture, {minFilter: THREE.LinearFilter, generateMipmaps: false, flipY: !ready}, options);
      if (ready) texture.addEventListener('dispose', () => ready.close());
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = reject;
    image.src = url;
  });
}

// ── One baked room ───────────────────────────────────────
// The shop, the trophy room and the paint booth each keep their own scene, light and reflections.
class BakedRoom {
  static async load(stage, name) {
    const data = SC_SHOPS[name], [light, spill] = await Promise.all([shopTexture(data.light), data.spill && shopTexture(data.spill)]);
    return new this(stage, data, light, spill);
  }

  constructor(stage, data, light, spill) {
    const [x0, x1, zf, zb, h] = data.size, value = v => ({value: v}), vector = (...v) => value(new THREE.Vector3(...v));
    Object.assign(this, {stage, data, kit: stage.kit, scene: new THREE.Scene(), group: new THREE.Group(), prints: {}, sections: [], lift: value(0), parts: {}});
    this.shared = {
      env: value(null), envAt: vector(...this.heart()), boxMin: vector(x0, 0, zf), boxMax: vector(x1, data.look?.top || h, zb), team: value(new THREE.Color()),
      lightMap: value(light), spillMap: value(spill || null), lightRange: value(data.lightRange * (data.exposure || 1)), spillRange: value(data.spillRange || 0), spill: value(0),
      front: value(new THREE.Vector2(99, 1)),
    };
    const tones = data.palette.map(shopLinear);
    for (const [name, raw] of Object.entries(data.groups)) {
      const mesh = this.mesh(name, raw, tones), part = this.parted ? name.split('-')[1] || 'room' : 'room';
      (this.parts[part] ||= []).push(mesh);
      this.group.add(mesh);
    }
    if (data.anchors.glows) this.group.add(this.glows(data.anchors.glows));
    this.scene.add(this.group);
    this.lightCars();
  }

  // Where the one picture used for reflections is taken from.
  heart() {
    const {size: [x0, x1, zf, zb], bays} = this.data;
    return bays ? [(x0 + bays.at(-1)) / 2, 1.5, .4] : [(x0 + x1) / 2, 1.5, (zf + zb) / 2];
  }

  mesh(group, raw, tones) {
    const base = group.replace(/(0|-.*)$/, ''), geometry = new THREE.BufferGeometry();
    const put = (key, array, size) => geometry.setAttribute(key, new THREE.BufferAttribute(array, size));
    put('position', Float32Array.from(shopSteps(new Int16Array(shopBytes(raw.p)), 3), v => v / 1000), 3);
    if (raw.l) put('light', Float32Array.from(shopSteps(new Uint16Array(shopBytes(raw.l)), 2), v => v / 65535), 2);
    if (raw.d) put('dir', Float32Array.from(new Int8Array(shopBytes(raw.d)), v => v / 127), 3);
    const tone = new Float32Array(raw.n * 3), picks = new Uint8Array(shopBytes(raw.c));
    picks.forEach((pick, i) => tones[pick].toArray(tone, i * 3));
    put('tone', tone, 3);
    if (raw.t) {
      // Cells sit four to a row in one shared picture per kind of sign.
      const map = new Float32Array(shopBytes(raw.t)), cells = Math.floor(Math.max(...map.filter((_, i) => i % 2 === 0))) + 1;
      const columns = Math.min(4, cells), rows = Math.ceil(cells / columns);
      for (let i = 0; i < map.length; i += 2) {
        const cell = Math.floor(map[i]), u = map[i] - cell;
        map[i] = (cell % columns + u) / columns;
        map[i + 1] = 1 - (Math.floor(cell / columns) + 1 - map[i + 1]) / rows;
      }
      put('map', map, 2);
      this.prints[base] = {cells, columns, rows, texture: {value: null}};
    }
    geometry.setIndex(new THREE.BufferAttribute(shopSteps(raw.wide ? new Uint32Array(shopBytes(raw.i)) : new Uint16Array(shopBytes(raw.i)), 1), 1));
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, this.material(group, base));
    mesh.name = group;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = base === 'floor' ? 1 : this.prints[base] ? 3 : 0;
    mesh.frustumCulled = false;
    if (!group.endsWith('0')) this.sections.push(mesh);
    return mesh;
  }

  material(group, base) {
    const look = this.data.look || {}, defines = {}, {door, bays} = this.data, mirror = base === 'floor' && !look.solid;
    const own = {power: {value: 1}, gloss: {value: 0}, blur: {value: 1}, detail: {value: null}, detailScale: {value: 1}, detailDepth: {value: base === 'floor' ? look.floorDetail ?? 1 : 1}, print: {value: null},
      door: {value: door ? new THREE.Vector4(bays[0], door.h, door.sections, door.z) : new THREE.Vector4()}, lift: this.lift};
    const detail = {floor: ['concrete', 1 / 3], block: ['block', 1 / .8], wood: ['wood', 1 / .9]}[base];
    if (detail && !(look.plain || []).includes(base)) {
      defines.DETAIL = 1;
      own.detail.value = this.kit[detail[0]];
      own.detailScale.value = detail[1];
    }
    if (base.startsWith('team')) defines.TEAM = 1;
    if (['emit', 'doorglass', 'screen', 'board', 'lightbox', ...(look.lit || [])].includes(base)) {
      defines.GLOW = 1;
      own.power.value = {emit: 3.4, doorglass: .62, lightbox: .9, board: 1}[base] || .85;
    }
    if (this.prints[base]) {
      defines.PRINT = 1;
      own.print = this.prints[base].texture;
    }
    if (group.endsWith('0')) defines.DOOR = 1;
    if (door?.straight) defines.STRAIGHT = 1;
    const shine = {gloss: [.05, 1.5, '0.55'], teamgloss: [.06, 1, '0.6'], floor: [look.floorGloss ?? .02, look.floorBlur ?? 3.2, (look.floorEdge ?? .30).toFixed(2)]}[base];
    if (shine) {
      defines.GLOSS = shine[2];
      own.gloss.value = shine[0];
      own.blur.value = shine[1];
      if (mirror) defines.MIRROR = 1;
    }
    return new THREE.ShaderMaterial({vertexShader: SHOP_VERTEX, fragmentShader: SHOP_FRAGMENT, defines, uniforms: {...this.shared, ...own},
      transparent: mirror || base === 'print', depthWrite: base !== 'print', polygonOffset: base === 'print' || base.endsWith('mark'), polygonOffsetFactor: -1, polygonOffsetUnits: -2});
  }

  // Soft halos around lamps. One draw call for all of them.
  glows(list) {
    const at = [], corner = [], tone = [], index = [];
    list.forEach((g, i) => {
      const c = shopLinear(g.c).multiplyScalar(g.a);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(...g.p); corner.push(u, v, g.w / 2, g.h / 2); tone.push(c.r, c.g, c.b); }
      index.push(...[0, 1, 2, 0, 2, 3].map(k => k + i * 4));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 4));
    geometry.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {front: this.shared.front},
      vertexShader: `attribute vec4 corner; attribute vec3 tone; varying vec2 vAt; varying vec3 vTone; uniform vec2 front;
        void main() { vAt = corner.xy; vTone = tone * smoothstep( front.x, front.x - 1.4, position.x ) * front.y;
          vec4 p = viewMatrix * vec4( position, 1.0 ); p.xy += corner.xy * corner.zw; p.z += 0.1; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vAt; varying vec3 vTone;
        void main() { float d = clamp( 1.0 - length( vAt ), 0.0, 1.0 ); gl_FragColor = vec4( vTone * d * d * d, 1.0 ); }`}));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.name = 'glows';
    return mesh;
  }

  lightCars() {
    const L = {sky: '#fff0da', ground: '#3b3833', fill: .62, key: '#fff3e0', keyPower: .85, rim: '#7fa6de', rimPower: .35, ...this.data.look?.car};
    const over = new THREE.HemisphereLight(shopLinear(L.sky), shopLinear(L.ground), L.fill);
    const key = new THREE.DirectionalLight(shopLinear(L.key), L.keyPower), rim = new THREE.DirectionalLight(shopLinear(L.rim), L.rimPower);
    key.position.set(-.8, 4, 1.6);
    rim.position.set(.6, 1.3, -4);
    this.lampPower = [over, key, rim].map(l => [l, l.intensity]);
    this.scene.add(over, key, rim);
  }

  // One picture of the finished room, reused for every shiny surface. It is taken four times as sharp and then
  // shrunk, so a thin light far away stays one line in the floor instead of breaking into dashes.
  capture() {
    const {renderer, quality} = this.stage, {shared} = this, mapping = renderer.toneMapping, blank = new THREE.WebGLCubeRenderTarget(4);
    const size = quality === 'high' ? 256 : 128, kind = {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      type: renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType};
    this.shine?.dispose();
    this.shine = new THREE.WebGLCubeRenderTarget(size, kind);
    const sharp = new THREE.WebGLCubeRenderTarget(size * 4, kind), eye = new THREE.CubeCamera(.1, 60, sharp), clear = renderer.autoClear;
    eye.position.copy(shared.envAt.value);
    for (const mesh of this.sections) mesh.visible = !mesh.userData.off;
    shared.env.value = blank.texture;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = true;
    eye.update(renderer, this.scene);
    const shell = new THREE.Scene(), shrink = new THREE.ShaderMaterial({side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: {sharp: {value: sharp.texture}},
      vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform samplerCube sharp; varying vec3 way; void main() { gl_FragColor = textureCube( sharp, way ); }'});
    shell.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), shrink));
    new THREE.CubeCamera(.1, 60, this.shine).update(renderer, shell);
    shell.children[0].geometry.dispose();
    shrink.dispose();
    sharp.dispose();
    renderer.autoClear = clear;
    renderer.toneMapping = mapping;
    shared.env.value = this.shine.texture;
    blank.dispose();
  }

  // Sections of the room behind the camera are skipped.
  cull(camera) {
    const sight = this.stage.sight ||= new THREE.Frustum();
    sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const mesh of this.sections) mesh.visible = !mesh.userData.off && sight.intersectsBox(mesh.geometry.boundingBox);
  }

  paint(camera) {
    this.cull(camera);
    this.stage.renderer.render(this.scene, camera);
  }

  dispose() {
    this.group.traverse(m => {
      if (!m.isMesh) return;
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    });
    for (const print of Object.values(this.prints)) print.texture.value?.dispose();
    this.shared.lightMap.value?.dispose();
    this.shared.spillMap.value?.dispose();
    this.shine?.dispose();
  }
}

// ── The trophy room ──────────────────────────────────────
// One half-round room is modeled. Every floor below is the same room drawn again, with its own trophies.
// The floors themselves never move: to draw one, the camera is lifted by however far down it is.
const CUP_VERTEX = `
attribute vec3 tone; attribute float metal;
uniform vec3 wall;
varying vec3 vTone; varying vec3 vSide; varying vec3 vWorld; varying vec3 vWall; varying float vMetal;
void main() {
  #ifdef USE_INSTANCING
    mat4 at = modelMatrix * instanceMatrix;
    vWall = normalize( mat3( at ) * vec3( 0.0, 0.0, 1.0 ) );
  #else
    mat4 at = modelMatrix;
    vWall = wall;
  #endif
  vec4 p = at * vec4( position, 1.0 );
  vTone = tone; vMetal = metal; vSide = mat3( at ) * normal; vWorld = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const CUP_FRAGMENT = `
uniform samplerCube env; uniform vec3 envAt; uniform vec3 boxMin; uniform vec3 boxMax; uniform float dim;
varying vec3 vTone; varying vec3 vSide; varying vec3 vWorld; varying vec3 vWall; varying float vMetal;
void main() {
  vec3 look = normalize( vWorld - cameraPosition ), side = normalize( vSide ), bounce = reflect( look, side ) + 0.00001;
  vec3 reach = max( ( boxMax - vWorld ) / bounce, ( boxMin - vWorld ) / bounce );
  vec3 toward = vWorld + bounce * min( min( reach.x, reach.y ), reach.z ) - envAt;
  float edge = pow( 1.0 - clamp( dot( - look, side ), 0.0, 1.0 ), 4.0 );
  vec3 lamp = normalize( vWall * 0.55 + vec3( 0.0, 1.0, 0.0 ) ), along = cross( vWall, vec3( 0.0, 1.0, 0.0 ) );
  float lit = max( dot( side, lamp ), 0.0 );
  // Two soft boxes either side of the shelf, the way a trophy is photographed.
  float box = smoothstep( 0.62, 0.90, dot( bounce, normalize( vWall * 0.7 + along + vec3( 0.0, 0.35, 0.0 ) ) ) ) + 0.6 * smoothstep( 0.72, 0.95, dot( bounce, normalize( vWall * 0.8 - along + vec3( 0.0, 0.15, 0.0 ) ) ) );
  box += 1.4 * smoothstep( 0.86, 0.97, dot( bounce, lamp ) );
  vec3 metal = vTone * ( textureCube( env, toward, 2.0 ).rgb * 1.5 + 0.055 + 0.16 * lit + 1.15 * box ) + edge * 0.05;
  vec3 matte = vTone * ( 0.12 + 0.95 * lit ) + textureCube( env, toward, 2.5 ).rgb * ( 0.04 + 0.3 * edge ) + 0.03 * box;
  gl_FragColor = vec4( mix( matte, metal, vMetal ) * dim, 1.0 );
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

class TrophyRoom extends BakedRoom {
  constructor(...args) {
    super(...args);
    // The one you pick keeps its light while the rest of the shelves step back.
    const metal = () => new THREE.ShaderMaterial({uniforms: {...this.shared, wall: {value: new THREE.Vector3(0, 0, 1)}, dim: {value: 1}}, vertexShader: CUP_VERTEX, fragmentShader: CUP_FRAGMENT});
    this.cupMaterial = metal();
    this.starMaterial = metal();
    this.litMaterial = metal();
    this.litMaterial.uniforms.dim.value = 1.5;
    this.shadeMaterial = new THREE.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec2 corner; varying vec2 vAt; void main() { vAt = corner; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, 0.72 * smoothstep( 1.0, 0.42, length( vAt ) ) ); }'});
    this.spots = this.data.anchors.trophies;
    this.keys = [];
    this.places = [];
    this.over = -1;
    this.shelves = new Map();
    this.shapes = {};
    this.show(0);
    this.capture();
  }

  get parted() { return true; }
  heart() { const [x, z] = this.data.plan.center; return [x, 1.5, z]; }
  get floors() { return 1 + Math.max(0, ...this.places.map(x => x.floor)); }
  floorOf(i) { return this.places[i].floor; }

  // Where a trophy stands on its own floor, which way it faces and how big it is.
  standOf(i) {
    const {shelf, at, wide} = this.places[i], a = this.spots[shelf * 4 + at], size = this.sizeOf(this.keys[i]);
    if (!wide) return {...a, ...size};
    // One that takes two places stands in the middle of them, on the same curve.
    const b = this.spots[shelf * 4 + at + 1], [cx, cz] = this.data.plan.center, r = Math.hypot(a.p[0] - cx, a.p[2] - cz), x = a.n[0] + b.n[0], z = a.n[2] + b.n[2], l = Math.hypot(x, z), n = [x / l, 0, z / l];
    return {p: [cx - n[0] * r, a.p[1], cz - n[2] * r], n, ...size};
  }

  // The same, counting floors down from the top.
  spotOf(i) {
    const spot = this.standOf(i);
    return {...spot, p: [spot.p[0], spot.p[1] - this.floorOf(i) * this.data.plan.floor, spot.p[2]]};
  }

  // Championship trophies stand taller, and the regular season one is 70% of that. None is wider than the places it takes.
  sizeOf(key) {
    const {w, h} = this.measure(key), k = Math.min((key.endsWith('championship') ? .67 : key === 'premier-regular' ? .67 * .7 : .48) / h, (WIDE_CUPS.includes(key) ? 1.12 : .58) / w);
    return {k, w: w * k, h: h * k};
  }

  measure(key) {
    const sizes = this.sizes ||= {};
    if (!sizes[key]) {
      const shape = this.shape(key);
      shape.computeBoundingBox();
      const {min, max} = shape.boundingBox;
      sizes[key] = {w: 2 * Math.max(max.x, -min.x, max.z, -min.z), h: max.y};
    }
    return sizes[key];
  }

  // Trophies take the shelves in the order they were won, from the middle case outward.
  fill(keys) {
    if (keys.join() === this.keys.join()) return;
    this.empty();
    this.keys = keys;
    this.places = shelve(keys);
  }

  empty() {
    for (const shelf of this.shelves.values()) { this.scene.remove(shelf); shelf.children.at(-1).geometry.dispose(); }
    this.shelves.clear();
    this.pick(-1);
    this.light(-1);
  }

  // The trophy you pick swaps to the full model, which can be turned.
  pick(i) {
    if (this.star) { this.scene.remove(this.star); this.star = null; }
    this.light(-1);
    const was = this.picked;
    this.picked = i;
    for (const k of [was, i]) if (k >= 0) this.dropShelf(this.floorOf(k));
    if (!(i >= 0) || !this.keys[i]) return;
    const {p, n, k} = this.standOf(i), key = this.keys[i];
    this.star = new THREE.Mesh(this.shape(key, true), this.starMaterial);
    this.starMaterial.uniforms.wall.value.fromArray(n);
    this.star.position.fromArray(p);
    this.star.rotation.y = this.rest = Math.atan2(n[0], n[2]);
    this.star.scale.setScalar(k);
    this.scene.add(this.star);
  }

  // The trophy under the pointer shines a little brighter.
  light(i) {
    if (this.halo) { this.scene.remove(this.halo); this.halo = null; }
    this.over = i;
    if (!(i >= 0) || i === this.picked) return;
    const {p, n, k} = this.standOf(i);
    this.halo = new THREE.Mesh(this.shape(this.keys[i]), this.litMaterial);
    this.litMaterial.uniforms.wall.value.fromArray(n);
    this.halo.position.fromArray(p);
    this.halo.rotation.y = Math.atan2(n[0], n[2]);
    this.halo.scale.setScalar(k * 1.035);
    this.scene.add(this.halo);
  }

  // Which trophy a line from the camera meets first.
  hit(ray, floor) {
    const box = new THREE.Box3(), at = new THREE.Vector3();
    let best = -1, near = Infinity;
    this.places.forEach((x, i) => {
      if (x.floor !== floor) return;
      const {p, w, h} = this.spotOf(i), half = w * .42;
      box.min.set(p[0] - half, p[1], p[2] - half);
      box.max.set(p[0] + half, p[1] + h, p[2] + half);
      const far = ray.intersectBox(box, at) ? at.distanceTo(ray.origin) : Infinity;
      if (far < near) { near = far; best = i; }
    });
    return best;
  }

  dropShelf(floor) {
    const shelf = this.shelves.get(floor);
    if (!shelf) return;
    this.scene.remove(shelf);
    shelf.children.at(-1).geometry.dispose();
    this.shelves.delete(floor);
  }

  // All of one floor's trophies: one draw call for each kind, and one for their shadows.
  shelf(floor) {
    if (this.shelves.has(floor)) return this.shelves.get(floor);
    const group = new THREE.Group(), kinds = {}, at = [], corner = [], index = [];
    this.keys.forEach((key, i) => {
      if (this.floorOf(i) !== floor) return;
      const stand = this.standOf(i), {p, h} = stand, r = h * .40, base = at.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(p[0] + u * r, p[1] + .002, p[2] + v * r); corner.push(u, v); }
      index.push(...[0, 2, 1, 0, 3, 2].map(k => k + base));
      if (i !== this.picked) (kinds[key] ||= []).push(stand);
    });
    const spot = new THREE.Object3D();
    for (const [key, list] of Object.entries(kinds)) {
      const mesh = new THREE.InstancedMesh(this.shape(key), this.cupMaterial, list.length);
      list.forEach(({p, n, k}, i) => {
        spot.position.fromArray(p);
        spot.rotation.y = Math.atan2(n[0], n[2]);
        spot.scale.setScalar(k);
        spot.updateMatrix();
        mesh.setMatrixAt(i, spot.matrix);
      });
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    const shade = new THREE.Mesh(new THREE.BufferGeometry(), this.shadeMaterial);
    shade.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shade.geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    shade.geometry.setIndex(index);
    shade.renderOrder = 2;
    shade.frustumCulled = false;
    group.add(shade);
    this.scene.add(group);
    this.shelves.set(floor, group);
    return group;
  }

  shape(key, full) {
    const real = full && typeof SC_TROPHY_MODELS !== 'undefined' && SC_TROPHY_MODELS[key], name = key + (real ? ' full' : '');
    if (this.shapes[name]) return this.shapes[name];
    const tones = {gold: 0xd9ad52, silver: 0xcbd3dc, dark: 0x20252c, wood: 0x38251d, blue: 0x286397, graphite: 0x414448, satin: SATIN, steel: 0x6a727b};
    const parts = real ? real.parts.map(p => ({p: p.positions, d: p.normals, i: p.indices, c: tones[p.material]}))
      : SC_SHOP_KIT.trophies[key].parts.map(p => ({p: Float32Array.from(new Int16Array(shopBytes(p.p)), v => v / 1000), d: Float32Array.from(new Int8Array(shopBytes(p.d)), v => v / 127), i: new Uint16Array(shopBytes(p.i)), c: p.c}));
    const position = [], normal = [], tone = [], metal = [], index = [];
    for (const part of parts) {
      const base = position.length / 3, c = shopLinear(part.c), shiny = new THREE.Color(part.c).getHex() === SATIN ? .22 : Math.max(c.r, c.g, c.b) > .12 ? 1 : 0;
      for (let i = 0; i < part.p.length; i += 3) {
        position.push(part.p[i], part.p[i + 1], part.p[i + 2]);
        normal.push(part.d[i], part.d[i + 1], part.d[i + 2]);
        tone.push(c.r, c.g, c.b);
        metal.push(shiny);
      }
      for (const k of part.i) index.push(base + k);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['tone', tone, 3], ['metal', metal, 1]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    geometry.setIndex(index);
    return this.shapes[name] = geometry;
  }

  // The top floor has the door and a ceiling. A floor with another below it has the stairwell instead of a bench.
  show(floor) {
    const top = floor === 0, last = floor === this.floors - 1;
    const on = {room: true, decal: true, seal: !top, lid: top, stairs: !top, rail: !last, cap: last, seat: last && top};
    for (const [part, meshes] of Object.entries(this.parts)) for (const mesh of meshes) mesh.userData.off = !on[part];
    for (const [k, shelf] of this.shelves) shelf.visible = k === floor;
    if (this.star) this.star.visible = this.floorOf(this.picked) === floor;
    if (this.halo) this.halo.visible = this.floorOf(this.over) === floor;
  }

  // At most two floors are ever drawn: the one you are on and the one through the stairwell.
  paint(camera) {
    const {renderer} = this.stage, {floor: deep} = this.data.plan, y = camera.position.y, here = clamp(Math.ceil(-y / deep), 0, this.floors - 1), up = y + here * deep;
    const list = [here];
    if (here && up > 2.1) list.push(here - 1); else if (here + 1 < this.floors) list.push(here + 1);
    list.forEach((floor, i) => {
      if (this.keys.length) this.shelf(floor);
      this.show(floor);
      camera.position.y = y + floor * deep;
      camera.updateMatrixWorld();
      this.cull(camera);
      if (i) renderer.autoClear = false;
      renderer.render(this.scene, camera);
    });
    renderer.autoClear = true;
    camera.position.y = y;
    camera.updateMatrixWorld();
  }

  dispose() {
    this.empty();
    super.dispose();
    for (const shape of Object.values(this.shapes)) shape.dispose();
    this.cupMaterial.dispose();
    this.starMaterial.dispose();
    this.litMaterial.dispose();
    this.shadeMaterial.dispose();
  }
}

// ── The showroom ─────────────────────────────────────────
// A dark room for the one trophy you want to look at. It borrows the trophy room's reflections,
// so there is nothing to download.
class ShowRoom {
  constructor(stage, home) {
    const {shared} = home, [x, z] = home.data.plan.center;
    Object.assign(this, {stage, home, shared, shine: home.shine, data: {look: {}}, scene: new THREE.Scene(), at: [x, 1, z]});
    const metal = dim => new THREE.ShaderMaterial({uniforms: {...shared, wall: {value: new THREE.Vector3(0, 0, 1)}, dim: {value: dim}}, vertexShader: CUP_VERTEX, fragmentShader: CUP_FRAGMENT});
    this.material = metal(1.15);
    this.below = metal(.5);
    const plain = (body, options) => new THREE.ShaderMaterial({transparent: true, depthWrite: false, vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `varying vec2 vAt; void main() { float d = length( vAt ); ${body} gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0; }`, ...options});
    // A polished black floor with a pool of light, and a faint glow on the wall behind.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), plain('float pool = 1.0 - smoothstep( 0.02, 0.62, d ); gl_FragColor = vec4( vec3( 0.125, 0.108, 0.092 ) * pool * pool + 0.008, mix( 1.0, 0.86, pool ) );'));
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(13, 8), plain('float glow = ( 1.0 - smoothstep( 0.0, 1.0, d ) ) * smoothstep( -0.16, 0.5, vAt.y ) * 1.3; gl_FragColor = vec4( vec3( 0.105, 0.098, 0.094 ) * glow * glow + 0.008, 1.0 );'));
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), plain('gl_FragColor = vec4( 0.0, 0.0, 0.0, 0.8 * smoothstep( 1.0, 0.35, d ) );'));
    floor.rotation.x = this.shade.rotation.x = -Math.PI / 2;
    floor.position.set(x, 1, z);
    wall.position.set(x, 1.7, z - 4);
    this.shade.position.set(x, 1.002, z);
    wall.renderOrder = -1;
    floor.renderOrder = 2;
    this.shade.renderOrder = 3;
    this.props = [floor, wall, this.shade];
    this.scene.add(...this.props);
  }

  // The trophy, and itself upside down in the floor.
  fill(key) {
    const shape = this.home.shape(key, true), {w, h} = this.home.measure(key), k = Math.min(1 / h, 1.35 / w);
    if (this.star?.geometry === shape) return;
    this.empty();
    this.star = new THREE.Mesh(shape, this.material);
    this.twin = new THREE.Mesh(shape, this.below);
    for (const m of [this.star, this.twin]) { m.position.fromArray(this.at); m.scale.setScalar(k); }
    this.twin.scale.y = -k;
    this.shade.scale.setScalar(Math.min(.8, w * k * .95));
    this.scene.add(this.star, this.twin);
  }

  face(angle) { for (const m of [this.star, this.twin]) if (m) m.rotation.y = angle; }
  empty() { if (this.star) this.scene.remove(this.star, this.twin); this.star = this.twin = null; }
  paint(camera) { this.stage.renderer.render(this.scene, camera); }

  dispose() {
    this.empty();
    for (const m of this.props) { m.geometry.dispose(); m.material.dispose(); }
    this.material.dispose();
    this.below.dispose();
  }
}
