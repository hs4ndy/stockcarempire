// The 3D race shop: room, cars, camera and the things you can point at.
// Lighting is baked into each shop file, and a frame is drawn only when something changes.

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
uniform vec3 focusAt;
uniform vec3 focusSize;
uniform float focus;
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
    vec3 away = ( vWorld - focusAt ) / focusSize;
    received *= 1.0 + focus * ( 1.0 - smoothstep( 0.35, 1.25, dot( away, away ) ) );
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

const CAR_POLISH = `
#ifdef USE_ENVMAP
  vec3 polishLook = normalize( vWorldPosition - cameraPosition );
  vec3 polishSide = inverseTransformDirection( normal, viewMatrix );
  vec3 polishBounce = reflect( polishLook, polishSide ) + 0.00001;
  vec3 polishReach = max( ( shopMax - vWorldPosition ) / polishBounce, ( shopMin - vWorldPosition ) / polishBounce );
  vec3 polishToward = vWorldPosition + polishBounce * min( min( polishReach.x, polishReach.y ), polishReach.z ) - shopAt;
  float polishEdge = pow( 1.0 - clamp( dot( - polishLook, polishSide ), 0.0, 1.0 ), 4.0 );
  outgoingLight += min( textureCube( envMap, polishToward, polishBlur ).rgb, vec3( 5.0 ) ) * ( reflectivity + ( 1.0 - reflectivity ) * polishEdge * 0.65 );
#endif`;

const TAIL_OFF = new THREE.Color(.16, .006, .012), TAIL_ON = new THREE.Color(1.9, .05, .07);
const shopEase = t => t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
const shopSmooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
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
    image.onload = () => {
      const texture = new THREE.Texture(image);
      Object.assign(texture, {minFilter: THREE.LinearFilter, generateMipmaps: false}, options);
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = reject;
    image.src = url;
  });
}

class ShopScene {
  constructor(container, {onFrame} = {}) {
    this.container = container;
    this.onFrame = onFrame;
    this.renderer = new THREE.WebGLRenderer({antialias: true, alpha: false, powerPreference: 'low-power'});
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.setClearColor(0x050608, 1);
    this.renderer.info.autoReset = true;
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('aria-hidden', 'true');
    container.append(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, .08, 80);
    this.quality = 'high';
    this.still = false;
    this.parallax = {x: 0, y: 0, tx: 0, ty: 0};
    this.motions = new Map();
    this.frames = 0;
    this.cars = [];
    this.targets = [];
    this.pose = {eye: new THREE.Vector3(0, 1.6, 5), at: new THREE.Vector3(), fov: 40, shift: 0, rise: 0};
    this.shared = {
      env: {value: null}, envAt: {value: new THREE.Vector3()}, boxMin: {value: new THREE.Vector3()}, boxMax: {value: new THREE.Vector3()},
      team: {value: new THREE.Color()}, focusAt: {value: new THREE.Vector3()}, focusSize: {value: new THREE.Vector3(1, 1, 1)}, focus: {value: 0},
      lightMap: {value: null}, spillMap: {value: null}, lightRange: {value: 1}, spillRange: {value: 1}, spill: {value: 0}, front: {value: new THREE.Vector2(99, 1)},
    };
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(container);
    this.draw = this.draw.bind(this);
  }

  // ── Loading ──────────────────────────────────────────────
  async load(name) {
    const data = SC_SHOPS[name], kit = SC_SHOP_KIT;
    const repeat = {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4};
    this.kit ||= await Promise.all([shopTexture(kit.textures.concrete, repeat), shopTexture(kit.textures.block, repeat), shopTexture(kit.textures.wood, repeat),
      shopTexture(kit.shadows.stock), shopTexture(kit.shadows.gen7)]).then(([concrete, block, wood, stock, gen7]) => ({concrete, block, wood, stock, gen7}));
    const [light, spill] = await Promise.all([shopTexture(data.light), shopTexture(data.spill)]);
    this.clearRoom();
    this.name = name;
    this.data = data;
    const [x0, x1, zf, zb, h] = data.size, S = this.shared;
    S.lightMap.value = light;
    S.spillMap.value = spill;
    S.lightRange.value = data.lightRange * (data.exposure || 1);
    S.spillRange.value = data.spillRange;
    S.boxMin.value.set(x0, 0, zf);
    S.boxMax.value.set(x1, data.look?.top || h, zb);
    S.envAt.value.set((x0 + data.bays.at(-1)) / 2, 1.5, .4);
    this.prints = {};
    this.sections = [];
    this.lift = {value: 0};
    this.room = new THREE.Group();
    const tones = data.palette.map(shopLinear);
    for (const [group, raw] of Object.entries(data.groups)) this.room.add(this.roomMesh(group, raw, tones));
    this.room.add(this.glowMesh(data.anchors.glows || []), this.outside());
    this.scene.add(this.room);
    this.lightCars();
    this.captureShine();
  }

  roomMesh(group, raw, tones) {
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
    const mesh = new THREE.Mesh(geometry, this.roomMaterial(group, base));
    mesh.name = group;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = base === 'floor' ? 1 : this.prints[base] ? 3 : 0;
    mesh.frustumCulled = false;
    if (!group.endsWith('0')) this.sections.push(mesh);
    return mesh;
  }

  roomMaterial(group, base) {
    const look = this.data.look || {}, defines = {}, S = this.shared;
    const own = {power: {value: 1}, gloss: {value: 0}, blur: {value: 1}, detail: {value: null}, detailScale: {value: 1}, detailDepth: {value: base === 'floor' ? look.floorDetail ?? 1 : 1}, print: {value: null},
      door: {value: new THREE.Vector4(this.data.bays[0], this.data.door.h, this.data.door.sections, this.data.door.z)}, lift: this.lift};
    const detail = {floor: ['concrete', 1 / 3], block: ['block', 1 / .8], wood: ['wood', 1 / .9]}[base];
    if (detail && !(look.plain || []).includes(base)) {
      defines.DETAIL = 1;
      own.detail.value = this.kit[detail[0]];
      own.detailScale.value = detail[1];
    }
    if (base.startsWith('team')) defines.TEAM = 1;
    if (['emit', 'doorglass', 'screen', 'lightbox', ...(look.lit || [])].includes(base)) {
      defines.GLOW = 1;
      own.power.value = {emit: 3.4, doorglass: .62, lightbox: .9}[base] || .85;
    }
    if (this.prints[base]) {
      defines.PRINT = 1;
      own.print = this.prints[base].texture;
    }
    if (group.endsWith('0')) defines.DOOR = 1;
    if (this.data.door.straight) defines.STRAIGHT = 1;
    const shine = {gloss: [.05, 1.5, '0.55'], teamgloss: [.06, 1, '0.6'], floor: [look.floorGloss ?? .02, look.floorBlur ?? 3.2, (look.floorEdge ?? .30).toFixed(2)]}[base];
    if (shine) {
      defines.GLOSS = shine[2];
      own.gloss.value = shine[0];
      own.blur.value = shine[1];
      if (base === 'floor') defines.MIRROR = 1;
    }
    return new THREE.ShaderMaterial({vertexShader: SHOP_VERTEX, fragmentShader: SHOP_FRAGMENT, defines, uniforms: {...S, ...own},
      transparent: base === 'floor' || base === 'print', depthWrite: base !== 'print', polygonOffset: base === 'print' || base.endsWith('mark'), polygonOffsetFactor: -1, polygonOffsetUnits: -2});
  }

  // Soft halos around lamps. One draw call for all of them.
  glowMesh(glows) {
    const at = [], corner = [], tone = [], index = [];
    glows.forEach((g, i) => {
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

  // What waits outside the bay door: floodlights over an evening grandstand.
  outside() {
    const group = new THREE.Group(), zf = this.data.size[2], cx = this.data.bays[0];
    const sky = r3dTex(1024, 512, (c, w, h) => {
      const fade = c.createLinearGradient(0, 0, 0, h);
      fade.addColorStop(0, '#0a1424'); fade.addColorStop(.55, '#26466e'); fade.addColorStop(.80, '#7f9fc2'); fade.addColorStop(1, '#c9d6e2');
      c.fillStyle = fade; c.fillRect(0, 0, w, h);
      c.fillStyle = '#0d131c';
      c.beginPath(); c.moveTo(0, 372); c.lineTo(150, 300); c.lineTo(610, 284); c.lineTo(880, 316); c.lineTo(w, 330); c.lineTo(w, h); c.lineTo(0, h); c.fill();
      for (let i = 0; i < 900; i++) { c.fillStyle = ['#50637c', '#7a8ba0', '#39485c', '#a34754'][i % 4]; c.fillRect(160 + (i * 97) % 700, 306 + (i * 41) % 78, 2, 2); }
      for (const [x, y, s] of [[258, 120, 1], [512, 82, 1.25], [792, 128, 1]]) {
        c.strokeStyle = '#131c28'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x, 330); c.stroke();
        const halo = c.createRadialGradient(x, y, 4, x, y, 210 * s);
        halo.addColorStop(0, 'rgba(255,255,255,1)'); halo.addColorStop(.14, 'rgba(226,240,255,.85)'); halo.addColorStop(.45, 'rgba(160,200,245,.28)'); halo.addColorStop(1, 'rgba(140,185,240,0)');
        c.fillStyle = halo; c.fillRect(x - 220 * s, y - 220 * s, 440 * s, 440 * s);
        c.fillStyle = '#ffffff';
        for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) c.fillRect(x - 34 * s + k * 12 * s, y - 16 * s + r * 12 * s, 8 * s, 7 * s);
      }
      c.fillStyle = '#e9e9e4'; c.fillRect(0, 398, w, 26); c.fillStyle = '#b3202f'; c.fillRect(0, 398, w, 6);
      c.fillStyle = '#2b3037'; c.fillRect(0, 424, w, 88);
    });
    sky.encoding = THREE.sRGBEncoding;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshBasicMaterial({map: sky, toneMapped: false}));
    back.position.set(cx, 3.6, zf - 13);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshBasicMaterial({toneMapped: false, map: (() => {
      const t = r3dTex(64, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6d7885'); g.addColorStop(.5, '#474f59'); g.addColorStop(1, '#23272d'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
      t.encoding = THREE.sRGBEncoding; return t; })()}));
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(cx, -.01, zf - .35 - 6.5);
    group.add(back, apron);
    group.visible = false;
    this.beyond = group;
    return group;
  }

  // One picture of the finished room, reused for every shiny surface.
  captureShine() {
    this.shine?.dispose();
    this.shine = new THREE.WebGLCubeRenderTarget(this.quality === 'high' ? 256 : 128, {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      type: this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType});
    const eye = new THREE.CubeCamera(.1, 60, this.shine), {renderer, shared, fleet} = this, mapping = renderer.toneMapping;
    eye.position.copy(shared.envAt.value);
    const shiny = this.room.children.filter(m => m.material?.defines?.GLOSS), blank = new THREE.WebGLCubeRenderTarget(4);
    shared.env.value = blank.texture;
    if (fleet) fleet.visible = false;
    renderer.toneMapping = THREE.NoToneMapping;
    eye.update(renderer, this.scene);
    renderer.toneMapping = mapping;
    if (fleet) fleet.visible = true;
    shared.env.value = this.shine.texture;
    for (const mesh of shiny) mesh.material.needsUpdate = false;
    blank.dispose();
  }

  // ── Cars ─────────────────────────────────────────────────
  lightCars() {
    if (this.lamps) this.scene.remove(this.lamps);
    const L = {sky: '#fff0da', ground: '#3b3833', fill: .62, key: '#fff3e0', keyPower: .85, rim: '#7fa6de', rimPower: .35, ...this.data.look?.car};
    this.lamps = new THREE.Group();
    const over = new THREE.HemisphereLight(shopLinear(L.sky), shopLinear(L.ground), L.fill);
    const key = new THREE.DirectionalLight(shopLinear(L.key), L.keyPower), rim = new THREE.DirectionalLight(shopLinear(L.rim), L.rimPower);
    key.position.set(-.8, 4, 1.6);
    rim.position.set(.6, 1.3, -4);
    this.doorLamp = new THREE.DirectionalLight(0xdcebff, 0);
    this.doorLamp.position.set(-1.2, 2.4, -5);
    this.lamps.add(over, key, rim, this.doorLamp);
    this.lampPower = [over, key, rim].map(l => [l, l.intensity]);
    this.scene.add(this.lamps);
  }

  engineFor(classId) {
    if (this.engine?.classId === classId) return this.engine;
    this.dropEngine();
    const engine = Object.create(Race3DEngine.prototype);
    Object.assign(engine, {classId, preview: true, isGrassroots: classId === 'stock', isPremier: classId === 'premier', scene: new THREE.Group(), previewOnAssetReady: () => this.draw()});
    engine.carModel = engine.isGrassroots ? SC_LEGACY_STOCK_CAR_MODEL : SC_STOCK_CAR_MODEL;
    engine._initGeometries();
    for (const material of Object.values(engine.M)) material.color?.convertSRGBToLinear();
    for (const [key, shine, blur] of [['glass', .16, .6], ['metal', .22, 1.5]]) this.polish(engine.M[key], shine, blur);
    return this.engine = engine;
  }

  polish(material, shine, blur) {
    const {boxMin, boxMax, envAt} = this.shared;
    material.envMap = this.shine?.texture || null;
    material.reflectivity = shine;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {shopMin: boxMin, shopMax: boxMax, shopAt: envAt, polishBlur: {value: blur}});
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 shopMin;\nuniform vec3 shopMax;\nuniform vec3 shopAt;\nuniform float polishBlur;\nvoid main() {')
        .replace('#include <envmap_fragment>', CAR_POLISH);
    };
    material.customProgramCacheKey = () => 'shop polish ' + blur;
    material.needsUpdate = true;
  }

  // cars: [{color, number, stripes, stripeColor, numberColor, classId, hoodSponsorId}] with the player's car first
  setCars(cars) {
    if (this.fleet) { this.scene.remove(this.fleet); this.dropCars(); }
    this.fleet = new THREE.Group();
    this.cars = cars.map((look, i) => {
      const engine = this.engineFor(look.classId);
      const made = engine._makeCar(0, 0, {color: look.color, number: look.number, power: .75, isPlayer: true, isTeammate: false, appearance: {...look}});
      const body = made.mesh;
      body.traverse(m => {
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = false;
        if (m.material.map) m.material.map.encoding = THREE.sRGBEncoding;
        else if (!Object.values(engine.M).includes(m.material) && !m.material.userData.linear) {
          m.material.color.convertSRGBToLinear();
          m.material.userData.linear = true;
        }
        if (m.name === 'paint') this.polish(m.material, .055, this.data.look?.car?.blur ?? 2.4);
        if (m.name === 'taillight') m.material = new THREE.MeshBasicMaterial({color: TAIL_OFF, side: THREE.DoubleSide});
      });
      const rig = new THREE.Group(), shade = new THREE.Mesh(new THREE.PlaneGeometry(SC_SHOP_KIT.shadows.w, SC_SHOP_KIT.shadows.l),
        new THREE.MeshBasicMaterial({color: 0x000000, alphaMap: this.kit[engine.isGrassroots ? 'stock' : 'gen7'], transparent: true, depthWrite: false, opacity: .94, toneMapped: false}));
      shade.rotation.x = -Math.PI / 2;
      shade.position.y = .006;
      shade.renderOrder = 2;
      const mirror = this.mirrorOf(body);
      rig.add(body, shade, mirror);
      rig.rotation.y = Math.PI;
      rig.position.set(this.data.bays[i], 0, this.data.carZ);
      this.fleet.add(rig);
      return {rig, body, shade, mirror, whole: mirror.geometry.userData.whole, wheels: made.wheels, look};
    });
    this.scene.add(this.fleet);
    if (this.held?.kind === 'car') this.poseHeld(this.held);
    this.mirrorsOn();
    this.draw();
  }

  // The floor reflection is one merged, pre-shaded copy, so it costs a single draw call.
  // Every camera stands left of the cars and above the floor, so roofs and right sides are left out
  // until the car is turned.
  mirrorOf(body) {
    const tone = [], away = [], geometry = this.mergeBody(body, (n, m, k) => {
      away.push(n.y > .45 || n.x < -.4);
      const c = m.material.color, shade = k * (.16 + .50 * Math.max(0, n.y) + .18 * Math.max(0, 1 - Math.abs(n.y)));
      tone.push(c.r * shade, c.g * shade, c.b * shade);
    });
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
    const all = geometry.index.array, seen = [];
    for (let i = 0; i < all.length; i += 3) if (!(away[all[i]] && away[all[i + 1]] && away[all[i + 2]])) seen.push(all[i], all[i + 1], all[i + 2]);
    geometry.userData.whole = [...all];
    geometry.setIndex(seen);
    geometry.scale(1, -1, 1);
    const mirror = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide}));
    mirror.name = 'mirror';
    return mirror;
  }

  // Every solid part of a car as one mesh. each(normal, part, shade) runs once per point.
  mergeBody(body, each) {
    body.updateMatrixWorld(true);
    const position = [], normal = [], index = [], v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3(), home = new THREE.Matrix4().copy(body.parent?.matrixWorld || new THREE.Matrix4()).invert();
    body.traverse(m => {
      if (!m.isMesh || !m.visible || m.material.map || m.material.transparent) return;
      const g = m.geometry, p = g.attributes.position, d = g.attributes.normal, own = m.material.vertexColors && g.attributes.color, at = new THREE.Matrix4().multiplyMatrices(home, m.matrixWorld), base = position.length / 3;
      turn.getNormalMatrix(at);
      for (let i = 0; i < p.count; i++) {
        position.push(...v.fromBufferAttribute(p, i).applyMatrix4(at).toArray());
        normal.push(...n.fromBufferAttribute(d, i).applyMatrix3(turn).normalize().toArray());
        each?.(n, m, own ? own.getX(i) : 1);
      }
      for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    return geometry;
  }

  // An empty bay shows an outline of the car that would fill it.
  showGhost(bay, classId) {
    if (bay === null || bay === undefined) {
      if (!this.ghost?.visible) return;
      this.ghost.visible = false;
      return this.draw();
    }
    if (!this.ghost) {
      const {mesh} = this.engineFor(classId)._makeCar(0, 0, {color: '#ffffff', number: '', power: .75, isPlayer: true, isTeammate: false, appearance: {stripes: false}});
      const geometry = this.mergeBody(mesh);
      mesh.traverse(m => { if (m.isMesh && !Object.values(this.engine.M).includes(m.material)) { m.material.map?.dispose(); m.material.dispose(); } });
      const solid = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({colorWrite: false, transparent: true}));
      const outline = new THREE.Mesh(geometry, new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {show: {value: 1}},
        vertexShader: 'varying vec3 vSide; varying vec3 vLook; void main() { vec4 p = modelViewMatrix * vec4( position, 1.0 ); vSide = normalMatrix * normal; vLook = p.xyz; gl_Position = projectionMatrix * p; }',
        fragmentShader: `uniform float show; varying vec3 vSide; varying vec3 vLook;
          void main() { float rim = pow( 1.0 - abs( dot( normalize( vSide ), normalize( vLook ) ) ), 2.4 ); gl_FragColor = vec4( vec3( 0.93, 0.95, 0.96 ), ( 0.07 + 0.80 * rim ) * show ); }`}));
      solid.renderOrder = 6;
      outline.renderOrder = 7;
      this.ghost = new THREE.Group();
      this.ghost.add(solid, outline);
      this.ghost.rotation.y = Math.PI;
      this.ghost.show = outline.material.uniforms.show;
      this.scene.add(this.ghost);
      this.ghost.visible = false;
    }
    const fresh = !this.ghost.visible || this.ghost.bay !== bay;
    this.ghost.bay = bay;
    this.ghost.visible = true;
    this.ghost.position.set(this.data.bays[bay], 0, this.data.carZ);
    if (fresh && !this.still) this.run('ghost', 420, t => { this.ghost.show.value = shopSmooth(t); });
    else this.draw();
  }

  dropGhost() {
    if (!this.ghost) return;
    this.scene.remove(this.ghost);
    this.ghost.children[0].geometry.dispose();
    for (const m of this.ghost.children) m.material.dispose();
    this.ghost = null;
  }

  // ── Trophy shelf ─────────────────────────────────────────
  // keys fill the shelf from the first spot. The picked one swaps to the full model once that has loaded.
  setTrophies(keys, picked) {
    const spots = this.data.anchors.trophies, list = keys.slice(0, spots.length);
    this.dropTrophies();
    this.trophyMaterial ||= new THREE.ShaderMaterial({uniforms: {...this.shared}, vertexShader: `
      attribute vec3 tone; attribute float metal; varying vec3 vTone; varying vec3 vSide; varying vec3 vWorld; varying float vMetal;
      void main() { vec4 p = modelMatrix * vec4( position, 1.0 ); vTone = tone; vMetal = metal; vSide = mat3( modelMatrix ) * normal; vWorld = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `
      uniform samplerCube env; uniform vec3 envAt; uniform vec3 boxMin; uniform vec3 boxMax; uniform vec2 front; uniform vec3 wallSide;
      varying vec3 vTone; varying vec3 vSide; varying vec3 vWorld; varying float vMetal;
      void main() {
        vec3 look = normalize( vWorld - cameraPosition ), side = normalize( vSide ), bounce = reflect( look, side ) + 0.00001;
        vec3 reach = max( ( boxMax - vWorld ) / bounce, ( boxMin - vWorld ) / bounce );
        vec3 toward = vWorld + bounce * min( min( reach.x, reach.y ), reach.z ) - envAt;
        float edge = pow( 1.0 - clamp( dot( - look, side ), 0.0, 1.0 ), 4.0 );
        vec3 lamp = normalize( wallSide * 0.55 + vec3( 0.0, 1.0, 0.0 ) ), along = cross( wallSide, vec3( 0.0, 1.0, 0.0 ) );
        float lit = max( dot( side, lamp ), 0.0 );
        // Two soft boxes either side of the shelf, the way a trophy is photographed.
        float box = smoothstep( 0.62, 0.90, dot( bounce, normalize( wallSide * 0.7 + along + vec3( 0.0, 0.35, 0.0 ) ) ) ) + 0.6 * smoothstep( 0.72, 0.95, dot( bounce, normalize( wallSide * 0.8 - along + vec3( 0.0, 0.15, 0.0 ) ) ) );
        box += 1.4 * smoothstep( 0.86, 0.97, dot( bounce, lamp ) );
        vec3 metal = vTone * ( textureCube( env, toward, 2.0 ).rgb * 1.5 + 0.055 + 0.16 * lit + 1.15 * box ) + edge * 0.05;
        vec3 matte = vTone * ( 0.12 + 0.95 * lit ) + textureCube( env, toward, 2.5 ).rgb * ( 0.04 + 0.3 * edge ) + 0.03 * box;
        gl_FragColor = vec4( mix( matte, metal, vMetal ) * smoothstep( front.x, front.x - 1.4, vWorld.x ), 1.0 );
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`});
    const wall = spots[0].n || [1, 0, 0];
    this.trophyMaterial.uniforms.wallSide = {value: new THREE.Vector3(...wall)};
    this.trophies = new THREE.Group();
    this.cups = list.map((key, i) => {
      const spot = spots[i], cup = new THREE.Mesh(this.cupGeometry(key, i === picked), this.trophyMaterial);
      cup.position.fromArray(spot.p);
      cup.rotation.y = Math.atan2(wall[0], wall[2]);
      cup.scale.setScalar(spot.s / this.cupHeight(key));
      this.trophies.add(cup);
      return cup;
    });
    const shade = new THREE.Mesh(new THREE.BufferGeometry(), this.cupShade ||= new THREE.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec2 corner; varying vec2 vAt; void main() { vAt = corner; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, 0.72 * smoothstep( 1.0, 0.42, length( vAt ) ) ); }'})), at = [], corner = [], index = [];
    list.forEach((key, i) => {
      const {p, s} = spots[i], r = s * .42;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(p[0] + u * r, p[1] + .002, p[2] + v * r); corner.push(u, v); }
      index.push(...[0, 2, 1, 0, 3, 2].map(k => k + i * 4));
    });
    shade.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shade.geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    shade.geometry.setIndex(index);
    shade.renderOrder = 2;
    this.trophies.add(shade);
    this.scene.add(this.trophies);
    this.cupRest = Math.atan2(wall[0], wall[2]);
    if (this.held?.kind === 'cup') this.poseHeld(this.held);
    this.draw();
  }

  cupHeight(key) { return SC_SHOP_KIT.trophies[key].h / (key.endsWith('championship') ? 1.42 : 1); }

  cupGeometry(key, full) {
    const real = full && typeof SC_TROPHY_MODELS !== 'undefined' && SC_TROPHY_MODELS[key], name = key + (real ? ' full' : '');
    if ((this.cupShapes ||= {})[name]) return this.cupShapes[name];
    const tones = {gold: 0xd9ad52, silver: 0xcbd3dc, dark: 0x20252c, wood: 0x38251d, blue: 0x286397, graphite: 0x414448};
    const parts = real ? real.parts.map(p => ({p: p.positions, d: p.normals, i: p.indices, c: tones[p.material]}))
      : SC_SHOP_KIT.trophies[key].parts.map(p => ({p: Float32Array.from(new Int16Array(shopBytes(p.p)), v => v / 1000), d: Float32Array.from(new Int8Array(shopBytes(p.d)), v => v / 127), i: new Uint16Array(shopBytes(p.i)), c: p.c}));
    const position = [], normal = [], tone = [], metal = [], index = [];
    for (const part of parts) {
      const base = position.length / 3, c = shopLinear(part.c), shiny = Math.max(c.r, c.g, c.b) > .12 ? 1 : 0;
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
    return this.cupShapes[name] = geometry;
  }

  // The trophy you pick turns once to face you.
  showCup(i) {
    const cup = this.cups?.[i];
    if (!cup || this.still) return;
    this.run('cup', 1100, t => { cup.rotation.y = this.cupRest - (1 - t) ** 3 * 2.6; });
  }

  // ── Turning what you picked ──────────────────────────────
  // kind is 'car' with a bay or 'cup' with a spot on the shelf. Nothing is held without one.
  hold(kind, i) {
    if (kind === (this.held?.kind || null) && i === this.held?.i) return;
    this.rest();
    this.held = kind && i >= 0 ? {kind, i, angle: 0} : null;
  }

  poseHeld({kind, i, angle}) {
    if (kind === 'cup') { const cup = this.cups?.[i]; if (cup) cup.rotation.y = this.cupRest + angle; return; }
    const car = this.cars[i];
    if (!car) return;
    car.rig.rotation.y = Math.PI + angle;
    if (angle && car.whole) { car.mirror.geometry.setIndex(car.whole); car.whole = null; }
  }

  turn(by) {
    if (!this.held) return;
    this.stop('rest');
    this.stop('cup', true);
    this.held.angle += by;
    this.poseHeld(this.held);
    this.draw();
  }

  zoom(by) {
    if (!this.held) return;
    this.stop('rest');
    this.near = clamp((this.near || 0) + by, 0, .42);
    this.draw();
  }

  // The same moves from a button, eased.
  ease(move, by) {
    this.stop(move, true);
    if (this.still) return this[move](by);
    let gone = 0;
    this.run(move, 280, t => { const k = shopSmooth(t) * by; this[move](k - gone); gone = k; });
  }

  // Back to how it was parked, the short way round.
  rest() {
    for (const name of ['rest', 'turn', 'zoom']) this.stop(name, true);
    const {held, near = 0} = this, angle = held ? Math.atan2(Math.sin(held.angle), Math.cos(held.angle)) : 0;
    if (!near && !angle) return;
    const step = t => { const k = 1 - shopSmooth(t); this.near = near * k; if (held) { held.angle = angle * k; this.poseHeld(held); } };
    if (this.still) { step(1); this.draw(); } else this.run('rest', 420, step);
  }

  dropTrophies() {
    if (!this.trophies) return;
    this.scene.remove(this.trophies);
    this.trophies.children.at(-1).geometry.dispose();
    this.trophies = null;
    this.cups = [];
  }

  mirrorsOn() { for (const car of this.cars) car.mirror.visible = this.quality === 'high'; }

  dropCars() {
    for (const car of this.cars) {
      car.body.traverse(m => { if (m.isMesh && !Object.values(this.engine.M).includes(m.material)) m.material.dispose(); });
      for (const m of [car.shade, car.mirror]) { m.geometry.dispose(); m.material.dispose(); }
    }
    this.cars = [];
  }

  dropEngine() {
    if (!this.engine) return;
    for (const g of [...Object.values(this.engine.G.parts), ...Object.values(this.engine.G)]) g?.dispose?.();
    for (const m of Object.values(this.engine.M)) m.dispose();
    this.engine = null;
  }

  clearRoom() {
    if (!this.room) return;
    if (this.fleet) { this.scene.remove(this.fleet); this.dropCars(); this.fleet = null; }
    this.dropGhost();
    this.dropTrophies();
    this.dropEngine();
    this.room.traverse(m => {
      if (!m.isMesh) return;
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    });
    for (const print of Object.values(this.prints)) print.texture.value?.dispose();
    this.shared.lightMap.value?.dispose();
    this.shared.spillMap.value?.dispose();
    this.scene.remove(this.room);
    this.room = null;
  }

  // Paint one kind of sign. draw(context, cell, width, height) runs once per cell.
  print(kind, width, height, draw) {
    const sheet = this.prints[kind];
    if (!sheet) return;
    const canvas = document.createElement('canvas');
    canvas.width = width * sheet.columns;
    canvas.height = height * sheet.rows;
    const c = canvas.getContext('2d');
    for (let i = 0; i < sheet.cells; i++) {
      c.save();
      c.translate(i % sheet.columns * width, Math.floor(i / sheet.columns) * height);
      c.beginPath(); c.rect(0, 0, width, height); c.clip();
      draw(c, i, width, height);
      c.restore();
    }
    sheet.texture.value?.dispose();
    const texture = new THREE.CanvasTexture(canvas);
    Object.assign(texture, {anisotropy: 4, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true});
    sheet.texture.value = texture;
    this.draw();
  }

  // ── Camera ───────────────────────────────────────────────
  place(view) {
    this.pose.eye.fromArray(view.eye);
    this.pose.at.fromArray(view.at);
    this.pose.fov = view.fov || 40;
    this.pose.shift = view.shift ?? .16;
    this.pose.rise = view.rise || 0;
  }

  go(view, {instant = false, time = 900} = {}) {
    this.stop('camera');
    if (instant || this.still) { this.place(view); this.draw(); return; }
    const from = {...this.pose, eye: this.pose.eye.clone(), at: this.pose.at.clone()};
    const to = {eye: new THREE.Vector3(...view.eye), at: new THREE.Vector3(...view.at), fov: view.fov || 40, shift: view.shift ?? .16, rise: view.rise || 0};
    const span = from.eye.distanceTo(to.eye);
    if (span < .01 && from.at.distanceTo(to.at) < .01) { this.place(view); this.draw(); return; }
    // Swing through the open middle of the shop, so the glide never cuts through a car.
    const mid = from.eye.clone().lerp(to.eye, .5), open = new THREE.Vector3(...(this.data.look?.open || [-1.6, 2.1, .6]));
    mid.lerp(open, clamp((span - 2.5) / 6, 0, .8));
    const spot = new THREE.Vector3(), heading = [from, to].map(p => p.at.clone().sub(p.eye)), reach = heading.map(v => v.length());
    const face = heading.map(v => ({yaw: Math.atan2(v.x, -v.z), pitch: Math.asin(clamp(v.y / v.length(), -1, 1))}));
    let sweep = face[1].yaw - face[0].yaw;
    sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep));
    this.run('camera', time + Math.min(300, span * 22), t => {
      const k = shopEase(t), inv = 1 - k;
      spot.copy(from.eye).multiplyScalar(inv * inv).addScaledVector(mid, 2 * inv * k).addScaledVector(to.eye, k * k);
      const yaw = face[0].yaw + sweep * k, pitch = face[0].pitch + (face[1].pitch - face[0].pitch) * k, far = reach[0] + (reach[1] - reach[0]) * k;
      this.pose.eye.copy(spot);
      this.pose.at.set(spot.x + Math.sin(yaw) * Math.cos(pitch) * far, spot.y + Math.sin(pitch) * far, spot.z - Math.cos(yaw) * Math.cos(pitch) * far);
      for (const key of ['fov', 'shift', 'rise']) this.pose[key] = from[key] + (to[key] - from[key]) * k;
    }, () => this.place(view));
  }

  // Named motions. Each draws while it runs and nothing draws once all have finished.
  run(name, time, step, done) {
    this.motions.set(name, {start: performance.now(), time, step, done});
    this.draw();
  }

  stop(name, finish = false) {
    const motion = this.motions.get(name);
    if (!motion) return;
    this.motions.delete(name);
    if (finish) { motion.step(1); motion.done?.(); }
  }

  finish() { for (const name of [...this.motions.keys()]) this.stop(name, true); this.draw(); }

  draw() {
    if (this.frame || this.lost) return;
    this.frame = requestAnimationFrame(now => {
      this.frame = 0;
      for (const [name, motion] of [...this.motions]) {
        const t = clamp((now - motion.start) / motion.time, 0, 1);
        motion.step(t);
        if (t === 1 && this.motions.get(name) === motion) { this.motions.delete(name); motion.done?.(); }
      }
      const P = this.parallax;
      P.x += (P.tx - P.x) * .12;
      P.y += (P.ty - P.y) * .12;
      const drifting = Math.abs(P.tx - P.x) + Math.abs(P.ty - P.y) > .004;
      this.paint();
      if (this.motions.size) this.measure(now); else this.lastFrame = 0;
      if (this.motions.size || drifting) this.draw();
    });
  }

  paint() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h || !this.room) return;
    const ratio = Math.min(devicePixelRatio || 1, this.quality === 'high' ? 1.25 : 1) * (this.quality === 'low' && w * h > 700000 ? .85 : 1);
    if (this.width !== w || this.height !== h || this.ratio !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
      Object.assign(this, {width: w, height: h, ratio});
    }
    const {camera, pose, parallax: P} = this;
    this.aim(camera, pose);
    if (P.x || P.y) {
      camera.translateX(P.x * .16);
      camera.translateY(P.y * .07);
      camera.lookAt(pose.at);
    }
    this.beyond.visible = this.lift.value > .01;
    // Sections of the room behind the camera are skipped.
    camera.updateMatrixWorld();
    this.sight ||= new THREE.Frustum();
    this.sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const mesh of this.sections) mesh.visible = this.sight.intersectsBox(mesh.geometry.boundingBox);
    this.renderer.render(this.scene, camera);
    this.frames++;
    this.onFrame?.();
  }

  aim(camera, pose) {
    const w = this.container.clientWidth, h = this.container.clientHeight, aspect = w / h, wide = 16 / 9;
    // Narrow screens keep the same width of shop in view instead of cropping the subject.
    const tall = Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)) * (aspect < wide ? Math.min(1.5, (wide / aspect) ** .62) : 1);
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(tall) * 2);
    camera.aspect = aspect;
    camera.setViewOffset(w, h, this.centered ? 0 : -pose.shift * w, -pose.rise * h, w, h);
    camera.position.copy(pose.eye);
    if (pose === this.pose && this.near) camera.position.lerp(pose.at, this.near);
    camera.up.set(0, 1, 0);
    camera.lookAt(pose.at);
  }

  // Where a flat sign will sit on screen once the camera has arrived.
  frameOf(sign, view) {
    const w = this.container.clientWidth, h = this.container.clientHeight, camera = new THREE.PerspectiveCamera(40, 1, .08, 80);
    this.aim(camera, {eye: new THREE.Vector3(...view.eye), at: new THREE.Vector3(...view.at), fov: view.fov, shift: view.shift ?? .16, rise: view.rise || 0});
    camera.updateMatrixWorld();
    const side = new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(...sign.n)), spots = [[-1, 1], [1, -1]].map(([a, b]) => {
      const p = new THREE.Vector3(...sign.p).addScaledVector(side, a * sign.w / 2).add(new THREE.Vector3(0, b * sign.h / 2, 0)).project(camera);
      return {x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h};
    });
    return {x: spots[0].x, y: spots[0].y, w: spots[1].x - spots[0].x, h: spots[1].y - spots[0].y};
  }

  // Slow machines drop to the lighter picture on their own, after the first long glide.
  measure(now) {
    if (this.lastFrame) {
      (this.times ||= []).push(now - this.lastFrame);
      if (this.times.length >= 45 && this.auto !== false && this.quality === 'high') {
        const sorted = [...this.times].sort((a, b) => a - b);
        if (sorted[Math.floor(sorted.length / 2)] > 26) this.setQuality('low');
        this.times = [];
      }
    }
    this.lastFrame = now;
  }

  setQuality(quality) {
    this.quality = quality;
    if (quality === 'low') Object.assign(this.parallax, {x: 0, y: 0, tx: 0, ty: 0});
    this.mirrorsOn();
    this.draw();
  }

  point(x, y) {
    if (this.quality !== 'high' || this.still) return;
    this.parallax.tx = clamp(x, -1, 1);
    this.parallax.ty = clamp(y, -1, 1);
    this.draw();
  }

  // ── Pointing at things ───────────────────────────────────
  // targets: [{id, min:[x,y,z], max:[x,y,z]}]
  setTargets(targets) {
    this.targets = targets.map(t => ({...t, box: new THREE.Box3(new THREE.Vector3(...t.min), new THREE.Vector3(...t.max))}));
    this.focusOn(null);
  }

  hit(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect(), ray = (this.ray ||= new THREE.Raycaster()), at = new THREE.Vector3();
    ray.setFromCamera({x: (clientX - r.left) / r.width * 2 - 1, y: 1 - (clientY - r.top) / r.height * 2}, this.camera);
    let best = null, near = Infinity;
    for (const t of this.targets) {
      if (t.box.containsPoint(ray.ray.origin) || !ray.ray.intersectBox(t.box, at)) continue;
      const d = at.distanceTo(ray.ray.origin);
      if (d < near) { near = d; best = t; }
    }
    return best;
  }

  focusOn(target) {
    if (this.focused === (target?.id || null)) return;
    this.focused = target?.id || null;
    const {focus, focusAt, focusSize} = this.shared, from = focus.value;
    if (target) {
      target.box.getCenter(focusAt.value);
      target.box.getSize(focusSize.value).multiplyScalar(.62).addScalar(.35);
    }
    const to = target ? .75 : 0;
    this.run('focus', 160, t => { focus.value = from + (to - from) * t; });
  }

  project(point) {
    const v = new THREE.Vector3(...point).project(this.camera);
    return {x: (v.x + 1) / 2 * this.width, y: (1 - v.y) / 2 * this.height, behind: v.z > 1};
  }

  // ── Moments ──────────────────────────────────────────────
  openDoor(amount) {
    const k = shopSmooth(amount);
    this.lift.value = k * (this.data.door.h - .12);
    this.shared.spill.value = k ** .8;
    if (this.doorLamp) this.doorLamp.intensity = k * 1.5;
  }

  // Door up, car out, camera to the threshold. onDark fires as the car leaves the light.
  launch(onDark, done) {
    const car = this.cars[0], z0 = this.data.carZ, from = {eye: this.pose.eye.clone(), at: this.pose.at.clone(), fov: this.pose.fov};
    const tail = [];
    car.body.traverse(m => { if (m.name === 'taillight') tail.push(m.material); });
    let dark = false;
    this.run('launch', 2900, t => {
      const s = t * 2.9, roll = Math.max(0, s - 1.02), gone = 2.7 * roll * roll;
      this.openDoor(clamp((s - .18) / 1.05, 0, 1));
      for (const m of tail) m.color.copy(s > .12 ? TAIL_ON : TAIL_OFF);
      car.rig.position.z = z0 - gone;
      car.body.position.y = s > .15 && !this.still ? Math.sin(s * 70) * .0016 : 0;
      car.body.rotation.x = -.016 * shopSmooth(roll * 3) * (1 - shopSmooth(roll - .9));
      for (const wheel of car.wheels) wheel.rotation.x = gone / .4;
      const push = shopSmooth((s - .7) / 2.2);
      this.pose.eye.copy(from.eye).add(new THREE.Vector3(.35 * push, -.22 * push, -2.1 * push));
      this.pose.at.copy(from.at).add(new THREE.Vector3(.1 * push, .05 * push, -2.6 * push));
      this.pose.fov = from.fov + 5 * push;
      if (s > 2.25 && !dark) { dark = true; onDark?.(); }
    }, done);
  }

  afterLaunch() {
    const car = this.cars[0];
    this.openDoor(0);
    if (!car) return this.draw();
    car.rig.position.z = this.data.carZ;
    car.body.position.y = car.body.rotation.x = 0;
    for (const wheel of car.wheels) wheel.rotation.x = 0;
    car.body.traverse(m => { if (m.name === 'taillight') m.material.color.copy(TAIL_OFF); });
    this.draw();
  }

  // Lights out, then bank by bank from the left wall to the last bay.
  darken() { this.setLights(-99, 0); this.draw(); }

  setLights(front, flicker) {
    this.shared.front.value.set(front, flicker);
    const share = clamp((front - this.data.size[0]) / (this.data.size[1] - this.data.size[0] + 1.5), 0, 1);
    for (const [lamp, power] of this.lampPower) lamp.intensity = power * share;
  }

  lightUp(done) {
    const [x0, x1] = this.data.size, banks = [this.data.bays[0] - 2.4, ...this.data.bays.map(x => x + 2.3).slice(0, -1), x1 + 2];
    const flick = [.25, 1, .1, .85, .3, 1];
    this.run('lights', 420 + banks.length * 360, t => {
      const s = t * (banks.length + 1.1), i = Math.min(banks.length - 1, Math.floor(s)), k = s - i;
      this.setLights(s < .05 ? x0 - 9 : banks[i], k < .42 ? flick[Math.floor(k / .07) % flick.length] : 1);
    }, () => { this.setLights(99, 1); done?.(); });
  }

  stats() {
    this.paint();
    const {calls, triangles} = this.renderer.info.render;
    return {calls, triangles, frames: this.frames, quality: this.quality, textures: this.renderer.info.memory.textures, geometries: this.renderer.info.memory.geometries};
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.lost = true;
    this.resize.disconnect();
    this.clearRoom();
    this.shine?.dispose();
    for (const shape of Object.values(this.cupShapes || {})) shape.dispose();
    this.trophyMaterial?.dispose();
    this.cupShade?.dispose();
    for (const texture of Object.values(this.kit || {})) texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
