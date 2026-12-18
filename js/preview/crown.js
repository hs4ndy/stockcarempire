// The Premier Cup championship. Right after the season's last race, before the shop: your car stands on a round black
// stage in the dark. One light finds it, the ring round the stage runs in your colors, and the wall behind wakes up
// with CHAMPIONS and your team's name. The trophy rises out of the floor on a column of light in front of the car, and
// as it locks in place the confetti cannons fire: reflective gold and silver, your team's colors, and ribbons, with
// fountains of sparks at the front of the stage. It keeps falling, onto the stage, the floor and the car, until you
// press Next. Loaded by js/preview/career.js only when you win it. Borrows the car and its studio from reveal.js.

// Seconds from the start.
const CROWN_TIME = {key: .35, ring: 1.3, wall: 2.1, rise: [2.6, 3.1], bang: 5.85, ready: 6.9, shots: 9.4, shot: 4.4, volley: 7.5};

class Crown {
  constructor(look, {still = false, low = false, team = {}} = {}) {
    this.still = still;
    this.low = low;
    this.team = team;
    this.box = Object.assign(document.createElement('div'), {id: 'crown', className: 'reveal crown'});
    this.box.innerHTML = `<h1 class="sr">${esc(team.name || '')}, ${SERIES[2].name} champions</h1><div class="answers"><button type="button" class="pill" data-answer="next">Next</button></div>`;
    // Next takes the photo for the champions' paper if the camera has not pulled back for it yet.
    this.done = new Promise(done => { this.finish = () => { if (!this.photo && this.fired) try { this.renderer.render(this.scene, this.camera); this.snap(); } catch {} done(); }; });
    this.box.querySelector('[data-answer]').addEventListener('click', () => this.finish());
    this.box.addEventListener('keydown', e => { if (e.key === 'Escape' && this.box.classList.contains('ready')) this.finish(); });

    const r = this.renderer = new THREE.WebGLRenderer({antialias: !low, powerPreference: 'high-performance'});
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.setClearColor(0x030304, 1);
    r.shadowMap.enabled = !low;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.setAttribute('aria-hidden', 'true');
    r.domElement.addEventListener('webglcontextlost', () => this.finish(), {once: true});
    this.box.prepend(r.domElement);
    document.body.append(this.box);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x030304, .03);
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, .05, 140);
    this.shine = Reveal.prototype.studio.call(this);
    this.env = this.environment();
    this.lit = [];
    Reveal.prototype.makeCar.call(this, look);
    this.colors = this.palette(look);
    this.makeStage();
    this.makeTrophy();
    this.makeWall();
    this.makeLights();
    this.makeConfetti();
    this.makeRibbons();
    this.makeSparks();

    this.fit = () => {
      r.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
      r.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.fit);
    this.fit();
    this.start = performance.now();
    this.last = 0;
    this.draw(0);
    const tick = () => { this.frame = requestAnimationFrame(tick); this.draw((performance.now() - this.start) / 1000); };
    this.frame = requestAnimationFrame(tick);
  }

  at(x, y, a) { return new THREE.Vector3(x * this.nose, y, a * this.nose); }

  // Your colors for the ring, the wall and the confetti: the car's body, its stripe and its number.
  palette(look) {
    const team = new THREE.Color(look.color || '#c91f39'), list = [team];
    for (const hex of [look.stripeColor, look.numberColor]) {
      if (!hex) continue;
      const c = new THREE.Color(hex);
      if (!list.some(o => Math.abs(o.r - c.r) + Math.abs(o.g - c.g) + Math.abs(o.b - c.b) < .25)) list.push(c);
    }
    return {team, list, gold: new THREE.Color('#f4c35a'), silver: new THREE.Color('#e9eef4')};
  }

  // Reflections for the trophy and the metal confetti: a dark hall with soft boxes overhead, warm bars round the walls
  // and a panel in your color, all brighter than white, so polished metal has something to catch.
  environment() {
    const hall = new THREE.Scene(), panel = (w, h, x, y, z, color, power) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color, side: THREE.DoubleSide}));
      m.material.color.multiplyScalar(power);
      m.position.set(x, y, z);
      m.lookAt(0, 1, 0);
      hall.add(m);
    };
    hall.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({color: 0x0a0b0d, side: THREE.BackSide})));
    panel(10, 4, 0, 14, 0, 0xffffff, 5);
    panel(3, 9, 12, 5, 4, 0xfff1d6, 3);
    panel(3, 9, -12, 5, -4, 0xfff1d6, 3);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; panel(1.2, 7, Math.cos(a) * 16, 3, Math.sin(a) * 16, 0xffc766, 2.2); }
    panel(8, 3, 0, 2, -15, this.team.color || 0xc91f39, 2);
    panel(30, 30, 0, -6, 0, 0x16181b, 1);
    const maker = new THREE.PMREMGenerator(this.renderer), made = maker.fromScene(hall, .03).texture;
    maker.dispose();
    hall.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
    return made;
  }

  // ── The stage ────────────────────────────────────────────
  // A low black drum under the car with a polished top that mirrors it, a gold lip, and a ring of lights round its
  // side. The hall floor round it is dark gloss.
  makeStage() {
    const {half} = this.size, R = this.radius = Math.max(half + .95, 3.4), H = this.high = .36;
    this.car.position.y += H;
    this.car.updateMatrixWorld(true);
    const top = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshPhongMaterial({color: 0x060708, specular: 0x2a2d31, shininess: 90, transparent: true, opacity: .84}));
    top.rotation.x = -Math.PI / 2;
    top.position.y = H;
    top.receiveShadow = true;
    top.renderOrder = 1;
    const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R + .05, H, 96, 1, true), new THREE.MeshStandardMaterial({color: 0x0b0c0e, metalness: .4, roughness: .45, envMap: this.env}));
    side.position.y = H / 2;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R, .028, 8, 160), new THREE.MeshStandardMaterial({color: 0xe8b04a, metalness: 1, roughness: .22, envMap: this.env}));
    lip.rotation.x = Math.PI / 2;
    lip.position.y = H;
    // The car upside down under the polished top: its reflection.
    this.mirror = new THREE.Group();
    this.mirror.position.y = 2 * H;
    this.mirror.scale.y = -1;
    const below = this.car.clone();
    below.traverse(m => { if (m.isMesh) { m.castShadow = false; if (m.material.transparent) m.renderOrder = -1; } });
    this.mirror.add(below);
    // The ring of lights: small lamps set into the side, each lit on its own.
    const n = this.ringCount = this.low ? 72 : 120, lamp = new THREE.BoxGeometry(.16, .09, .03);
    this.ring = new THREE.InstancedMesh(lamp, new THREE.MeshBasicMaterial({toneMapped: false}), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
      m.compose(new THREE.Vector3(Math.sin(a) * (R + .03), H * .5, Math.cos(a) * (R + .03)), q, s);
      this.ring.setMatrixAt(i, m);
      this.ring.setColorAt(i, new THREE.Color(0));
    }
    // The hall floor, and a soft glow where the ring meets it.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(48, 80), new THREE.MeshPhongMaterial({color: 0x060708, specular: 0x17191c, shininess: 60}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const glow = new THREE.Mesh(new THREE.RingGeometry(R, R + 1.6, 128), new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {power: {value: 0}, tint: {value: this.colors.team.clone()}, inner: {value: R}, outer: {value: R + 1.6}},
      vertexShader: 'varying float vR; void main() { vR = length( position.xy ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform float power, inner, outer; uniform vec3 tint; varying float vR; void main() { float k = 1.0 - ( vR - inner ) / ( outer - inner ); gl_FragColor = vec4( tint * pow( clamp( k, 0.0, 1.0 ), 2.6 ) * power * 0.3, 1.0 ); }'}));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = .003;
    this.glow = glow.material.uniforms;
    this.scene.add(floor, glow, side, top, lip, this.mirror, this.ring);
  }

  // ── The trophy ───────────────────────────────────────────
  // The Premier Cup championship trophy, silver and gold, on a black column that rises out of the floor in front of
  // the car's nose inside a shaft of light.
  makeTrophy() {
    const model = SC_TROPHY_MODELS['premier-championship'], tall = .98, k = tall / 3.085;
    const looks = {
      silver: new THREE.MeshStandardMaterial({color: 0xe4e9ef, metalness: 1, roughness: .13, envMap: this.env, envMapIntensity: 1.25}),
      gold: new THREE.MeshStandardMaterial({color: 0xf0b95a, metalness: 1, roughness: .2, envMap: this.env, envMapIntensity: 1.3}),
      dark: new THREE.MeshStandardMaterial({color: 0x0d0f12, metalness: .3, roughness: .28, envMap: this.env}),
    };
    const cup = new THREE.Group();
    for (const part of model.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3));
      g.setIndex(part.indices);
      const mesh = new THREE.Mesh(g, looks[part.material] || looks.silver);
      mesh.castShadow = true;
      cup.add(mesh);
    }
    cup.scale.setScalar(k);
    const column = .96, spot = this.trophyAt = this.at(0, 0, this.radius + 1.15);
    const lift = new THREE.Group(), post = new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, column, 48), new THREE.MeshStandardMaterial({color: 0x0a0b0d, metalness: .5, roughness: .3, envMap: this.env}));
    post.position.y = column / 2;
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.TorusGeometry(.22, .018, 8, 64), looks.gold);
    cap.rotation.x = Math.PI / 2;
    cap.position.y = column;
    cup.position.y = column + .005;
    lift.add(post, cap, cup);
    lift.position.copy(spot);
    this.column = column;
    this.lift = lift;
    this.cup = cup;
    this.looks = looks;
    // The shaft of light the trophy rises through, and the hole in the floor it comes from.
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.42, .5, 7, 48, 1, true), new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {power: {value: 0}},
      vertexShader: 'varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vSide = normalize( normalMatrix * normal ); vLook = normalize( - p.xyz ); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float power; varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { float face = pow( abs( dot( vSide, vLook ) ), 1.6 ); gl_FragColor = vec4( vec3( 1.0, 0.86, 0.55 ) * face * pow( vUv.y, 1.8 ) * power * 0.55, 1.0 ); }'}));
    shaft.position.copy(spot).setY(3.5);
    const well = new THREE.Mesh(new THREE.CircleGeometry(.5, 48), new THREE.MeshBasicMaterial({color: 0xffd889, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false}));
    well.rotation.x = -Math.PI / 2;
    well.position.copy(spot).setY(.004);
    this.shaft = shaft.material.uniforms.power;
    this.well = well.material;
    // The trophy and its column in the floor's gloss.
    this.trophyMirror = new THREE.Group();
    this.trophyMirror.scale.y = -1;
    this.trophyMirror.add(lift.clone());
    this.scene.add(lift, this.trophyMirror, shaft, well);
  }

  // ── The wall ─────────────────────────────────────────────
  // A curved LED wall behind the car. It wipes on from the middle: CHAMPIONS across it, your team and the year under
  // it, between bands of your color. A sheen of light runs across it now and then.
  makeWall() {
    const c = document.createElement('canvas'), w = c.width = 4096, h = c.height = 1024, g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const team = `#${this.colors.team.getHexString()}`;
    for (const y of [h * .1, h * .86]) {
      const band = g.createLinearGradient(0, 0, w, 0);
      band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(.2, team); band.addColorStop(.8, team); band.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = band;
      g.fillRect(0, y, w, h * .035);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff4dc';
    g.font = '800 330px "Archivo Wide"';
    g.fillText('CHAMPIONS', w / 2, h * .44, w * .9);
    g.font = '800 96px "Archivo Wide"';
    g.fillStyle = '#f4c35a';
    g.fillText(`${(this.team.name || '').toUpperCase()}  ·  YEAR ${this.team.year || 1}`, w / 2, h * .72, w * .8);
    // Read as it is and sent out as it is: the wall's colors are the picture's own.
    const picture = new THREE.CanvasTexture(c);
    picture.anisotropy = 8;
    const arc = 1.75, wall = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 6.4, 96, 1, true, Math.PI - arc / 2, arc), new THREE.ShaderMaterial({side: THREE.BackSide,
      uniforms: {picture: {value: picture}, on: {value: 0}, sheen: {value: -1}, cells: {value: new THREE.Vector2(640, 160)}},
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform sampler2D picture; uniform float on, sheen; uniform vec2 cells; varying vec2 vUv;
        void main() {
          vec2 uv = vec2( 1.0 - vUv.x, vUv.y );
          vec2 cell = ( floor( uv * cells ) + 0.5 ) / cells;
          vec3 c = texture2D( picture, cell ).rgb;
          vec2 f = fract( uv * cells ) - 0.5;
          float dot = smoothstep( 0.5, 0.28, length( f ) );
          float wipe = smoothstep( on * 0.62, on * 0.62 - 0.08, abs( uv.x - 0.5 ) );
          float glint = exp( -pow( ( uv.x + uv.y * 0.35 - sheen ) * 9.0, 2.0 ) );
          vec3 lit = c * ( 1.0 + glint * 1.6 ) + vec3( 0.025, 0.027, 0.03 );
          gl_FragColor = vec4( lit * dot * wipe * 1.35, 1.0 );
        }`}));
    wall.position.y = 3.3;
    // The wall stands right behind the car as the wide shot after the bang sees it.
    const from = this.wide(), d = new THREE.Vector3(-from.x, 0, -from.z).normalize();
    wall.rotation.y = Math.atan2(-d.x, -d.z);
    this.wall = wall.material.uniforms;
    this.scene.add(wall);
  }

  // Where the camera ends up after the bang: up and back from the trophy, the whole stage before it.
  wide() { return this.at(-3, 4.3, this.radius + 1.15 + 7.45); }

  // ── The lights ───────────────────────────────────────────
  // One warm light straight down on the car, two from behind for its edges, and six moving beams on the rig above that
  // sweep the stage in gold and your color. The beams are light in the haze, drawn, not lamps.
  makeLights() {
    this.hemi = new THREE.HemisphereLight(0x9aa7ba, 0x08090b, 0);
    const key = this.key = new THREE.SpotLight(0xfff0d8, 0, 0, .46, .5);
    key.position.copy(this.at(0, 9, .4));
    key.target.position.copy(this.at(0, 0, .6));
    key.castShadow = !this.low;
    Object.assign(key.shadow, {bias: -.0004, radius: 4});
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {near: 4, far: 14});
    const rim = (x, a) => { const l = new THREE.SpotLight(0xdfe8ff, 0, 0, .42, .6); l.position.copy(this.at(x, 6, a)); l.target.position.copy(this.at(0, .6, 0)); this.scene.add(l, l.target); return l; };
    this.rims = [rim(-5, -6), rim(5, -6)];
    // A light on the trophy so it gleams as it rises.
    this.cupLight = new THREE.PointLight(0xffe2b0, 0, 6, 1.6);
    this.cupLight.position.copy(this.trophyAt).add(new THREE.Vector3(0, 2.4, 0)).add(this.at(0, 0, 1.4));
    this.scene.add(this.hemi, key, key.target, this.cupLight);
    // The shaft of the key light.
    this.keyBeam = this.beam(key.position, key.target.position, .46, new THREE.Color('#ffe6c0'));
    this.beams = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6 - .5) * 2.4 + Math.PI, from = this.at(Math.sin(a) * 9, 9.5, Math.cos(a) * 9);
      const tint = i % 2 ? this.colors.team.clone().lerp(new THREE.Color(1, 1, 1), .15) : new THREE.Color('#ffd27a');
      this.beams.push({...this.beam(from, this.at(0, 0, 0), .12, tint), from, phase: i * 1.3, side: i % 2 ? 1 : -1});
    }
  }

  beam(from, to, angle, tint) {
    const length = 16, cone = new THREE.ConeGeometry(Math.tan(angle * .85) * length, length, 40, 1, true);
    cone.translate(0, -length / 2, 0);
    const mesh = new THREE.Mesh(cone, new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: {power: {value: 0}, tint: {value: tint}},
      vertexShader: 'varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vSide = normalize( normalMatrix * normal ); vLook = normalize( - p.xyz ); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float power; uniform vec3 tint; varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { float face = pow( abs( dot( vSide, vLook ) ), 2.2 ); gl_FragColor = vec4( tint * face * mix( 0.05, 1.0, pow( vUv.y, 1.5 ) ) * power * 0.16, 1.0 ); }'}));
    mesh.position.copy(from);
    mesh.renderOrder = 3;
    const aim = to => mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(mesh.position).normalize());
    aim(to);
    this.scene.add(mesh);
    return {mesh, power: mesh.material.uniforms.power, aim};
  }

  // ── Confetti ─────────────────────────────────────────────
  // Small paper squares and strips: one set of polished gold and silver, one set in your colors. Each flies, slows in
  // the air, flutters down turning over, and lies where it lands: the stage, the floor, the car's roof and hood.
  makeConfetti() {
    const count = this.low ? [900, 650] : [2600, 1700], shape = new THREE.PlaneGeometry(.055, .032);
    const foil = new THREE.MeshStandardMaterial({metalness: 1, roughness: .26, envMap: this.env, envMapIntensity: 1.5, side: THREE.DoubleSide});
    const paper = new THREE.MeshStandardMaterial({metalness: .25, roughness: .5, envMap: this.env, side: THREE.DoubleSide});
    this.bits = [];
    this.flakes = [foil, paper].map((material, set) => {
      const mesh = new THREE.InstancedMesh(shape, material, count[set]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < count[set]; i++) {
        const tone = set ? this.colors.list[i % this.colors.list.length].clone() : (i % 5 < 3 ? this.colors.gold : this.colors.silver).clone();
        tone.offsetHSL(0, 0, (Math.random() - .5) * .08);
        mesh.setColorAt(i, tone);
        this.bits.push({mesh, i, live: false, rest: false, p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), age: 0, wide: .7 + Math.random() * .7, swing: Math.random() * 6.28, flat: Math.random() * 6.28});
      }
      this.scene.add(mesh);
      return mesh;
    });
    this.hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const b of this.bits) b.mesh.setMatrixAt(b.i, this.hide);
    this.free = [...this.bits].sort(() => Math.random() - .5);
    this.landed = [];
    this.heights = this.roofMap();
    this.pending = [];
  }

  // How high the car's body is under each point, on a 10 cm grid, so confetti can settle on it.
  roofMap() {
    const box = new THREE.Box3().setFromObject(this.car), cell = .1, x0 = box.min.x, z0 = box.min.z, nx = Math.ceil((box.max.x - x0) / cell) + 1, nz = Math.ceil((box.max.z - z0) / cell) + 1;
    const top = new Float32Array(nx * nz), v = new THREE.Vector3();
    this.car.traverse(m => {
      if (!m.isMesh || !m.visible || m.material.transparent) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        const k = Math.round((v.z - z0) / cell) * nx + Math.round((v.x - x0) / cell);
        if (v.y > top[k]) top[k] = v.y;
      }
    });
    return (x, z) => {
      const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
      return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : top[j * nx + i];
    };
  }

  // Where a piece comes to rest under (x, z).
  ground(x, z) {
    const r = Math.hypot(x, z), stage = r < this.radius ? this.high : 0;
    const t = this.trophyAt, dt = Math.hypot(x - t.x, z - t.z), column = dt < .3 && this.lift.position.y > -.1 ? this.lift.position.y + this.column : 0;
    return Math.max(stage, this.heights(x, z), column) + .004;
  }

  // n pieces leave from a point, thrown along dir with some spread.
  fire(n, from, dir, speed, spread) {
    for (let k = 0; k < n; k++) {
      let b = this.free.pop();
      // Out of paper: the oldest piece lying on the floor is used again.
      if (!b) { b = this.landed.shift(); if (!b) return; }
      const d = dir.clone().add(new THREE.Vector3((Math.random() - .5) * spread, (Math.random() - .5) * spread * .6, (Math.random() - .5) * spread)).normalize();
      b.p.copy(from).add(new THREE.Vector3((Math.random() - .5) * .25, (Math.random() - .5) * .25, (Math.random() - .5) * .25));
      b.v.copy(d).multiplyScalar(speed * (.65 + Math.random() * .55));
      b.q.setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
      b.spin.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize();
      b.rate = 6 + Math.random() * 10;
      Object.assign(b, {live: true, rest: false, age: 0});
    }
  }

  // Confetti let go from high above, drifting straight down over the stage.
  snow(n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * (this.radius + 3.5);
      this.fire(1, new THREE.Vector3(Math.cos(a) * r, 8 + Math.random() * 2, Math.sin(a) * r), new THREE.Vector3(0, -1, 0), .6, 1.4);
    }
  }

  // The cannons: four round the stage, thrown up and in over the car, with a drop from the rig above.
  volley(scale = 1) {
    const R = this.radius + .5;
    for (const [x, a, n] of [[-R * .75, R * .7, 520], [R * .75, R * .7, 520], [-R * .8, -R * .6, 420], [R * .8, -R * .6, 420]]) {
      const from = this.at(x, .5, a), to = new THREE.Vector3(-from.x * .35, 9, -from.z * .35).sub(from).normalize();
      this.fire(Math.round(n * scale * (this.low ? .45 : 1)), from, to, 15, .55);
    }
    this.snow(Math.round(260 * scale * (this.low ? .45 : 1)));
  }

  stepConfetti(dt) {
    const g = 9.8, up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
    const touched = new Set();
    for (const b of this.bits) {
      if (!b.live || b.rest) continue;
      b.age += dt;
      // Thrown, the paper flies; after half a second it catches the air and falls slowly, swinging as it goes.
      const air = .12 + 7.5 * Math.min(1, Math.max(0, (b.age - .35) / .7)) * b.wide, speed = b.v.length();
      b.v.y -= g * dt;
      b.v.addScaledVector(b.v, -Math.min(.9, air * speed * dt));
      const swing = Math.min(1, b.age / 1.2);
      b.p.addScaledVector(b.v, dt);
      b.p.x += Math.sin(b.age * 3.1 + b.swing) * .55 * swing * dt;
      b.p.z += Math.cos(b.age * 2.6 + b.swing) * .55 * swing * dt;
      q.setFromAxisAngle(b.spin, b.rate * dt * (.4 + swing * .6));
      b.q.multiply(q);
      const floor = b.v.y < 0 ? this.ground(b.p.x, b.p.z) : -1;
      if (b.p.y <= floor) {
        // It lies flat where it fell, turned any way.
        b.p.y = floor;
        b.q.setFromAxisAngle(up, b.flat).multiply(q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
        b.rest = true;
        if (floor < .02) this.landed.push(b);
      }
      m.compose(b.p, b.q, one);
      b.mesh.setMatrixAt(b.i, m);
      touched.add(b.mesh);
    }
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
  }

  // ── Ribbons ──────────────────────────────────────────────
  // Long curls of foil, gold, silver and your color, that come down slowly from the rig, turning.
  makeRibbons() {
    const n = this.low ? 10 : 26, turns = 34, strip = new THREE.BufferGeometry(), pos = [], index = [];
    for (let i = 0; i <= turns * 6; i++) {
      const t = i / (turns * 6), a = t * turns * .9, y = -t * 1.3, r = .07 + .02 * Math.sin(t * 9);
      for (const s of [-1, 1]) pos.push(Math.cos(a) * r + s * .012 * Math.cos(a), y + s * .018, Math.sin(a) * r + s * .012 * Math.sin(a));
      if (i) { const k = i * 2; index.push(k - 2, k - 1, k, k, k - 1, k + 1); }
    }
    strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    strip.setIndex(index);
    strip.computeVertexNormals();
    this.ribbonShape = strip;
    const tones = [this.colors.gold, this.colors.silver, this.colors.team];
    this.ribbons = [];
    for (let i = 0; i < n; i++) {
      const material = new THREE.MeshStandardMaterial({color: tones[i % 3], metalness: i % 3 === 2 ? .45 : 1, roughness: .25, envMap: this.env, side: THREE.DoubleSide});
      const mesh = new THREE.Mesh(strip, material);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ribbons.push({mesh, at: 0, x: 0, z: 0, fall: 0, turn: 0});
    }
  }

  dropRibbons(time) {
    for (const [k, r] of this.ribbons.entries()) {
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * (this.radius + 2);
      Object.assign(r, {down: false, at: time + k * .08 + Math.random() * .5, x: Math.cos(a) * d, z: Math.sin(a) * d, fall: .9 + Math.random() * .5, turn: (Math.random() - .5) * 2, tilt: (Math.random() - .5) * .6});
    }
  }

  stepRibbons(time) {
    for (const r of this.ribbons) {
      if (!r.fall) continue;
      const s = time - r.at;
      r.mesh.visible = s > 0;
      if (s <= 0) continue;
      // A curl hangs 1.3 m from its top. Once its foot reaches the ground it lies down along it.
      const top = 9.5 - s * r.fall, under = this.ground(r.x, r.z);
      if (r.down) continue;
      if (top <= under + 1.3) {
        r.down = true;
        r.mesh.position.set(r.mesh.position.x, under + .08, r.mesh.position.z);
        r.mesh.rotation.set(0, r.mesh.rotation.y, Math.PI / 2);
        continue;
      }
      r.mesh.position.set(r.x + Math.sin(s * 1.3 + r.turn) * .3, top, r.z + Math.cos(s * 1.1) * .3);
      r.mesh.rotation.set(r.tilt, s * r.turn * 1.5, Math.sin(s * 1.7) * .25);
    }
  }

  // ── Sparks ───────────────────────────────────────────────
  // Two fountains of sparks at the front of the stage, for the first seconds after the bang and with each volley.
  makeSparks() {
    const n = this.sparkCount = this.low ? 500 : 1400, c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'), dot = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    dot.addColorStop(0, 'rgba(255,255,255,1)'); dot.addColorStop(.25, 'rgba(255,226,160,.9)'); dot.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = dot;
    g.fillRect(0, 0, 64, 64);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-50), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({size: .09, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}));
    this.sparks.frustumCulled = false;
    this.sparkData = Array.from({length: n}, () => ({life: 0, v: new THREE.Vector3(), p: new THREE.Vector3()}));
    this.sparkNext = 0;
    this.fountains = [this.at(-this.radius * .62, this.high, this.radius * .78), this.at(this.radius * .62, this.high, this.radius * .78)];
    this.flowing = 0;
    this.scene.add(this.sparks);
  }

  stepSparks(dt, time) {
    const pos = this.sparks.geometry.attributes.position, col = this.sparks.geometry.attributes.color;
    if (time < this.flowing) {
      const born = Math.round((this.low ? 220 : 520) * dt);
      for (const from of this.fountains) for (let k = 0; k < born; k++) {
        const s = this.sparkData[this.sparkNext];
        this.sparkNext = (this.sparkNext + 1) % this.sparkCount;
        s.p.copy(from);
        s.v.set((Math.random() - .5) * 1.1, 6.5 + Math.random() * 2.2, (Math.random() - .5) * 1.1);
        s.life = 1;
      }
    }
    for (let i = 0; i < this.sparkCount; i++) {
      const s = this.sparkData[i];
      if (s.life <= 0) { pos.setXYZ(i, 0, -50, 0); continue; }
      s.life -= dt / (.9 + (i % 7) * .06);
      s.v.y -= 9.8 * dt;
      s.v.multiplyScalar(1 - .6 * dt);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < 0) s.life = 0;
      pos.setXYZ(i, s.p.x, s.p.y, s.p.z);
      const k = Math.max(0, s.life);
      col.setXYZ(i, k * 1.6, k * k * 1.25, k * k * k * .7);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  // ── Time ─────────────────────────────────────────────────
  // A light banging on: a flash, a dip, then full.
  bang(t, on) {
    if (t < on) return 0;
    const s = t - on;
    return s < .06 ? 1.35 : s < .12 ? .4 : Math.min(1, .75 + (s - .12) * 1.6);
  }

  setLights(t, burst) {
    const key = this.bang(t, CROWN_TIME.key), ring = Math.min(1, Math.max(0, (t - CROWN_TIME.ring) / 1.1)), wall = Math.min(1, Math.max(0, (t - CROWN_TIME.wall) / 1.4));
    const after = t > CROWN_TIME.bang ? 1 : 0, strobe = this.still ? 0 : burst > 0 && burst < .5 && Math.floor(burst * 18) % 2 === 0 ? 1 : 0;
    this.key.intensity = 2.6 * key + 1.4 * strobe;
    this.keyBeam.power.value = .9 * key + 1.2 * strobe;
    for (const l of this.rims) l.intensity = 1.4 * Math.min(1, ring * 1.5);
    this.hemi.intensity = .06 + .32 * wall;
    this.glow.power.value = ring * (.6 + .4 * after);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * (.25 + .75 * key);
    // The ring of lights: first a chase in your color round the stage, then after the bang gold and your color run
    // round it in turn.
    const n = this.ringCount, color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (!after) {
        const lead = ring * 1.15;
        color.copy(this.colors.team).multiplyScalar(u < lead ? Math.min(1, (lead - u) * 6) : 0);
      } else {
        const run = (u * 6 - t * 1.4) % 1;
        // Your color stays itself; only the gold flares at the bang.
        color.copy(run < .5 ? this.colors.gold : this.colors.team).multiplyScalar(run < .5 ? 1 + .8 * Math.max(0, 1 - burst) : 1);
      }
      this.ring.setColorAt(i, color);
    }
    this.ring.instanceColor.needsUpdate = true;
    // The wall wipes on, and a sheen runs across it every few seconds.
    this.wall.on.value = wall * (1 + .25 * strobe);
    this.wall.sheen.value = t > CROWN_TIME.wall ? ((t - CROWN_TIME.wall) % 4.2) / 4.2 * 2.2 - .6 : -1;
    // The beams wake with the wall and sweep the stage; at the bang they flash white and gather on the trophy.
    for (const b of this.beams) {
      b.power.value = wall * (.75 + .5 * after) + (this.still ? 0 : burst > 0 && burst < .25 ? 1.5 : 0);
      const swing = this.still ? 0 : t * .55 + b.phase, gather = after ? Math.max(0, 1 - burst / 1.5) : 0;
      const target = this.at(Math.sin(swing) * 3.2 * b.side, 0, Math.cos(swing * .8) * 2.2).lerp(this.trophyAt.clone().setY(1.4), gather);
      b.aim(target);
    }
  }

  // The trophy's column rises from under the floor and slows to a stop; the trophy turns slowly from then on.
  setTrophy(t) {
    const [from, length] = CROWN_TIME.rise, p = Math.min(1, Math.max(0, (t - from) / length)), e = 1 - (1 - p) ** 3;
    this.lift.position.y = -(this.column + 1.1) * (1 - e);
    this.cup.rotation.y = t * .45;
    // Its gloss in the floor only shows once it is all the way out: under the floor it would hang upside down above it.
    this.trophyMirror.visible = e > .999;
    this.trophyMirror.children[0].position.copy(this.lift.position);
    this.trophyMirror.children[0].children[2].rotation.y = this.cup.rotation.y;
    const shine = t < from ? Math.min(1, Math.max(0, (t - from + .5) / .5)) : p < 1 ? 1 : Math.max(.25, 1 - (t - from - length) / 1.4);
    this.shaft.value = shine;
    this.well.opacity = t < from + length ? shine * .9 : Math.max(0, .9 - (t - from - length) * .6);
    this.cupLight.intensity = 3.2 * Math.min(1, Math.max(0, (t - from) / 1.2));
  }

  // ── The camera ───────────────────────────────────────────
  orbit(deg, r, y, look = [0, .7, 0]) {
    const turn = deg * Math.PI / 180;
    return [this.at(r * Math.sin(turn), y, r * Math.cos(turn)), this.at(...look)];
  }

  shots() {
    const {half, side} = this.size, T = this.trophyAt, ta = T.z * this.nose, mix = (a, b, p) => a + (b - a) * p;
    return [
      // Over the trophy's shoulder at the car.
      p => [this.at(mix(1.7, 1.05, p), 1.85, ta + 1.9), this.at(-.45, 1.05, ta * .15)],
      // High above, looking down through the falling confetti.
      p => this.orbit(mix(10, 55, p), 4.2, 10.5, [0, 0, .6]),
      // Low along the side of the car.
      p => [this.at(side + 2.7, .8, mix(-half - .8, half + .6, p)), this.at(0, .8, mix(-half * .3, half * .6, p))],
      // The trophy close, the car behind it.
      p => [this.at(mix(-.8, .8, p), 1.75, ta + 1.65), this.at(0, 1.5, ta - .6)],
      // Wide, the whole stage and the wall.
      p => this.orbit(mix(18, 36, p), 12.5, 3.2, [0, 1.6, -1]),
      // From the floor, looking up past the car's nose.
      p => [this.at(mix(-1.8, -1, p), .25, half + 2.2), this.at(.4, 1.8, 0)],
    ];
  }

  aim(t, burst) {
    if (!this.list) this.list = this.shots();
    const T = this.trophyAt, ta = T.z * this.nose, {half} = this.size;
    let pos, look;
    // With less motion the camera stays where the moving one ends after the bang: the stage, the car, the wall.
    if (this.still) { pos = this.wide(); look = this.at(0, 1.55, ta - 1.2 - half * .4); }
    else if (t < CROWN_TIME.rise[0] - .2) {
      // In from the dark toward the car.
      const p = t / (CROWN_TIME.rise[0] - .2), e = 1 - (1 - p) ** 2;
      [pos, look] = this.orbit(40 - 12 * e, 11.5 - 3.2 * e, 2.4 - .7 * e, [0, .6, 0]);
    } else if (t < CROWN_TIME.bang) {
      // Low in front of the column, looking up as the trophy comes up, the car behind it.
      // The view follows the trophy up from the floor, the car behind it.
      const p = (t - CROWN_TIME.rise[0] + .2) / (CROWN_TIME.bang - CROWN_TIME.rise[0] + .2), e = p * p * (3 - 2 * p), cup = Math.max(.2, this.lift.position.y + this.column + .45);
      pos = this.at(1.25 - 1.9 * e, .5 + .75 * e, ta + 3.3 - .4 * e);
      look = this.at(-.15, cup * .8 + .25, ta - 1.4);
    } else if (t < CROWN_TIME.shots) {
      // The bang: the camera pulls up and back to take in the whole stage.
      const p = Math.min(1, (t - CROWN_TIME.bang) / (CROWN_TIME.shots - CROWN_TIME.bang)), e = 1 - (1 - p) ** 3;
      pos = this.at(-.6 - 2.4 * e, .7 + 3.6 * e, ta + 2.25 + 5.2 * e);
      if (e === 1) pos = this.wide();
      look = this.at(0, 1.65 - .1 * e, ta - 1.2 - half * .4 * e);
    } else {
      const s = (t - CROWN_TIME.shots) / CROWN_TIME.shot, i = Math.floor(s) % this.list.length, p = s - Math.floor(s);
      [pos, look] = this.list[i](p * .9 + .05);
    }
    // The bang shakes the camera for a moment.
    if (!this.still && burst > 0 && burst < .7) {
      const k = (1 - burst / .7) ** 2 * .06;
      pos = pos.clone().add(new THREE.Vector3(Math.sin(t * 91) * k, Math.sin(t * 77 + 1) * k, Math.sin(t * 83 + 2) * k));
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  draw(t) {
    const dt = Math.min(.05, Math.max(0, t - this.last));
    this.last = t;
    // The bang, and a smaller volley from the cannons every few seconds after it.
    if (t >= CROWN_TIME.bang && !this.fired) {
      this.fired = true;
      this.burstAt = t;
      this.volley(1);
      this.dropRibbons(t + .15);
      this.flowing = t + 3.2;
    }
    if (this.fired && t > this.burstAt + CROWN_TIME.volley && t - (this.lastVolley || this.burstAt) > CROWN_TIME.volley) {
      this.lastVolley = t;
      this.volley(.4);
      this.flowing = t + 1.4;
    }
    if (this.fired) this.snow(Math.round((this.low ? 28 : 70) * dt * (1 + Math.random())));
    const burst = this.fired ? t - this.burstAt : -1;
    this.setTrophy(t);
    this.setLights(t, burst);
    this.stepConfetti(dt);
    this.stepRibbons(t);
    this.stepSparks(dt, t);
    this.aim(t, burst);
    if (!this.box.classList.contains('ready') && t >= CROWN_TIME.ready) {
      this.box.classList.add('ready');
      this.box.querySelector('[data-answer]').focus({preventScroll: true});
    }
    this.renderer.render(this.scene, this.camera);
    if (!this.photo && t >= CROWN_TIME.shots - .1) this.snap();
  }

  // The photo for the champions' paper in the postseason (js/preview/postseason.js): the stage as the camera pulls
  // back, the confetti in the air. Taken straight after a frame is drawn, while the picture is still there.
  snap() {
    const from = this.renderer.domElement, w = 1280, h = 720, k = Math.min(from.width / w, from.height / h), c = document.createElement('canvas');
    Object.assign(c, {width: w, height: h});
    c.getContext('2d').drawImage(from, (from.width - w * k) / 2, (from.height - h * k) / 2, w * k, h * k, 0, 0, w, h);
    this.photo = c;
  }

  close() {
    cancelAnimationFrame(this.frame);
    removeEventListener('resize', this.fit);
    this.scene.traverse(m => {
      if (m.geometry) m.geometry.dispose();
      for (const material of [].concat(m.material || [])) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); for (const u of Object.values(material.uniforms || {})) if (u.value?.isTexture) u.value.dispose(); material.dispose(); }
    });
    this.env.dispose();
    this.shine.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.box.remove();
  }
}
