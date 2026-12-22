// Making the Premier playoffs. Right after the last race of the regular season your car waits in the dark at the end of
// a tunnel of gates, one for every driver in the playoffs. The gates light from the far end, faster and faster, until
// the light reaches your car. Then the camera is on its spoiler, black until now, as a line of sparks runs across it and
// leaves it green. The lights come on, the board over the car says you are in, and then The Chase or The Playoffs with
// your place in the field. After that the gates show how the format works: in The Chase their light keeps running, and
// in Elimination Style they go out four at a time until one is left.
// Moving on to the next round of Elimination Style is the same scene with a gate for every driver of the round that
// ended: the ones who are out go red and dark as the light comes past them. Knockout, at the end, is the one for you.
// Loaded by js/preview/career.js only when one of them happens. Borrows the car from reveal.js and the beams from crown.js.

// Seconds from the start: the gates lighting up, the line across the spoiler and how long it takes, the lights coming
// on, the board turning to its second page, Next, then the camera's shots.
const CLINCH_TIME = {run: [.55, 2.35], light: [2.95, 1.05], bang: 4.35, name: 5.7, ready: 6, shots: 9, shot: 4.8, cut: 1.25};

class Clinch {
  // kind 'in' or 'up' (or 'out', for Knockout); from is how many drivers there were and size how many are left; round is
  // the round it is about.
  constructor(look, {still = false, low = false, kind = 'in', format = 'chase', size = 16, from = size, round = '', seed = 1, driver = ''} = {}) {
    Object.assign(this, {still, low, kind, format, count: from, left: size, seed, driver});
    this.name = round || (format === 'chase' ? 'The Chase' : 'The Playoffs');
    this.box = Object.assign(document.createElement('div'), {id: 'clinch', className: 'reveal', tabIndex: -1});
    this.box.innerHTML = `<h1 class="sr">${esc(this.said())}</h1><div class="answers"><button type="button" class="pill" data-answer="next">Next</button></div>`;
    this.done = new Promise(done => { this.finish = done; });
    this.box.querySelector('[data-answer]').addEventListener('click', () => this.finish());
    this.box.addEventListener('keydown', e => { if (e.key === 'Escape' && this.box.classList.contains('ready')) this.finish(); });

    const r = this.renderer = new THREE.WebGLRenderer({antialias: !low, powerPreference: 'high-performance'});
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.setClearColor(0x020303, 1);
    r.shadowMap.enabled = !low;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.setAttribute('aria-hidden', 'true');
    r.domElement.addEventListener('webglcontextlost', () => this.finish(), {once: true});
    this.box.prepend(r.domElement);
    document.body.append(this.box);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, .05, 160);
    this.shine = this.tunnel();
    this.lit = [];
    Reveal.prototype.makeCar.call(this, look);
    this.makeBlade();
    this.makeRoad();
    this.makeGates();
    this.makeBoard();
    this.makeLights();
    this.makeSparks();

    this.fit = () => {
      r.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
      r.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.fit);
    this.fit();
    this.box.focus({preventScroll: true});
    this.start = performance.now();
    this.last = 0;
    this.draw(0);
    const tick = () => { this.frame = requestAnimationFrame(tick); this.draw((performance.now() - this.start) / 1000); };
    this.frame = requestAnimationFrame(tick);
  }

  get time() { return CLINCH_TIME; }
  get sparkTone() { return [[1.6, 1.9, 1.5], [0, .7, .25]]; }
  said() { return `${this.driver} ${this.kind === 'up' ? 'moves on to the' : 'is in'} ${this.name}, ${place(this.seed)} of ${this.left}`; }
  // The board's two pages: its first words, then the name and the line under it, each with its color.
  words() { return [[this.kind === 'up' ? 'YOU ADVANCE' : 'YOU’RE IN', '#ffffff'], [this.name, '#ffffff'], [`${this.driver}  ·  ${place(this.seed)} of ${this.left}`, '#5df29a']]; }

  // Where things stand, measured from the car: x across, y up, a along the car with the nose ahead.
  at(x, y, a) { return new THREE.Vector3(x * this.nose, y, a * this.nose); }

  // What the paint and glass reflect: green frames all the way down a dark tunnel.
  tunnel() {
    const faces = [0, 1, 2, 3, 4, 5].map(i => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#030504';
      g.fillRect(0, 0, 256, 256);
      if (i === 3) return c;
      g.fillStyle = g.strokeStyle = '#c8ffdd';
      // Bars across the roof, up the sides, and frames inside frames at either end.
      if (i === 2) { for (let y = 12; y < 256; y += 46) g.fillRect(0, y, 256, 9); g.fillStyle = '#ffffff'; g.fillRect(96, 0, 64, 256); }
      else if (i < 2) for (let x = 12; x < 256; x += 46) g.fillRect(x, 0, 8, 150);
      else for (const k of [118, 74, 44, 25]) { g.lineWidth = k / 16; g.strokeRect(128 - k, 128 - k * .9, k * 2, k * 1.15); }
      return c;
    });
    const cube = new THREE.CubeTexture(faces);
    cube.encoding = THREE.sRGBEncoding;
    cube.needsUpdate = true;
    return cube;
  }

  // ── The spoiler ──────────────────────────────────────────
  // It starts in the car's black trim. Behind the line that runs across it, it is green and has some light of its own.
  makeBlade() {
    let blade = null;
    this.car.traverse(m => { if (m.name === 'spoiler') blade = m; });
    const box = new THREE.Box3(), v = new THREE.Vector3();
    if (blade) for (const i of blade.geometry.index.array) box.expandByPoint(v.fromBufferAttribute(blade.geometry.attributes.position, i).applyMatrix4(blade.matrixWorld));
    else box.set(new THREE.Vector3(-.8, 1, -.1), new THREE.Vector3(.8, 1.2, .1)).translate(this.at(0, 0, -this.size.half + .2));
    // From its left tip to its right as the camera behind it sees them.
    this.blade = {box, from: this.nose > 0 ? box.min.x : box.max.x, to: this.nose > 0 ? box.max.x : box.min.x, a: (box.min.z + box.max.z) / 2 * this.nose, top: box.max.y};
    this.line = {value: 0};
    this.heat = {value: 0};
    // How bright the green is, the color of the line itself, and what the spoiler is ahead of the line: black, or already
    // green with the lights still off.
    this.power = {value: 1};
    this.hot = {value: new THREE.Vector3(1, 1, .85)};
    const before = {value: this.kind === 'up' ? .2 : 0};
    if (!blade) return;
    blade.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {line: this.line, heat: this.heat, power: this.power, hot: this.hot, before, tips: {value: new THREE.Vector2(this.blade.from, this.blade.to)}});
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float vAcross;\nuniform vec2 tips;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAcross = ( ( modelMatrix * vec4( position, 1.0 ) ).x - tips.x ) / ( tips.y - tips.x );');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vAcross;\nuniform float line, heat, power, before;\nuniform vec3 hot;\nvoid main() {')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float done = 1.0 - smoothstep( line - 0.012, line + 0.012, vAcross ), fresh = done * exp( ( vAcross - line ) * 5.0 ) * heat;
  diffuseColor.rgb = mix( mix( vec3( 0.010, 0.012, 0.016 ), diffuseColor.rgb, before ), diffuseColor.rgb * 0.62, done * power );
  totalEmissiveRadiance = totalEmissiveRadiance * done * power * 0.8 + vec3( 0.02, 0.75, 0.13 ) * fresh + hot * exp( - pow( ( vAcross - line ) * 60.0, 2.0 ) ) * heat * 2.2;`);
    };
    blade.material.customProgramCacheKey = () => 'clinch spoiler';
    blade.material.needsUpdate = true;
  }

  // ── The road ─────────────────────────────────────────────
  // Black and polished, so it mirrors everything that stands on it, with a line down each side and a start line ahead
  // of the car.
  makeRoad() {
    const {half} = this.size, road = new THREE.Mesh(new THREE.PlaneGeometry(120, 180), new THREE.MeshPhongMaterial({color: 0x050606, specular: 0x0c100e, shininess: 90, transparent: true, opacity: .8}));
    road.rotation.x = -Math.PI / 2;
    road.position.copy(this.at(0, 0, -50));
    road.receiveShadow = true;
    road.renderOrder = 1;
    this.mirror = new THREE.Group();
    this.mirror.scale.y = -1;
    const below = this.car.clone();
    below.traverse(m => { if (m.isMesh) { m.castShadow = false; if (m.material.transparent) m.renderOrder = -1; } });
    this.mirror.add(below);
    const c = document.createElement('canvas'), n = 22;
    c.width = n * 16; c.height = 32;
    const g = c.getContext('2d');
    for (let i = 0; i < n; i++) for (const k of [0, 1]) { g.fillStyle = (i + k) % 2 ? '#0a0b0b' : '#dfe6e2'; g.fillRect(i * 16, k * 16, 16, 16); }
    const squares = new THREE.CanvasTexture(c);
    squares.encoding = THREE.sRGBEncoding;
    squares.anisotropy = 8;
    this.paint = new THREE.MeshBasicMaterial({color: 0, map: squares, transparent: true, opacity: .8});
    this.edge = new THREE.MeshBasicMaterial({color: 0, transparent: true, opacity: .8});
    const lay = (w, l, x, a, material) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), material);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.at(x, .004, a));
      m.renderOrder = 2;
      this.scene.add(m);
    };
    lay(8.8, .8, 0, half + .85, this.paint);
    for (const x of [-4.4, 4.4]) lay(.09, 120, x, half + 8 - 60, this.edge);
    this.scene.add(road, this.mirror);
  }

  // ── The gates ────────────────────────────────────────────
  // One for every driver in the playoffs, the nearest just behind the car: a tube of light over the road, with its glow
  // round it. All of them are two draws, and two more in the road.
  makeGates() {
    const w = 4.7, h = 4.95, r = 1, position = [], across = [], index = [];
    // The glow: a band along both posts and the beam, bright in the middle and gone at its edges.
    for (const [k, d] of [[r, 1], [0, 0], [-r, -1]]) for (const [x, y] of [[-w - k, 0], [-w - k, h + k], [w + k, h + k], [w + k, 0]]) { position.push(x, y, 0); across.push(d); }
    for (const ring of [0, 4]) for (let i = 0; i < 3; i++) { const p = ring + i; index.push(p, p + 1, p + 4, p + 1, p + 5, p + 4); }
    const glow = new THREE.BufferGeometry();
    glow.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    glow.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
    glow.setIndex(index);
    const tube = this.join([[.13, h, -w, h / 2], [.13, h, w, h / 2], [w * 2 + .13, .13, 0, h]].map(([x, y, px, py]) => new THREE.BoxGeometry(x, y, .13).translate(px, py, 0)));
    const vertex = extra => `${extra ? 'attribute float across; varying float vAcross;' : ''} varying vec3 vTone; varying float vHaze;
      void main() { ${extra ? 'vAcross = across;' : ''} vTone = instanceColor; vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); vHaze = exp( - p.z * p.z * 0.00022 ); gl_Position = projectionMatrix * p; }`;
    const looks = [
      new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: vertex(true),
        fragmentShader: 'varying float vAcross; varying vec3 vTone; varying float vHaze; void main() { gl_FragColor = vec4( vTone * pow( 1.0 - abs( vAcross ), 3.2 ) * 0.5 * vHaze, 1.0 ); }'}),
      new THREE.ShaderMaterial({vertexShader: vertex(false),
        fragmentShader: 'varying vec3 vTone; varying float vHaze; void main() { float k = max( vTone.r, max( vTone.g, vTone.b ) ); gl_FragColor = vec4( ( mix( vTone, vec3( k ), 0.45 * min( k, 1.0 ) ) + vec3( 0.012, 0.014, 0.014 ) ) * vHaze, 1.0 ); }'}),
    ];
    const tones = new THREE.InstancedBufferAttribute(new Float32Array(this.count * 3), 3), m = new THREE.Matrix4();
    tones.setUsage(THREE.DynamicDrawUsage);
    this.tones = tones;
    this.gates = Array.from({length: this.count}, (_, k) => -this.size.half - 1.7 - k * 5.4);
    const places = this.places = new THREE.InstancedBufferAttribute(new Float32Array(this.count * 16), 16);
    this.gates.forEach((a, k) => m.makeTranslation(0, 0, a * this.nose).toArray(places.array, k * 16));
    for (const home of [this.scene, this.mirror]) [glow, tube].forEach((geometry, i) => {
      const mesh = new THREE.InstancedMesh(geometry, looks[i], this.count);
      Object.assign(mesh, {instanceMatrix: places, instanceColor: tones, frustumCulled: false, renderOrder: home === this.scene ? 3 - i : -2});
      home.add(mesh);
    });
  }

  join(list) {
    const out = new THREE.BufferGeometry(), position = [], index = [];
    for (const g of list) {
      const base = position.length / 3;
      position.push(...g.attributes.position.array);
      for (const i of g.index.array) index.push(base + i);
      g.dispose();
    }
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setIndex(index);
    return out;
  }

  // ── The board ────────────────────────────────────────────
  // It hangs in the first gate, over the car. Two pages in one picture: YOU'RE IN, then the format with your place.
  makeBoard() {
    const c = document.createElement('canvas'), w = c.width = 2048, h = c.height = 1024, g = c.getContext('2d'), page = h / 2;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const write = (words, y, size, color, room) => { g.fillStyle = color; do g.font = `800 ${size}px "Archivo Wide"`; while (g.measureText(words).width > w * room && (size -= 4) > 30); g.fillText(words, w / 2, y); };
    const [[first, a1], [name, a2], [line, a3]] = this.words();
    write(first.toUpperCase(), page * .52, 330, a1, .92);
    write(name.toUpperCase(), page * 1.39, 250, a2, .92);
    write(line.toUpperCase(), page * 1.77, 104, a3, .88);
    const picture = new THREE.CanvasTexture(c);
    picture.anisotropy = 8;
    const wide = 8.4, tall = 2.1, a = this.gates[0], y = 3.72;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.ShaderMaterial({
      uniforms: {picture: {value: picture}, on: {value: 0}, turn: {value: 0}, sheen: {value: -1}, glow: {value: this.kind === 'out' ? new THREE.Vector3(2, .35, .7) : new THREE.Vector3(1, 1, 1)}, cells: {value: new THREE.Vector2(288, 72)}},
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform sampler2D picture; uniform float on, turn, sheen; uniform vec3 glow; uniform vec2 cells; varying vec2 vUv;
        void main() {
          float second = step( vUv.x, turn );
          vec3 c = texture2D( picture, vec2( vUv.x, vUv.y * 0.5 + 0.5 * ( 1.0 - second ) ) ).rgb;
          vec2 f = fract( vUv * cells ) - 0.5;
          // Seen from far off the lamps run together, so they never shimmer.
          float fine = clamp( length( fwidth( vUv * cells ) ) * 1.6 - 0.3, 0.0, 1.0 ), lamp = mix( smoothstep( 0.62, 0.3, length( f ) ), 0.72, fine );
          float edge = turn > 0.0 && turn < 1.0 ? exp( - pow( ( vUv.x - turn ) * 40.0, 2.0 ) ) : 0.0;
          float glint = exp( - pow( ( vUv.x + vUv.y * 0.2 - sheen ) * 8.0, 2.0 ) );
          vec3 lit = c * ( 1.0 + glint * 0.8 ) + vec3( 0.35, 1.0, 0.55 ) * edge * glow + vec3( 0.012, 0.05, 0.026 ) * glow;
          gl_FragColor = vec4( lit * lamp * on * 1.35, 1.0 );
        }`, extensions: {derivatives: true}}));
    const shell = new THREE.Mesh(new THREE.BoxGeometry(wide + .22, tall + .22, .3), new THREE.MeshPhongMaterial({color: 0x0a0c0c, specular: 0x222826, shininess: 40}));
    shell.position.copy(this.at(0, y, a - .18));
    face.position.copy(this.at(0, y, a - .02));
    face.rotation.y = this.nose > 0 ? 0 : Math.PI;
    this.board = face.material.uniforms;
    this.scene.add(shell, face);
    this.mirror.add(shell.clone(), face.clone());
  }

  // ── The lights ───────────────────────────────────────────
  makeLights() {
    this.hemi = new THREE.HemisphereLight(0xc4d8cc, 0x0a0d0b, 0);
    const {half} = this.size, spot = (color, angle, from, to) => { const l = new THREE.SpotLight(color, 0, 0, angle, .6); l.position.copy(from); l.target.position.copy(to); this.scene.add(l, l.target); return l; };
    const key = this.key = spot(0xf4fff8, .5, this.at(-2.2, 8.6, half + 3.2), this.at(0, 0, 0));
    key.castShadow = !this.low;
    Object.assign(key.shadow, {bias: -.0004, radius: 4});
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {near: 3, far: 16});
    // The light of the gates on the back and the roof of the car.
    this.rims = [-1, 1].map(s => spot(0x8dffc0, .5, this.at(s * 3.6, 5.6, -half - 3.4), this.at(0, .5, 0)));
    // The line of sparks lights what is round it.
    this.weld = new THREE.PointLight(0xa8ffc8, 0, 5, 1.8);
    this.scene.add(this.hemi, this.weld);
    this.beams = [];
    if (this.low) return;
    for (const s of [-1, 1]) for (const k of [0, 1]) {
      const from = this.at(s * (4.9 - k * .2), 5.9, this.gates[k ? 1 : 0]);
      this.beams.push({...Crown.prototype.beam.call(this, from, this.at(s * 2, 0, half + 4), .085, new THREE.Color(k ? '#ffffff' : '#4dff9a')), side: s, phase: k * 2 + s});
    }
  }

  // ── Sparks ───────────────────────────────────────────────
  // They fly off the line across the spoiler, and then from two fountains beside the car as the lights come on.
  makeSparks() {
    const n = this.sparkCount = this.low ? 420 : 1400, geometry = new THREE.BufferGeometry();
    for (const [name, fill] of [['position', -50], ['color', 0]]) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 6).fill(fill), 3).setUsage(THREE.DynamicDrawUsage));
    // Each spark is a short streak along the way it flies.
    this.sparks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 5;
    this.sparkData = Array.from({length: n}, () => ({life: 0, v: new THREE.Vector3(), p: new THREE.Vector3()}));
    this.sparkNext = 0;
    this.scene.add(this.sparks);
  }

  spray(n, from, dir, speed, spread, fade) {
    for (let k = 0; k < n; k++) {
      const s = this.sparkData[this.sparkNext];
      this.sparkNext = (this.sparkNext + 1) % this.sparkCount;
      s.p.copy(from);
      s.v.set(dir.x + (Math.random() - .5) * spread, dir.y + (Math.random() - .5) * spread, dir.z + (Math.random() - .5) * spread).multiplyScalar(speed * (.55 + Math.random() * .7));
      Object.assign(s, {life: 1, fade: fade * (.8 + Math.random() * .6)});
    }
  }

  // Where the sparks come from.
  feedSparks(dt, t) {
    const many = this.low ? .4 : 1, line = this.line.value, {from, to, a, top} = this.blade, chance = rate => Math.floor(rate * many * dt + Math.random());
    if (this.heat.value > 0 && line > 0 && line < 1) this.spray(chance(620), new THREE.Vector3(from + (to - from) * line, top - .06, a * this.nose), this.at(-.35, .75, -1), 3.1, 1.5, 1.7);
    const since = t - this.time.bang;
    if (since > 0 && since < 2.4) for (const s of [-1, 1]) this.spray(chance(560), this.at(s * 3.1, .05, this.size.half - .4), new THREE.Vector3(0, 1, 0), 7.2, .24, .85);
  }

  stepSparks(dt, t) {
    this.feedSparks(dt, t);
    const position = this.sparks.geometry.attributes.position, color = this.sparks.geometry.attributes.color, [head, end] = this.sparkTone;
    for (let i = 0; i < this.sparkCount; i++) {
      const s = this.sparkData[i], at = i * 2;
      if (s.life <= 0) { if (position.getY(at) > -50) for (const k of [at, at + 1]) position.setXYZ(k, 0, -50, 0); continue; }
      s.life -= dt * s.fade;
      s.v.y -= 9.8 * dt;
      s.v.multiplyScalar(1 - .5 * dt);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < .01) { s.p.y = .01; s.v.y *= -.35; }
      const k = Math.max(0, s.life), tail = .024;
      position.setXYZ(at, s.p.x, s.p.y, s.p.z);
      position.setXYZ(at + 1, s.p.x - s.v.x * tail, s.p.y - s.v.y * tail, s.p.z - s.v.z * tail);
      color.setXYZ(at, k * head[0], k * head[1], k * head[2]);
      color.setXYZ(at + 1, k * end[0], k * end[1], k * end[2]);
    }
    position.needsUpdate = color.needsUpdate = true;
  }

  // ── Time ─────────────────────────────────────────────────
  // When each gate comes on. The far ones take their time and the last ones nearly run together.
  gateAt(k) {
    const [from, to] = this.time.run, u = 1 - k / (this.count - 1);
    return from + (to - from) * (1 - (1 - u) ** 1.9);
  }

  // How the format goes, told by the gates once the board has said its name.
  showFormat(t, k, tone) {
    if (k >= this.left) return tone.setScalar(0);
    const green = this.green, s = t - this.time.name - .9;
    if (this.still || s < 0) return tone.copy(green).multiplyScalar(.8);
    // The Chase: light running down the tunnel to your car, over and over.
    if (this.format === 'chase') return tone.copy(green).multiplyScalar(.3 + .95 * (1 - (k * .21 + t * .95) % 1) ** 3);
    // Elimination Style: 16, 12, 8, 4, 1. The ones who go flash red on their way out, and the last one left is gold.
    const left = KNOCKOUT.map(r => r.size).filter(n => n <= this.left).concat(1), step = this.time.cut, all = step * (left.length + 2.2), now = s % all, at = Math.min(left.length - 1, Math.floor(now / step));
    const gone = left.findIndex(n => k >= n), since = now - gone * step;
    if (gone > 0 && gone <= at) return since < .42 ? tone.copy(this.red).multiplyScalar(1.1 * (1 - since / .42)) : tone.setScalar(0);
    if (at === left.length - 1) return tone.copy(this.gold).multiplyScalar(.95);
    // They all come back from the far end for the next time round.
    return tone.copy(green).multiplyScalar(s > all && now < .5 ? .8 * clamp(now * 5 - (this.left - k) * .1, 0, 1) : .8);
  }

  setGates(t) {
    this.green ||= new THREE.Color(.1, .86, .4);
    this.red ||= new THREE.Color(1, .12, .16);
    this.gold ||= new THREE.Color(1, .74, .28);
    const tone = new THREE.Color();
    for (let k = 0; k < this.count; k++) {
      const s = t - this.gateAt(k);
      if (s < 0) tone.setScalar(0);
      // Out: the light has just come past.
      else if (k >= this.left && t < this.time.bang && s > .3) tone.copy(this.red).multiplyScalar(1.5 * Math.max(0, 1 - (s - .3) / 1.3));
      else if (t < this.time.bang) tone.copy(this.green).multiplyScalar(.5).lerp(new THREE.Color(1, 1.25, 1.1), Math.exp(-s * 5));
      else this.showFormat(t, k, tone);
      this.tones.setXYZ(k, tone.r, tone.g, tone.b);
    }
    this.tones.needsUpdate = true;
  }

  setLights(t) {
    const {run, light, bang, name} = this.time, come = clamp((t - run[0]) / (run[1] - run[0]), 0, 1), on = Crown.prototype.bang(t, bang), after = t - bang;
    const near = come ** 3, line = clamp((t - light[0]) / light[1], 0, 1);
    this.line.value = t < light[0] ? -.1 : line >= 1 ? 1.2 : line;
    // White hot while the line runs, then it cools to its green.
    this.heat.value = t < light[0] ? 0 : line < 1 ? 1 : Math.max(0, 1 - (t - light[0] - light[1]) * 2.5);
    this.weld.intensity = line > 0 && line < 1 ? 1.3 + Math.sin(t * 73) * .4 : 0;
    this.weld.position.set(this.blade.from + (this.blade.to - this.blade.from) * line, this.blade.top + .12, (this.blade.a - .18) * this.nose);
    for (const l of this.rims) l.intensity = 1.15 * near + (after > 0 ? .5 : 0);
    this.key.intensity = 2.3 * on;
    this.hemi.intensity = .03 + .1 * near + .42 * Math.min(1, on);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * (.1 + .75 * near + .35 * Math.min(1, on));
    this.paint.color.setScalar(.04 + .1 * near + .5 * Math.min(1, on));
    this.edge.color.copy(this.green).multiplyScalar(.5 * near);
    this.board.on.value = on;
    this.board.turn.value = clamp((t - name) / .5, 0, 1);
    this.board.sheen.value = t > name + 1.5 ? ((t - name - 1.5) % 4.5) / 4.5 * 2.6 - .8 : -1;
    for (const b of this.beams) {
      b.power.value = Math.min(1, on) * .8;
      const swing = this.still ? .6 : t * .5 + b.phase;
      b.aim(this.at(b.side * (1.4 + Math.sin(swing) * 2.6), 0, this.size.half + 2.4 + Math.cos(swing * .8) * 2.4));
    }
  }

  // ── The camera ───────────────────────────────────────────
  // Where it rests: low in front of the car, the board over it and the gates running away behind.
  front(p = 0) { return [this.at(-2.7 + p * 5.4, 1.05 + p * .2, this.size.half + 5.5), this.at(.12 - p * .24, 1.95, -this.size.half * .6)]; }

  shots() {
    const {half} = this.size, mix = (a, b, p) => a + (b - a) * p, {a, top} = this.blade;
    return [
      p => this.front(p),
      // Round the green spoiler, down the length of the car.
      p => [this.at(mix(-2.5, -1.5, p), top + .55, a - mix(2.2, 2.7, p)), this.at(.1, top - .22, a + .5)],
      // From above its other side, the board and the gates behind it.
      p => [this.at(mix(5, 3.6, p), mix(3.4, 2.7, p), half + mix(3.4, 4, p)), this.at(.2, 1.55, -half * .7)],
      // Along the side, near the road.
      p => [this.at(3.9, .75, mix(half + 1.8, -half - .2, p)), this.at(0, .85, mix(half * .5, -half * .5, p))],
    ];
  }

  aim(t) {
    this.list ||= this.shots();
    const {half} = this.size, {light, bang, shots, shot, run} = this.time, {a, top} = this.blade, ease = p => p * p * (3 - 2 * p);
    let pos, look;
    if (this.still) [pos, look] = this.front(.12);
    else if (t < run[1] + .3) {
      // Low off the nose, looking past the car at the light coming.
      const p = ease(clamp(t / (run[1] + .3), 0, 1));
      [pos, look] = [this.at(2.5 - 1.1 * p, 1.5 + .15 * p, half + 4.6 - .9 * p), this.at(-.5 + .4 * p, 1.42, -half - 2)];
    } else if (t < bang) {
      // Behind the spoiler, following the line across it.
      const p = ease(clamp((t - run[1] - .3) / (bang - run[1] - .3), 0, 1));
      [pos, look] = [this.at(1.35 - 1.9 * p, top + .42, a - 1.75 - .25 * p), this.at(.35 - .6 * p, top - .16, a + .25)];
    } else if (t < shots) {
      // The lights come on and the camera pulls back to take in the board.
      const e = 1 - (1 - clamp((t - bang) / 2.4, 0, 1)) ** 3, [to, at] = this.front(Math.max(0, t - bang) / (shots - bang) * .3);
      pos = this.at(-1.3, .7, half + 2.9).lerp(to, e);
      look = this.at(0, 1.75, -half * .6).lerp(at, e);
    } else {
      const s = (t - shots) / shot, i = Math.floor(s) % this.list.length, p = s - Math.floor(s);
      // The first shot carries on from where the pull back ends.
      [pos, look] = this.list[i](i || s >= this.list.length ? p : .3 + p * .7);
    }
    // The lights coming on shake it for a moment.
    const since = t - bang;
    if (!this.still && since > 0 && since < .5) { const k = (1 - since / .5) ** 2 * .05; pos = pos.clone().add(new THREE.Vector3(Math.sin(t * 91) * k, Math.sin(t * 77 + 1) * k, Math.sin(t * 83 + 2) * k)); }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  // With less motion it opens on the finished picture and stays there.
  draw(time) {
    const t = this.still ? this.time.shots : time, dt = Math.min(.05, Math.max(0, t - this.last));
    this.last = t;
    this.setGates(t);
    this.setLights(t);
    this.stepSparks(dt, t);
    this.aim(t);
    if (!this.box.classList.contains('ready') && t >= this.time.ready) {
      this.box.classList.add('ready');
      this.box.querySelector('[data-answer]').focus({preventScroll: true});
    }
    this.renderer.render(this.scene, this.camera);
  }

  close() {
    cancelAnimationFrame(this.frame);
    removeEventListener('resize', this.fit);
    this.scene.traverse(m => {
      if (m.geometry) m.geometry.dispose();
      for (const material of [].concat(m.material || [])) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); for (const u of Object.values(material.uniforms || {})) if (u.value?.isTexture) u.value.dispose(); material.dispose(); }
    });
    this.shine.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.box.remove();
  }
}

// ── Out ──────────────────────────────────────────────────
// Knocked out of Elimination Style. It opens where the others end: your car under its gate, the lights of the round
// running away behind it. The gates of the four who are out go red one after another, up to yours, and the rest pull
// away down the road without you. The green runs back off your spoiler and leaves it black. Then every light goes, one
// white lamp comes on over the car, and the board says it.
const KNOCKOUT_TIME = {red: [.9, .28], leave: 1.95, drain: [3.6, 1.05], bang: 5.2, name: 6.7, ready: 7, shots: 10.4, shot: 6.4};

class Knockout extends Clinch {
  get time() { return KNOCKOUT_TIME; }
  get sparkTone() { return [[2, 1.1, .5], [.9, .16, .03]]; }
  said() { return `${this.driver} is out of the playoffs in the ${this.name}, ${place(this.seed)} of ${this.count}`; }
  words() { return [['ELIMINATED', '#ff4a4f'], [this.name, '#ffffff'], [`${this.driver}  ·  ${place(this.seed)} of ${this.count}`, '#b9c0c4']]; }

  // The gates nearest you are the ones who are out.
  get gone() { return this.count - this.left; }
  redAt(k) { const [from, step] = this.time.red; return from + (this.gone - 1 - k) * step; }

  // A lamp with a bad contact: mostly on, then not. Never faster than about three times a second.
  flicker(t) { return this.still ? 1 : .82 + .18 * Math.sin(t * 2.1) - (Math.sin(t * 1.7) * Math.sin(t * .63 + 1) > .62 ? .5 : 0); }

  setGates(t) {
    this.green ||= new THREE.Color(.1, .86, .4);
    this.red ||= new THREE.Color(1, .12, .16);
    const tone = new THREE.Color(), {leave, bang} = this.time, away = Math.max(0, t - leave), run = 7 * away ** 2 + 12 * away ** 3;
    for (let k = 0; k < this.count; k++) {
      if (k < this.gone) {
        const s = t - this.redAt(k);
        if (s < 0) tone.copy(this.green).multiplyScalar(.8);
        else if (t < bang) tone.copy(this.red).multiplyScalar(.5 + .8 * Math.exp(-s * 4));
        // Only yours keeps any light, and not much of it.
        else tone.copy(this.red).multiplyScalar(k ? 0 : .34 * this.flicker(t));
      } else {
        tone.copy(this.green).multiplyScalar(t < bang ? .8 : 0);
        this.places.array[k * 16 + 14] = (this.gates[k] - run) * this.nose;
      }
      this.tones.setXYZ(k, tone.r, tone.g, tone.b);
    }
    this.tones.needsUpdate = true;
    if (away && t < bang + .1) this.places.needsUpdate = true;
  }

  setLights(t) {
    const {drain, leave, bang, name} = this.time, on = Crown.prototype.bang(t, bang), after = t >= bang, line = clamp((t - drain[0]) / drain[1], 0, 1);
    // How much of the round's light is still round the car.
    const near = after ? 0 : 1 - .72 * clamp((t - leave) / 1.1, 0, 1), red = after ? 0 : clamp((t - this.redAt(0)) * 4, 0, 1);
    this.line.value = line <= 0 ? 1.2 : line >= 1 ? -.2 : 1 - line;
    this.heat.value = line > 0 && line < 1 ? .85 : 0;
    this.power.value = line > 0 && line < 1 ? .5 + .5 * Math.abs(Math.sin(t * 9)) : 1;
    this.hot.value.set(1, .5, .22);
    this.weld.color.setRGB(1, .42, .2);
    this.weld.intensity = line > 0 && line < 1 ? 1.1 : 0;
    this.weld.position.set(this.blade.to + (this.blade.from - this.blade.to) * line, this.blade.top + .12, (this.blade.a - .18) * this.nose);
    for (const l of this.rims) { l.color.setRGB(.55, 1, .75).lerp(new THREE.Color(1, .16, .16), red); l.intensity = after ? 0 : 1.1 - .55 * red; }
    this.key.color.setRGB(.93, .96, 1);
    // The lamp hangs right over the car and lights little else.
    if (after && !this.over) { this.over = true; this.key.position.copy(this.at(-.7, 8.2, .8)); this.key.angle = .36; this.key.penumbra = .85; }
    this.key.intensity = after ? 2.5 * on : 1.1 * near;
    this.hemi.intensity = after ? .16 * Math.min(1, on) : .3 * near;
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * (after ? .28 * Math.min(1, on) : .15 + .7 * near);
    this.paint.color.setScalar(after ? .12 : .1 + .28 * near);
    this.edge.color.copy(this.green).lerp(this.red, red).multiplyScalar(after ? 0 : .5 * near);
    this.board.on.value = after ? on * (t < bang + 1.1 ? 1 : .85 + .15 * this.flicker(t)) : 0;
    this.board.turn.value = clamp((t - name) / .5, 0, 1);
  }

  // Off the line as the green goes, then a shower from the gate as it shorts out, and now and then a few more.
  feedSparks(dt, t) {
    const many = this.low ? .4 : 1, {from, to, a, top} = this.blade, {drain, bang} = this.time, line = (t - drain[0]) / drain[1], chance = rate => Math.floor(rate * many * dt + Math.random());
    if (this.still) return;
    if (line > 0 && line < 1) this.spray(chance(260), new THREE.Vector3(to + (from - to) * line, top - .06, a * this.nose), this.at(.3, .5, -1), 2.2, 1.4, 1.5);
    const since = t - bang;
    if (since > 0 && since < 1.1) for (const s of [-1, 1]) this.spray(chance(460 * (1 - since / 1.1)), this.at(s * 4.6, 4.95, this.gates[0]), this.at(-s * .35, .1, .5), 2.6, 1.5, .8);
    else if (since > 2 && since % 4.3 < .16) this.spray(chance(300), this.at(4.6, 4.95, this.gates[0]), this.at(-.3, .1, .4), 2, 1.5, .8);
  }

  front(p = 0) { return [this.at(1.9 - p * 1.6, 1.25 + p * .5, this.size.half + 5.9 + p * 1.5), this.at(-.1, 1.95, -this.size.half * .6)]; }

  shots() {
    const {half} = this.size, mix = (a, b, p) => a + (b - a) * p, {a, top} = this.blade;
    return [
      p => this.front(p),
      // Round the black spoiler.
      p => [this.at(mix(2.4, 1.3, p), top + .6, a - mix(2.3, 2.8, p)), this.at(-.1, top - .22, a + .5)],
      // Leaving it there: one car in one pool of light, smaller and smaller in the dark.
      p => [this.at(mix(-1.8, -2.6, p), mix(1.4, 2.6, p), half + mix(7.6, 14, p)), this.at(0, mix(2, 1.8, p), -1)],
    ];
  }

  aim(t) {
    this.list ||= this.shots();
    const {half} = this.size, {drain, bang, shots, shot} = this.time, {a, top} = this.blade, ease = p => p * p * (3 - 2 * p), cut = drain[0] - .3;
    let pos, look;
    if (this.still) [pos, look] = this.front(.25);
    else if (t < cut) {
      // Beside the nose, looking back past the car as the others go.
      const p = ease(clamp(t / cut, 0, 1));
      [pos, look] = [this.at(2.9 - .7 * p, 1.6 + .1 * p, half + 5.2 - .9 * p), this.at(-.7 + .5 * p, 1.5, -half - 2)];
    } else if (t < bang) {
      const p = ease(clamp((t - cut) / (bang - cut), 0, 1));
      [pos, look] = [this.at(-.9 + 1.5 * p, top + .44, a - 1.8 - .3 * p), this.at(-.2 + .4 * p, top - .16, a + .25)];
    } else if (t < shots) {
      const e = 1 - (1 - clamp((t - bang) / 3.4, 0, 1)) ** 3, [to, at] = this.front((t - bang) / (shots - bang) * .3);
      pos = this.at(1.2, .8, half + 3.4).lerp(to, e);
      look = this.at(0, 1.75, -half * .6).lerp(at, e);
    } else {
      const s = (t - shots) / shot, i = Math.floor(s) % this.list.length, p = s - Math.floor(s);
      [pos, look] = this.list[i](i || s >= this.list.length ? p : .3 + p * .7);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }
}
