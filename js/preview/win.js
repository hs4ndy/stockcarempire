// Winning a race. Right after the race your car stands in Victory Lane, the trophy on its roof: a checkered floor, a wall
// with your name on it, stands full of people on their feet, and pylons all round that shoot sparks into the air. The
// camera pulls back from the nose until the whole place is in the picture, then goes round the car until you press Next.
// Each series has its own Victory Lane, trophy and sky, and it all grows as you move up: a sunset, four pylons and a few
// rows of bleachers for Grassroots, up to eight pylons, ten rows and fireworks behind it for Premier.
// Everything here follows the clock alone, so any moment can be drawn by itself. Loaded by winMoment in
// js/preview/race.js only when you win. Borrows the car from reveal.js.

// Seconds on screen: the first sparks, Next, the first fireworks, the end of the opening move, then each shot after it.
// Every `again` seconds the pylons go off twice: from the front to the back, then from the back to the front.
const WIN_TIME = {fire: .85, ready: 2.4, shells: 1.9, open: 5.6, shot: 5.4, again: 6.4, waves: [[0, 1.7, 1], [3.4, 1.3, -1]]};

const WIN_LOOKS = {
  grassroots: {
    trophy: 'grassroots-win', tall: .56, sky: ['#28406b', '#8d6f86', '#ff9b52'], glow: ['#ffb066', 1.1], haze: '#8a6152', trees: '#1a1518', stars: 0,
    key: ['#ffc48c', 1.75, [19, 18, 42]], fill: ['#a9b6e6', .6], hemi: ['#b3b4d0', '#5a4334', 1], lamps: .75, pool: .25, asphalt: '#6f6a66', grass: '#2f3a22',
    shells: false, flashes: 50, pylons: [50], pylon: 2.5, power: 8.8, wall: [8.4, 2.5], rows: 4, rise: .34, reach: 9.4, stand: 7.6, gloss: .35,
    paint: '#173a28', ink: '#f3ead6', trim: '#c98f58', light: '#ffb964', seats: '#a9afb2',
  },
  challenger: {
    trophy: 'challenger-win', tall: .68, sky: ['#0a1330', '#33346a', '#b5626a'], glow: ['#d5707a', .5], haze: '#262947', trees: '#0a0c16', stars: 90,
    key: ['#eef2ff', 1.75, [-15, 27, 20]], fill: ['#93a3e0', .35], hemi: ['#9aa2cc', '#2b2d38', .42], lamps: 1, pool: .72, asphalt: '#54575c', grass: '#1b2620',
    shells: false, flashes: 90, pylons: [46, 90], pylon: 3.1, power: 10.2, wall: [10, 3], rows: 7, rise: .37, reach: 10.3, stand: 8.6, gloss: .7,
    paint: '#10234c', ink: '#ffffff', trim: '#b9c3cd', light: '#6db4ff', seats: '#24447c',
  },
  premier: {
    trophy: 'premier-win', tall: .74, sky: ['#02030a', '#070b19', '#1b2440'], glow: ['#2c3a66', .4], haze: '#0a0e1a', trees: '#04050a', stars: 220,
    key: ['#f6f7ff', 1.8, [-15, 27, 20]], fill: ['#8c9cd8', .3], hemi: ['#8f97b4', '#22242c', .3], lamps: 1.15, pool: .86, asphalt: '#4b4d53', grass: '#101812',
    shells: true, flashes: 150, pylons: [44, 72, 100], pylon: 3.8, power: 11.8, wall: [12, 3.6], rows: 10, rise: .4, reach: 11.4, stand: 9.8, gloss: 1,
    paint: '#0c0d10', ink: '#ffffff', trim: '#e0b04a', light: '#ffc95c', seats: '#23262c',
  },
};

class Win {
  // board: the finishing order, the winner first, as [{number}]. track is where the race was.
  constructor(look, {still = false, low = false, series = 'premier', driver = '', track = '', board = []} = {}) {
    Object.assign(this, {still, low, series, board, driver, track, mood: WIN_LOOKS[series] || WIN_LOOKS.premier});
    this.box = Object.assign(document.createElement('div'), {id: 'win', className: 'reveal', tabIndex: -1});
    this.box.innerHTML = `<h1 class="sr">${esc(`${driver || 'You'} won${track ? ` at ${track}` : ''}`)}</h1><div class="answers"><button type="button" class="pill" data-answer="next">Next</button></div>`;
    this.done = new Promise(done => { this.finish = done; });
    this.box.querySelector('[data-answer]').addEventListener('click', () => this.finish());
    this.box.addEventListener('keydown', e => { if (e.key === 'Escape' && this.box.classList.contains('ready')) this.finish(); });

    const r = this.renderer = new THREE.WebGLRenderer({antialias: !low, powerPreference: 'high-performance'});
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = !low;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.setAttribute('aria-hidden', 'true');
    r.domElement.addEventListener('webglcontextlost', () => this.finish(), {once: true});
    this.box.prepend(r.domElement);
    document.body.append(this.box);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.tone(this.mood.haze), .0042);
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, .08, 900);
    this.shine = this.surroundings();
    this.lit = [];
    // The car's lit side faces the front of Victory Lane. Angles run from the front, positive toward that side.
    this.side = this.mood.key[2][0] > 0 ? 1 : -1;
    this.boxes = [];
    Reveal.prototype.makeCar.call(this, look);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * .8;
    this.parkCar();
    this.makeSky();
    this.makeLamps();
    this.makeFloor();
    this.makeWall(look);
    this.makePylons(look);
    this.makeStands(look);
    this.makeTower();
    this.makeBoxes();
    this.makeTrophy();
    this.makeShow(look);
    if (!low) this.makeMirror();

    this.fit = () => {
      r.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
      r.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.mirror?.target.setSize(r.domElement.width >> 1, r.domElement.height >> 1);
      if (this.still) this.draw(WIN_TIME.open);
    };
    addEventListener('resize', this.fit);
    this.fit();
    this.box.focus({preventScroll: true});
    if (still) return;
    // The first picture takes the longest, so the clock starts after it.
    this.draw(0);
    this.start = performance.now();
    const tick = () => { this.frame = requestAnimationFrame(tick); this.draw((performance.now() - this.start) / 1000); };
    this.frame = requestAnimationFrame(tick);
  }

  tone(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  // What the paint and glass reflect: this sky, dark stands round it, and rows of track lights.
  surroundings() {
    const {sky, lamps} = this.mood, faces = [0, 1, 2, 3, 4, 5].map(i => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d'), fall = g.createLinearGradient(0, 0, 0, 256);
      if (i === 3) { g.fillStyle = '#17181a'; g.fillRect(0, 0, 256, 256); return c; }
      if (i === 2) {
        g.fillStyle = sky[0];
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = `rgba(255,255,255,${.85 * lamps})`;
        for (const x of [30, 206]) for (let y = 20; y < 250; y += 54) g.fillRect(x, y, 20, 30);
        return c;
      }
      fall.addColorStop(0, sky[0]); fall.addColorStop(.36, sky[1]); fall.addColorStop(.5, sky[2]); fall.addColorStop(.51, '#101114'); fall.addColorStop(1, '#1a1b1e');
      g.fillStyle = fall;
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#0b0c10';
      g.fillRect(0, 112, 256, 18);
      g.fillStyle = `rgba(255,255,255,${Math.min(1, lamps)})`;
      for (const x of [34, 122, 210]) g.fillRect(x, 40, 22, 9);
      return c;
    });
    const cube = new THREE.CubeTexture(faces);
    cube.encoding = THREE.sRGBEncoding;
    cube.needsUpdate = true;
    return cube;
  }

  // A place on the ground: how far round from the front, in degrees, and how far from the middle of the car.
  round(degrees, far, y = 0) { const a = degrees * this.side * Math.PI / 180; return new THREE.Vector3(Math.sin(a) * far, y, Math.cos(a) * far); }

  // Everything square (stands, frames, posts, pylons) is one box drawn many times: size, middle, turn and color. `in`
  // places it inside something that has been moved and turned itself.
  block(w, h, d, x, y, z, color, turn = 0, within = null) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(w, h, d));
    this.boxes.push([within ? within.clone().multiply(m) : m, color]);
  }
  makeBoxes() {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), this.boxes.length), tones = {};
    this.boxes.forEach(([m, color], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tones[color] ||= this.tone(color)); });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  // A picture painted once: size in dots, and what to draw.
  picture(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = this.low ? 4 : 12;
    return map;
  }
  // Words as large as fit, in the game's wide type.
  words(g, text, x, y, size, room, color) {
    g.fillStyle = color;
    do g.font = `800 ${size}px "Archivo Wide"`; while (g.measureText(text).width > room && (size *= .96) > 8);
    g.fillText(text, x, y);
  }
  checks(g, x, y, w, h, size, color) {
    g.fillStyle = color;
    for (let j = 0; j * size < h - 1; j++) for (let i = 0; i * size < w - 1; i++) if ((i + j) % 2) g.fillRect(x + i * size, y + j * size, Math.min(size, w - i * size), Math.min(size, h - j * size));
  }
  // A printed or lit panel. `bright` is how much light it gives of its own.
  panel(w, h, map, bright, matrix) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({map, emissiveMap: map, emissive: new THREE.Color(bright, bright, bright)}));
    mesh.applyMatrix4(matrix);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  // ── The car ──────────────────────────────────────────────
  // Parked across the floor with its nose a little to one side and its front wheels turned.
  parkCar() {
    const turned = new THREE.Group();
    turned.rotation.y = this.nose > 0 ? 0 : Math.PI;
    turned.add(this.car);
    this.body = new THREE.Group();
    this.body.add(turned);
    this.rig = new THREE.Group();
    this.rig.add(this.body);
    this.rig.updateMatrixWorld(true);
    const place = new THREE.Vector3();
    this.car.traverse(m => { if (m.name === 'Rolling stock-car wheel' && m.getWorldPosition(place).z > 0) { m.rotation.order = 'YXZ'; m.rotation.y -= .24 * this.side; } });
    this.seat = -.1;
    // A soft dark patch under the car, so it stands on the floor without shadows too.
    const map = this.picture(64, 128, g => { g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(13, 15, 38, 98); });
    const under = new THREE.Mesh(new THREE.PlaneGeometry(this.size.side * 2 * 64 / 40, this.size.half * 2 * 128 / 100), new THREE.MeshBasicMaterial({map, transparent: true, opacity: this.low ? .85 : .6, depthWrite: false}));
    under.rotation.x = -Math.PI / 2;
    under.position.y = .022;
    under.renderOrder = 2;
    this.rig.add(under);
    this.rig.rotation.y = -.42 * this.side;
    this.scene.add(this.rig);
  }

  // ── The place ────────────────────────────────────────────
  makeSky() {
    const {sky, glow, trees, stars, grass} = this.mood;
    this.scene.background = this.tone(sky[1]);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {high: {value: this.tone(sky[0])}, mid: {value: this.tone(sky[1])}, low: {value: this.tone(sky[2])}, glow: {value: this.tone(glow[0]).multiplyScalar(glow[1])}},
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform vec3 high, mid, low, glow; varying vec3 vDir;
        void main() { vec3 d = normalize( vDir ); float h = max( 0.0, d.y ); vec3 c = mix( low, mid, smoothstep( 0.0, 0.16, h ) ); c = mix( c, high, smoothstep( 0.12, 0.62, h ) );
        float sun = max( 0.0, dot( d, normalize( vec3( ${(this.side * .41).toFixed(2)}, 0.05, 0.91 ) ) ) ); c += glow * ( pow( sun, 9.0 ) * 0.55 + pow( sun, 90.0 ) * 0.9 );
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        }`}));
    dome.renderOrder = -5;
    this.scene.add(dome);
    if (stars) {
      const at = [];
      for (let i = 0; i < stars; i++) { const a = Math.random() * 6.283, h = .22 + Math.random() * 1.2; at.push(Math.cos(a) * Math.cos(h) * 640, Math.sin(h) * 640, Math.sin(a) * Math.cos(h) * 640); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      const dots = new THREE.Points(g, new THREE.PointsMaterial({color: 0xaebbe0, size: 1.5, sizeAttenuation: false, transparent: true, opacity: .75, fog: false, depthWrite: false}));
      dots.renderOrder = -4;
      this.scene.add(dots);
    }
    // A line of trees far off, and the grass out to it.
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = trees;
    for (let x = 0; x < 1024; x += 5) { const h = 22 + 13 * Math.sin(x * .037) * Math.sin(x * .0113) + Math.random() * 13; g.beginPath(); g.ellipse(x, 66, 7 + Math.random() * 5, h, 0, 0, 7); g.fill(); }
    const wood = new THREE.CanvasTexture(c);
    wood.wrapS = THREE.RepeatWrapping;
    wood.repeat.x = 5;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(420, 420, 26, 64, 1, true), new THREE.MeshBasicMaterial({map: wood, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false}));
    ring.position.y = 11;
    ring.renderOrder = -3;
    const land = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({color: this.tone(grass)}));
    land.rotation.x = -Math.PI / 2;
    land.position.y = -.05;
    this.scene.add(ring, land);
  }

  // The light on everything, and the poles of lights round the outside that it comes from.
  makeLamps() {
    const {key, fill, hemi, lamps, reach} = this.mood, sun = new THREE.DirectionalLight(this.tone(key[0]), key[1]), other = new THREE.DirectionalLight(this.tone(fill[0]), fill[1]);
    sun.position.set(...key[2]);
    other.position.set(-key[2][0], 18, -key[2][2]);
    if (!this.low) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow, {bias: -.0006, normalBias: .03, radius: 3});
      Object.assign(sun.shadow.camera, {left: -13, right: 13, top: 13, bottom: -13, near: 4, far: 90});
    }
    // The fireworks light the whole place in their color for a moment, and the pylons light the side they stand on.
    this.pop = new THREE.HemisphereLight(0xffffff, 0x333333, 0);
    this.warm = [-1, 1].map(side => { const l = new THREE.PointLight(0xffb566, 0, 15, 1.6); l.position.set(side * 5.6, 4.4, .6); return l; });
    this.scene.add(new THREE.HemisphereLight(this.tone(hemi[0]), this.tone(hemi[1]), hemi[2]), sun, other, this.pop, ...this.warm);
    const bulbs = new THREE.MeshBasicMaterial({map: this.picture(128, 64, g => { g.fillStyle = '#14171a'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc(12 + x * 20.8, 11 + y * 21, 8, 0, 7); g.fill(); } }), color: new THREE.Color(1.7 * lamps, 1.7 * lamps, 1.66 * lamps), toneMapped: false, side: THREE.DoubleSide, fog: false});
    this.halo = this.picture(64, 64, g => { const s = g.createRadialGradient(32, 32, 0, 32, 32, 32); s.addColorStop(0, 'rgba(255,255,255,.85)'); s.addColorStop(.2, 'rgba(230,238,255,.3)'); s.addColorStop(1, 'rgba(200,215,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 64, 64); });
    const shine = new THREE.SpriteMaterial({map: this.halo, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .55 * lamps, fog: false}), head = new THREE.PlaneGeometry(3.4, 1.7);
    for (const [degrees, far] of [[24, 27], [-24, 27], [80, 25], [-80, 25], [146, 22], [-146, 22]]) {
      const at = this.round(degrees, far + reach - 10), face = new THREE.Mesh(head, bulbs), glow = new THREE.Sprite(shine);
      this.block(.26, 11.4, .26, at.x, 5.7, at.z, '#3b4248');
      face.position.set(at.x, 11.8, at.z);
      face.lookAt(0, 0, 0);
      face.position.addScaledVector(at, -.4 / at.length());
      glow.position.copy(face.position);
      glow.scale.setScalar(9);
      glow.renderOrder = 5;
      this.scene.add(face, glow);
    }
  }

  // The checkered floor with its name on it, on a paved yard that gets darker farther out. Both shine a little.
  makeFloor() {
    const {asphalt, paint, ink, trim, pool, gloss} = this.mood, wide = 10.4, long = 12.8, size = this.low ? 1024 : 2048, dots = size / long;
    this.floors = [];
    const lay = (w, h, map, z, y, shine, order) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhongMaterial({map, specular: this.tone('#3c4148'), shininess: 24}));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, y, z);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      this.floors.push([mesh, shine * gloss]);
    };
    const yard = this.picture(512, 512, (g, w) => {
      g.fillStyle = asphalt;
      g.fillRect(0, 0, w, w);
      const grain = g.getImageData(0, 0, w, w), px = grain.data;
      for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - .5) * 19 + (Math.random() < .02 ? 14 : 0); px[i] += n; px[i + 1] += n; px[i + 2] += n; }
      g.putImageData(grain, 0, 0);
    });
    yard.wrapS = yard.wrapT = THREE.RepeatWrapping;
    yard.repeat.set(16, 16);
    lay(64, 64, yard, 0, 0, .45, 0);
    const pad = this.picture(Math.round(wide * dots), size, (g, w, h) => {
      const edge = .16 * dots, square = (w - 2 * edge) / 12, from = edge + square * 10, band = square * 2;
      g.fillStyle = trim;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9cac6';
      g.fillRect(edge, edge, w - 2 * edge, h - 2 * edge);
      this.checks(g, edge, edge, w - 2 * edge, h - 2 * edge, square, '#16171a');
      g.fillStyle = trim;
      g.fillRect(edge, from, w - 2 * edge, band);
      g.fillStyle = paint;
      g.fillRect(edge, from + edge * .6, w - 2 * edge, band - edge * 1.2);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, 'WINNER', w / 2, from + band * .53, band * .72, w * .86, ink);
      // Scuffs from everyone who has stood here.
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '20,20,22' : '190,190,185'},${Math.random() * .07})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 60, 2 + Math.random() * 12, Math.random() * 3, 0, 7); g.fill(); }
    });
    lay(wide, long, pad, .55, .008, 1, 1);
    const dark = this.picture(256, 256, g => { const s = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [at, k] of [[0, 0], [.26, 0], [.5, .5], [.8, .9], [1, 1]]) s.addColorStop(at, `rgba(4,5,9,${k * pool})`); g.fillStyle = s; g.fillRect(0, 0, 256, 256); });
    const night = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshBasicMaterial({map: dark, transparent: true, depthWrite: false}));
    night.rotation.x = -Math.PI / 2;
    night.position.y = .014;
    night.renderOrder = 1;
    this.scene.add(night);
  }

  // Behind the car: the wall with who won and where, a sign over it, and your number on a wing at each end.
  makeWall(look) {
    const {wall: [wide, tall], paint, ink, trim, light} = this.mood, z = -6.3, foot = .16, sign = tall * .3, wing = wide * .27, ratio = tall / wide, name = SERIES.find(s => s.id === this.series)?.name || '', at = (x, y, k, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, k), glow = {grassroots: .3, challenger: .5, premier: .75}[this.series] ?? .5;
    const face = this.picture(2048, Math.round(2048 * ratio), (g, w, h) => {
      g.fillStyle = paint;
      g.fillRect(0, 0, w, h);
      // Checks rise from both bottom corners and fade out toward the middle.
      const square = h / 11;
      for (let j = 0; j < 11; j++) for (let i = 0; i * square < w; i++) {
        const x = (i + .5) * square, out = Math.abs(x / w - .5) * 2, strength = Math.max(0, out * 1.15 - .28) * (.25 + j / 11);
        if ((i + j) % 2) { g.globalAlpha = Math.min(1, strength * .5); g.fillStyle = trim; g.fillRect(i * square, j * square, square, square); }
      }
      g.globalAlpha = 1;
      g.fillStyle = trim;
      g.fillRect(0, h - 14, w, 14);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, (this.driver || 'Race Winner').toUpperCase(), w / 2, h * .2, h * .25, w * .7, ink);
      this.words(g, [this.track, name].filter(Boolean).join('  /  ').toUpperCase(), w / 2, h * .4, h * .085, w * .66, trim);
    });
    this.panel(wide, tall, face, glow, at(0, foot + tall / 2, z));
    this.block(wide + .24, tall + .3, .22, 0, foot + tall / 2, z - .13, trim);
    this.block(wide + .5, foot, .7, 0, foot / 2, z - .1, '#1d1f22');
    // The sign on top.
    const plate = this.picture(2048, Math.round(2048 * sign / (wide * .72)), (g, w, h) => {
      g.fillStyle = '#08090b';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, 'VICTORY LANE', w / 2, h * .53, h * .82, w * .9, '#ffffff');
      this.checks(g, 0, h * .14, w * .035, h * .72, h * .12, '#ffffff');
      this.checks(g, w * .965, h * .14, w * .035, h * .72, h * .12, '#ffffff');
    });
    const top = foot + tall + .3 + sign / 2, lit = new THREE.Mesh(new THREE.PlaneGeometry(wide * .72, sign), new THREE.MeshBasicMaterial({map: plate, color: this.tone(light).lerp(new THREE.Color(1, 1, 1), .35).multiplyScalar(1.25), toneMapped: false}));
    lit.position.set(0, top, z + .2);
    this.scene.add(lit);
    this.block(wide * .72 + .2, sign + .2, .34, 0, top, z + .02, trim);
    for (const x of [-.27, .27]) this.block(.16, .5, .16, x * wide, foot + tall + .2, z - .05, '#1d1f22');
    // The wings, in the color of the car.
    const shade = new THREE.Color(look.color || '#c91f39'), bright = shade.r * .3 + shade.g * .59 + shade.b * .11, number = look.numberColor && this.apart(look.numberColor, look.color) ? look.numberColor : bright > .55 ? '#111214' : '#ffffff';
    // The number sits toward the outside, clear of the pylon in front of it.
    const boards = [-1, 1].map(side => this.picture(512, Math.round(512 * tall * .92 / wing), (g, w, h) => {
      g.fillStyle = look.color || '#c91f39';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, String(look.number ?? ''), w * (.5 + side * .11), h * .43, h * .46, w * .68, number);
      const s = w / 12;
      g.fillStyle = '#e8e8e4';
      g.fillRect(0, h - s * 3, w, s * 3);
      this.checks(g, 0, h - s * 3, w, s * 3, s, '#15161a');
    }));
    for (const side of [-1, 1]) {
      const turn = -side * .5, x = side * (wide / 2 + .2 + Math.cos(.5) * wing / 2), k = z + .1 + Math.sin(.5) * wing / 2;
      this.panel(wing, tall * .92, boards[(side + 1) / 2], glow * .8, at(x, foot + tall * .46, k, turn));
      this.block(wing + .16, tall * .92 + .16, .18, x + Math.sin(turn) * -.11, foot + tall * .46, k - Math.cos(turn) * .11, trim, turn);
      this.block(wing + .3, foot, .6, x, foot / 2, k - .1, '#1d1f22', turn);
    }
    this.behind = z;
  }
  // Whether two colors can be told apart from the stands.
  apart(a, b) { const f = hex => { const c = new THREE.Color(hex); return c.r * .3 + c.g * .59 + c.b * .11; }; return Math.abs(f(a) - f(b)) > .22; }

  // Pylons all round the floor. A light runs up each one, and then it goes off.
  makePylons(look) {
    const {pylons, pylon: tall, paint, ink, trim, light} = this.mood, far = 6.6 + pylons.length * .1, wide = .62, last = this.mood.wall[0] / 2 + .1, name = (SERIES.find(s => s.id === this.series)?.name || '').toUpperCase();
    const face = this.picture(256, Math.round(256 * tall / wide), (g, w, h) => {
      g.fillStyle = paint;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, String(look.number ?? ''), w / 2, w * .5, w * .62, w * .74, ink);
      g.fillStyle = trim;
      g.fillRect(w * .14, w * .92, w * .72, 8);
      const s = w / 6, low = h - s * 4;
      g.save();
      g.translate(w * .52, (w + low) / 2);
      g.rotate(-Math.PI / 2);
      this.words(g, name, 0, 0, w * .42, (low - w) * .88, ink);
      g.restore();
      g.fillStyle = '#e8e8e4';
      g.fillRect(0, low, w, s * 4);
      this.checks(g, 0, low, w, s * 4, s, '#15161a');
    });
    // The last two stand at the ends of the wall.
    this.pylons = [...pylons, 0].flatMap((degrees, k) => [-1, 1].map(side => { const at = degrees ? this.round(degrees * side, far) : new THREE.Vector3(side * last, 0, this.behind + .95); return {at, wait: k * .15, back: (pylons.length - k) * .15, side: Math.sign(at.x)}; }));
    const sides = new THREE.InstancedMesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshLambertMaterial({map: face, emissiveMap: face, emissive: new THREE.Color(.42, .42, .42)}), this.pylons.length * 4), strip = new THREE.InstancedMesh(new THREE.BoxGeometry(.055, tall, .055), null, this.pylons.length * 4), waits = [], m = new THREE.Matrix4(), foot = .22;
    this.pylons.forEach((p, i) => {
      const turn = Math.atan2(-p.at.x, -p.at.z), base = new THREE.Matrix4().makeRotationY(turn).setPosition(p.at);
      this.block(.98, foot, .98, 0, foot / 2, 0, '#1d1f22', 0, base);
      this.block(wide - .02, tall, wide - .02, 0, foot + tall / 2, 0, paint, 0, base);
      this.block(.84, .13, .84, 0, foot + tall + .065, 0, trim, 0, base);
      this.block(.3, .16, .3, 0, foot + tall + .2, 0, '#1d1f22', 0, base);
      p.top = p.at.clone().setY(foot + tall + .28);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        sides.setMatrixAt(i * 4 + k, base.clone().multiply(m.makeRotationY(a).setPosition(Math.sin(a) * wide / 2, foot + tall / 2, Math.cos(a) * wide / 2)));
        strip.setMatrixAt(i * 4 + k, base.clone().multiply(m.makeTranslation((k & 1 ? 1 : -1) * wide / 2, foot + tall / 2, (k & 2 ? 1 : -1) * wide / 2)));
        waits.push(p.wait, p.back);
      }
    });
    strip.geometry.setAttribute('wait', new THREE.InstancedBufferAttribute(new Float32Array(waits), 2));
    const {fire, again, waves} = WIN_TIME;
    this.strips = {time: {value: 0}, glow: {value: this.tone(light)}};
    strip.material = new THREE.ShaderMaterial({uniforms: this.strips, vertexShader: 'attribute vec2 wait; varying vec2 vWait; varying float vHigh; void main() { vWait = wait; vHigh = position.y + 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }'.replace('position.y + 0.5', `position.y / ${tall.toFixed(2)} + 0.5`),
      fragmentShader: `uniform float time; uniform vec3 glow; varying vec2 vWait; varying float vHigh;
        float wave( float at, float wait ) { float u = time - ${fire.toFixed(2)} - at - wait; u = u < 0.0 ? u : mod( u + 0.5, ${again.toFixed(2)} ) - 0.5; return u < 0.0 ? step( - 0.5, u ) * step( vHigh, u * 2.0 + 1.0 ) * 1.3 : exp( - u * 1.5 ) * 2.2; }
        void main() { float on = time < ${fire.toFixed(2)} + vWait.x ? 0.08 : 0.62; on += max( wave( ${waves[0][0].toFixed(2)}, vWait.x ), wave( ${waves[1][0].toFixed(2)}, vWait.y ) );
        gl_FragColor = vec4( mix( glow, vec3( 1.0 ), clamp( on * 0.22, 0.0, 0.7 ) ) * on, 1.0 );
        #include <encodings_fragment>
        }`});
    sides.frustumCulled = strip.frustumCulled = false;
    this.scene.add(sides, strip);
    // The bright spot where the sparks come out.
    for (const p of this.pylons) {
      p.glow = new THREE.Sprite(new THREE.SpriteMaterial({map: this.halo, color: new THREE.Color(1.6, 1.15, .6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false}));
      p.glow.position.copy(p.top).y += .2;
      p.glow.renderOrder = 5;
      this.scene.add(p.glow);
    }
  }
  // How hard a pylon is going at this moment, 0 to 1.
  blast(p, t) {
    const {fire, again, waves} = WIN_TIME;
    let most = 0;
    for (const [from, long, way] of waves) {
      const u = t - fire - from - (way > 0 ? p.wait : p.back);
      if (u < 0) continue;
      const k = u % again;
      most = Math.max(most, k < long ? Math.min(1, k * 14 + .3) : Math.exp((long - k) * 5));
    }
    return most;
  }

  // Small stands on both sides, and photographers in front. Everyone is on their feet.
  makeStands(look) {
    const {rows, rise, reach, stand, seats, paint, ink, trim, flashes} = this.mood, {low} = this, deep = .82, start = rows > 5 ? .55 : .3, name = (SERIES.find(s => s.id === this.series)?.name || '').toUpperCase(), people = [], turn = Math.atan(stand / 2 / reach) * 180 / Math.PI;
    const boards = this.picture(2048, Math.round(2048 * .9 / stand), (g, w, h) => {
      g.fillStyle = paint;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, name, w / 2, h * .53, h * .52, w * .5, ink);
      const s = h / 4;
      for (const x of [0, w - s * 8]) { g.fillStyle = '#e8e8e4'; g.fillRect(x, 0, s * 8, h); this.checks(g, x, 0, s * 8, h, s, '#15161a'); }
      g.fillStyle = trim;
      g.fillRect(0, 0, w, h * .05);
      g.fillRect(0, h * .95, w, h * .05);
    });
    const place = degrees => new THREE.Matrix4().makeRotationY((degrees * this.side + 180) * Math.PI / 180);
    for (const degrees of [26 + turn, 30 + turn * 3].flatMap(d => [d, -d])) {
      // Inside a stand x runs along it and z away from the car.
      const here = place(degrees).multiply(new THREE.Matrix4().makeTranslation(0, 0, -reach)), put = (w, h, d, x, y, z, color) => this.block(w, h, d, x, y, -z, color, 0, here), top = start + (rows - 1) * rise;
      for (let k = 0; k < rows; k++) {
        const y = start + k * rise, z = (k + .5) * deep;
        put(stand, .07, deep * .62, 0, y - .035, z - .1, rows > 5 ? '#8b8f93' : '#aeb4b8');
        put(stand, .05, .27, 0, y + .4, z + .33, seats);
        put(stand, rise, .04, 0, y - rise / 2, z - deep * .42, rows > 5 ? '#6b7075' : '#555b60');
        for (let x = -stand / 2 + .4; x < stand / 2 - .2; x += .56) if (Math.random() < .93) people.push([here.clone().multiply(new THREE.Matrix4().makeTranslation(x + (Math.random() - .5) * .16, y, -(z - .12 + Math.random() * .08))), 0]);
      }
      // Posts under it, a rail round the back and sides, and a board along the front.
      for (let x = -stand / 2 + .1; x <= stand / 2; x += (stand - .2) / 4) { put(.09, top, .09, x, top / 2, rows * deep - .1, '#4b5258'); put(.07, 1.2, .07, x, top + .55, rows * deep, '#4b5258'); }
      for (const y of rows > 5 ? [1.15] : [.5, .82, 1.15]) put(stand, .06, .06, 0, top + y, rows * deep, '#4b5258');
      if (rows > 5) put(stand, 1.05, .05, 0, top + .55, rows * deep + .02, paint);
      for (const side of [-1, 1]) for (let k = 0; k < rows; k += 1) { put(.05, 1.05, .05, side * stand / 2, start + k * rise + .5, (k + .5) * deep, '#4b5258'); put(.05, .05, deep * 1.12, side * stand / 2, start + k * rise + 1.02, (k + .5) * deep, '#7b838a'); }
      this.panel(stand, .9, boards, .28, here.clone().multiply(new THREE.Matrix4().makeTranslation(0, .5, .74)));
      put(stand, .92, .06, 0, .49, -.7, '#1d1f22');
    }
    // The photographers stand on a low step where the car came in.
    const front = place(0).multiply(new THREE.Matrix4().makeTranslation(0, 0, -reach - .4));
    for (const k of [0, 1]) {
      this.block(6, .3 * k + .02, .9, 0, .15 * k, -k * .95, '#2a2d31', 0, front);
      for (let i = 0; i < 8; i++) people.push([front.clone().multiply(new THREE.Matrix4().makeTranslation((i - 3.5) * .7 + (k ? .3 : 0) + (Math.random() - .5) * .16, .3 * k, -k * .95)), 1]);
    }
    this.makePeople(people, look);

    // Camera flashes: a dot that is bright for a twentieth of a second in front of someone's face.
    const at = [], when = [], shots = people.filter(([, kind]) => kind), fans = people.filter(([, kind]) => !kind), head = new THREE.Vector3();
    for (let i = 0; i < (low ? flashes >> 1 : flashes); i++) {
      const [m] = i % 3 ? fans[Math.random() * fans.length | 0] : shots[Math.random() * shots.length | 0];
      head.set(0, 1.52, .42).applyMatrix4(m);
      at.push(head.x, head.y, head.z);
      when.push(Math.random() * 100, 1.6 + Math.random() * 3.4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('when', new THREE.Float32BufferAttribute(when, 2));
    this.flashes = {time: {value: 0}, scale: {value: 1}};
    const dots = new THREE.Points(g, new THREE.ShaderMaterial({uniforms: this.flashes, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 when; uniform float time, scale; varying float vOn;
        void main() { float k = mod( time + when.x, when.y ); vOn = step( k, 0.055 ) + step( k, 0.13 ) * 0.25; vec4 p = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * p; gl_PointSize = clamp( scale * 0.62 / - p.z, 3.0, 60.0 ); if ( vOn <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
      fragmentShader: 'varying float vOn; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length( q ); float star = max( 0.0, 1.0 - r ); float ray = max( 0.0, 1.0 - abs( q.x * q.y ) * 26.0 ) * star; gl_FragColor = vec4( vec3( 0.92, 0.96, 1.0 ) * ( pow( star, 3.0 ) * 1.6 + ray * 0.5 ) * vOn, 1.0 ); }'}));
    dots.frustumCulled = false;
    dots.renderOrder = 6;
    this.scene.add(dots);
  }

  // One figure drawn for everybody. Each has a shirt, skin, hair or cap and a way to cheer of their own, and the graphics
  // card moves them. Many wear the color of the car that won. kind 1 holds a camera to their eye.
  makePeople(people, look) {
    const {low} = this, position = [], normal = [], part = [], index = [];
    const add = (g, x, y, z, what, sx = 1, sy = 1, sz = 1) => {
      g.scale(sx, sy, sz); g.translate(x, y, z);
      const base = position.length / 3;
      position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array);
      for (let i = 0; i < g.attributes.position.count; i++) part.push(what);
      index.push(...[...g.index.array].map(i => i + base));
      g.dispose();
    };
    const n = low ? 5 : 7;
    // What each part is: 0 shirt, 1 skin, 2 hair or cap, 3 pants, 4 the cap's brim, 5 camera; 10 and 11 the sleeve and hand of the right arm, 20 and 21 of the left.
    add(new THREE.CylinderGeometry(.15, .12, .84, n, 1, true), 0, .42, 0, 3, 1.25, 1, .85);
    add(new THREE.CylinderGeometry(.215, .165, .58, n), 0, 1.09, 0, 0, 1, 1, .62);
    add(new THREE.SphereGeometry(.2, n, 2, 0, 6.2832, 0, 1.57), 0, 1.375, 0, 0, 1.05, .45, .62);
    add(new THREE.SphereGeometry(.112, n, low ? 4 : 5), 0, 1.575, .005, 1, .92, 1.2, 1);
    add(new THREE.SphereGeometry(.124, n, low ? 2 : 3, 0, 6.2832, 0, 1.6), 0, 1.6, -.012, 2, .95, 1.05, 1.04);
    add(new THREE.BoxGeometry(.17, .016, .12), 0, 1.625, .15, 4);
    add(new THREE.BoxGeometry(.2, .14, .16), 0, 1.57, .22, 5);
    for (const base of [10, 20]) { add(new THREE.CylinderGeometry(.062, .056, .27, low ? 4 : 5), 0, -.12, 0, base); add(new THREE.CylinderGeometry(.043, .036, .34, low ? 4 : 5), 0, -.41, 0, base + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    g.setIndex(index);
    const pick = list => this.tone(list[Math.random() * list.length | 0]), shirt = [], skin = [], hair = [], cheer = [], plain = ['#e9e8e3', '#c8ccd0', '#30343a', '#1c2230', '#8f1d2a', '#2d4a7c', '#6f7a83', '#d8c9a6', '#47603f', '#b8562c', '#111317', '#7d8fa8'], team = [look.color, look.color, look.stripeColor].filter(Boolean);
    const mesh = this.crowd = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({color: 0xffffff}), people.length), scale = new THREE.Matrix4();
    people.forEach(([m, kind], i) => {
      const s = .93 + Math.random() * .13, way = Math.random();
      mesh.setMatrixAt(i, m.clone().multiply(scale.makeRotationY((Math.random() - .5) * .5).scale(new THREE.Vector3(s, s, s))));
      const wear = kind ? pick(['#22262c', '#2c3036', '#3a4048']) : Math.random() < .36 ? pick(team) : pick(plain), cap = Math.random() < .5;
      shirt.push(wear.r, wear.g, wear.b);
      const face = pick(['#f0c8a8', '#e0ac86', '#c68a62', '#9c6540', '#6f4529', '#f3d3b8']);
      skin.push(face.r, face.g, face.b);
      const top = cap ? Math.random() < .5 ? pick(team) : pick(plain) : pick(['#1b1512', '#2f2019', '#4d3524', '#8a6a44', '#8d8a86']);
      hair.push(top.r, top.g, top.b, cap ? 1 : 0);
      // How far up each arm is, how fast they go and where in the beat they are. A camera is held still.
      const up = 2.45 + Math.random() * .45, down = .12 + Math.random() * .2;
      cheer.push(kind ? -1 : way < .5 ? up : way < .72 ? up : down, kind ? -1 : way < .5 ? up : way < .72 ? down : way < .88 ? up : down, 5 + Math.random() * 4, Math.random() * 6.28);
    });
    for (const [key, list, n] of [['shirt', shirt, 3], ['skin', skin, 3], ['hair', hair, 4], ['cheer', cheer, 4]]) g.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(list), n));
    this.beat = {value: 0};
    mesh.material.onBeforeCompile = shader => {
      shader.uniforms.beat = this.beat;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `attribute float part; attribute vec3 shirt, skin; attribute vec4 hair, cheer; uniform float beat; varying vec3 vWear;
          vec3 swing( vec3 p ) { float left = part > 15.0 ? 1.0 : - 1.0, up = part > 15.0 ? cheer.x : cheer.y;
          if ( up < 0.0 ) { p = vec3( p.x, p.y * - 0.18 - p.z * 0.98, p.z * - 0.18 - p.y * 0.98 ); return vec3( p.x * 0.9 - left * p.z * 0.3, p.y, p.z ); }
          float a = up + ( up > 1.0 ? sin( beat * cheer.z + cheer.w ) * 0.32 : 0.0 ), c = cos( a ), s = sin( a ) * left; return vec3( c * p.x - s * p.y, s * p.x + c * p.y, p.z ); }
          void main() {
          vWear = part < 0.5 || part == 10.0 || part == 20.0 ? shirt : part == 2.0 || part == 4.0 ? hair.rgb : part == 3.0 ? mix( vec3( 0.02, 0.03, 0.06 ), shirt, 0.08 ) : part == 5.0 ? vec3( 0.012 ) : skin;`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  if ( part > 9.0 ) objectNormal = swing( objectNormal );')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if ( part > 9.0 ) transformed = swing( transformed ) + vec3( part > 15.0 ? 0.225 : - 0.225, 1.34, 0.0 );
          if ( part == 4.0 && hair.a < 0.5 ) transformed = vec3( 0.0, 1.6, 0.0 );
          if ( part == 5.0 && cheer.x >= 0.0 ) transformed = vec3( 0.0, 1.2, 0.0 );
          if ( cheer.x > 1.0 || cheer.y > 1.0 ) transformed.y += abs( sin( beat * cheer.z * 0.5 + cheer.w ) ) * 0.07;`);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vWear;\nvoid main() {').replace('#include <color_fragment>', 'diffuseColor.rgb *= vWear;');
    };
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  // The scoring tower over the stands: the winner on top, then the rest of the field in order.
  makeTower() {
    const rows = this.board.slice(0, 7), mine = rows[0];
    if (!mine) return;
    const map = this.picture(256, 1024, (g, w, h) => {
      g.fillStyle = '#08090b';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      this.words(g, 'WINNER', w / 2, 54, 44, w - 28, '#f5f5f2');
      this.words(g, String(mine.number), w / 2, 200, 170, w - 34, '#ffd36b');
      rows.slice(1).forEach((r, i) => {
        const y = 364 + i * 112;
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(16, y - 56, w - 32, 3);
        this.words(g, String(i + 2), 62, y, 66, 80, '#8f979d');
        this.words(g, String(r.number), 172, y, 66, 128, '#ffffff');
      });
    });
    const face = new THREE.MeshBasicMaterial({map, toneMapped: false, fog: false}), dark = new THREE.MeshLambertMaterial({color: 0x0c0e10}), at = this.round(-24, this.mood.reach + 13);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 3), [face, face, dark, dark, face, face]);
    tower.position.set(at.x, 9.6, at.z);
    tower.rotation.y = Math.atan2(-at.x, -at.z) + .3;
    this.block(1, 3.8, 1, at.x, 1.9, at.z, '#0c0e10');
    this.scene.add(tower);
  }

  // The series' race trophy, on the roof.
  makeTrophy() {
    const {trophy, tall} = this.mood, model = SC_TROPHY_MODELS[trophy], hall = new THREE.Scene(), panel = (w, h, x, y, z, color, power) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide}));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      hall.add(m);
    };
    hall.add(new THREE.Mesh(new THREE.SphereGeometry(40, 16, 10), new THREE.MeshBasicMaterial({color: this.tone(this.mood.sky[1]), side: THREE.BackSide})));
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; panel(5, 3, Math.cos(a) * 15, 7, Math.sin(a) * 15, '#fff4e2', 4); panel(3, 8, Math.cos(a + .5) * 18, 0, Math.sin(a + .5) * 18, this.mood.glow[0], 1.3); panel(1.1, 9, Math.cos(a + .85) * 16, 1, Math.sin(a + .85) * 16, '#ffffff', 2.6); }
    panel(60, 60, 0, -8, 0, '#1b1c1f', 1);
    const maker = new THREE.PMREMGenerator(this.renderer), env = this.env = maker.fromScene(hall, .03).texture;
    maker.dispose();
    hall.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
    const metal = (color, roughness) => new THREE.MeshStandardMaterial({color: this.tone(color), metalness: 1, roughness, envMap: env, envMapIntensity: 1.9}), solid = (color, roughness) => new THREE.MeshStandardMaterial({color: this.tone(color), metalness: .1, roughness, envMap: env});
    const looks = {gold: metal('#f0b95a', .2), silver: metal('#e6ebf0', .16), wood: solid('#5a321b', .45), dark: solid('#14161a', .3), blue: solid('#1d56b8', .35)};
    const cup = this.cup = new THREE.Group();
    for (const part of model.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3));
      g.setIndex(part.indices);
      const mesh = new THREE.Mesh(g, looks[part.material] || looks.silver);
      mesh.castShadow = true;
      cup.add(mesh);
    }
    const height = Math.max(...model.parts.map(part => part.positions.reduce((top, v, i) => i % 3 === 1 && v > top ? v : top, 0)));
    cup.scale.setScalar(tall / height);
    cup.position.set(0, this.roof() - .004, this.seat);
    this.body.add(cup);
  }
  // How high the roof is where the trophy stands.
  roof() {
    this.scene.updateMatrixWorld(true);
    const down = new THREE.Raycaster(this.body.localToWorld(new THREE.Vector3(0, 5, this.seat)), new THREE.Vector3(0, -1, 0)), hit = down.intersectObject(this.car, true).find(h => !h.object.material.transparent);
    return hit ? hit.point.y : this.size.tall;
  }

  // The sparks out of the pylons and the fireworks behind it all, in one draw. Each spark is a thin streak along the way it
  // flies, slowed by the air and pulled down, and bounces where it lands.
  makeShow(look) {
    const {shells, power} = this.mood, {low} = this, from = [], push = [], life = [], tone = [], shape = [], {fire, again, waves} = WIN_TIME;
    const spark = (p, v, birth, long, repeat, drag, color, trail, wide) => {
      from.push(p.x, p.y, p.z); push.push(v.x, v.y, v.z); life.push(birth, long, repeat, drag); tone.push(color.r, color.g, color.b); shape.push(trail, wide);
    };
    const hot = [new THREE.Color(1.5, 1.2, .72), new THREE.Color(1.5, .95, .42), new THREE.Color(1.4, 1.35, 1.1)];
    for (const p of this.pylons) for (const [at, long, way] of waves) for (let i = 0; i < (low ? 110 : 340) * long; i++) {
      const lean = p.at.clone().normalize().multiplyScalar(.45), wild = Math.random() < .16 ? 2.4 : 1, a = Math.random() * 6.283, out = Math.sqrt(Math.random()) * .85 * wild;
      spark(p.top, lean.add(new THREE.Vector3(Math.cos(a) * out, power * (.62 + Math.random() * .5) / wild ** .4, Math.sin(a) * out)), fire + at + (way > 0 ? p.wait : p.back) + Math.random() * long, .8 + Math.random() * .75, again, .85, hot[i % 3], .035 + Math.random() * .04, .014);
    }
    this.shells = [];
    const white = new THREE.Color(1.5, 1.25, .8), palette = [new THREE.Color(look.color || '#c91f39'), new THREE.Color('#ffd27a'), new THREE.Color(look.stripeColor || '#ffffff'), new THREE.Color('#ffffff')].map(c => { const v = c.clone().convertSRGBToLinear(), m = Math.max(v.r, v.g, v.b); return m < .12 ? new THREE.Color(1, 1, 1) : v.multiplyScalar(1 / m).lerp(new THREE.Color(1, 1, 1), .12); });
    // Each one bursts where the camera is looking at that moment. The first ones belong to the opening move, and the rest
    // come round again with the shots.
    const {open, shot} = WIN_TIME, round = this.shots().length * shot, bursts = [];
    if (shells) {
      for (let k = 0; k < 15; k++) bursts.push([WIN_TIME.shells + (k < 5 ? k * .17 : .8 + (k - 5) * .25), 1e6]);
      for (let at = 0; at < round; at += .27) bursts.push([open + at, round]);
    }
    const ahead = new THREE.Vector3();
    bursts.forEach(([burst, repeat], k) => {
      this.aim(burst + .35);
      this.camera.getWorldDirection(ahead);
      const color = palette[k % palette.length], way = Math.atan2(ahead.x, ahead.z) + (k % 2 ? 1 : -1) * (.08 + Math.random() * .5), far = 100 + Math.random() * 30, up = .21 + Math.random() * .17;
      const p = new THREE.Vector3(Math.sin(way) * far, Math.tan(up) * far, Math.cos(way) * far);
      const glow = color.clone().multiplyScalar(1.7);
      this.shells.push({burst, color, repeat});
      for (let i = 0; i < (low ? 55 : 150); i++) {
        const a = Math.random() * 6.283, y = 2 * Math.random() - 1, r = Math.sqrt(1 - y * y), speed = (36 + (k % 3) * 8) * (.82 + Math.random() * .25);
        spark(p, new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(speed), burst, 1.5 + Math.random() * .8, repeat, 1.5, glow, .15, .17);
      }
      spark(new THREE.Vector3(p.x * .94, 2, p.z * .94), new THREE.Vector3(p.x * .06 / .9, (p.y - 2) / .9 + 4.4, p.z * .06 / .9), burst - .9, .9, repeat, .01, white, .05, .12);
    });
    // One streak, drawn once for every spark. position holds which end and which edge a corner is.
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, 1, 0, 1, -1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, list, n] of [['origin', from, 3], ['push', push, 3], ['life', life, 4], ['tone', tone, 3], ['shape', shape, 2]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), n));
    this.sparks = {time: {value: 0}, screen: {value: new THREE.Vector2(1, 1)}, zoom: {value: 1}};
    const streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: this.sparks, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 origin, push, tone; attribute vec4 life; attribute vec2 shape; uniform float time, zoom; uniform vec2 screen; varying vec3 vTone; varying float vSide;
        vec3 fly( float a ) { float d = life.w, e = 1.0 - exp( - d * a ); vec3 p = origin + push * e / d; p.y -= 9.8 * ( a - e / d ) / d; if ( p.y < 0.02 ) p.y = 0.02 + ( 0.02 - p.y ) * 0.25; return p; }
        void main() { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vTone = vec3( 0.0 ); vSide = position.y; float age = time - life.x; if ( age < 0.0 ) return; age = mod( age, life.z ); if ( age > life.y ) return;
        float k = age / life.y; mat4 see = projectionMatrix * viewMatrix; vec4 head = see * vec4( fly( age ), 1.0 ), tail = see * vec4( fly( max( 0.0, age - shape.x ) ), 1.0 ); if ( head.w < 0.3 || tail.w < 0.3 ) return;
        vec4 at = position.x < 0.5 ? head : tail; vec2 way = ( head.xy / head.w - tail.xy / tail.w ) * screen; float span = length( way ); way = span > 0.01 ? way / span : vec2( 0.0, 1.0 );
        float wide = shape.y * zoom / at.w, thin = max( 0.75, wide ); at.xy += vec2( - way.y, way.x ) * position.y * thin * 2.0 / screen * at.w; if ( position.x < 0.5 ) at.xy += way * thin * 2.0 / screen * at.w;
        vTone = tone * pow( 1.0 - k, 1.1 ) * ( position.x > 0.5 ? 0.25 : 2.6 ) * mix( 1.0, clamp( wide / 0.75, 0.0, 1.0 ), 0.4 ); gl_Position = at; }`,
      fragmentShader: 'varying vec3 vTone; varying float vSide; void main() { gl_FragColor = vec4( vTone * ( 1.0 - vSide * vSide * 0.8 ), 1.0 ); }'}));
    streaks.frustumCulled = false;
    streaks.renderOrder = 5;
    this.scene.add(streaks);
  }

  // The floor shows everything standing on it upside down, a little blurred: drawn once more from below at half the size.
  makeMirror() {
    const target = new THREE.WebGLRenderTarget(4, 4), eye = new THREE.PerspectiveCamera(), matrix = new THREE.Matrix4();
    target.texture.encoding = THREE.sRGBEncoding;
    this.mirror = {target, eye, matrix, view: {value: matrix}, map: {value: target.texture}};
    for (const [mesh, strength] of this.floors) mesh.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {mirrorView: this.mirror.view, mirrorMap: this.mirror.map, mirrorShine: {value: strength}});
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform mat4 mirrorView;\nvarying vec4 vMirror;\nvarying vec3 vStand;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vStand = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n  vMirror = mirrorView * vec4( vStand, 1.0 );');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D mirrorMap;\nuniform float mirrorShine;\nvarying vec4 vMirror;\nvarying vec3 vStand;\nvoid main() {')
        .replace('#include <envmap_fragment>', `vec2 mirrorAt = vMirror.xy / vMirror.w; float away = length( cameraPosition - vStand ), soft = 0.018 / max( 1.0, away * 0.5 ) + 0.0012; vec3 seen = vec3( 0.0 );
          for ( int i = 0; i < 9; i ++ ) { float a = float( i ) * 2.4, r = sqrt( float( i ) / 9.0 ) * soft; vec3 s = texture2D( mirrorMap, mirrorAt + vec2( cos( a ) * 0.6, sin( a ) ) * r ).rgb; seen += s * s; }
          float low = 1.0 - abs( cameraPosition.y - vStand.y ) / max( 0.01, away ); outgoingLight += seen / 9.0 * mirrorShine * mix( 0.1, 0.62, low * low * low );`);
    };
  }
  drawMirror() {
    const {renderer: r, camera, scene, floors, mirror: {target, eye, matrix}} = this, spin = new THREE.Matrix4().extractRotation(camera.matrixWorld), ahead = new THREE.Vector3(0, 0, -1).applyMatrix4(spin);
    eye.position.copy(camera.position).y *= -1;
    eye.up.set(0, 1, 0).applyMatrix4(spin).y *= -1;
    eye.lookAt(eye.position.x + ahead.x, eye.position.y - ahead.y, eye.position.z + ahead.z);
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    for (const [mesh] of floors) mesh.visible = false;
    r.setRenderTarget(target);
    r.clear();
    r.render(scene, eye);
    r.setRenderTarget(null);
    for (const [mesh] of floors) mesh.visible = true;
  }

  // ── Each moment ──────────────────────────────────────────
  // Round the car, one shot after another: low at the nose, along the lit side, the trophy, from behind with the crowd in
  // front of it, the other side, over the top, across to the stands and back out to the front. Each takes how far through it is, from 0 to 1.
  shots() {
    if (this.list) return this.list;
    const mix = (a, b, p) => a + (b - a) * p, R = (...at) => this.round(...at), tip = this.roof() + this.mood.tall * .45, V = (x, y, z) => new THREE.Vector3(x, y, z);
    return this.list = [
      p => [R(mix(2, 26, p), mix(4.5, 4.8, p), mix(.42, .62, p)), V(0, 1.12, 0), 42],
      p => [R(mix(44, 88, p), 5.3, mix(1.5, 1.15, p)), V(0, .95, 0), 44],
      p => [R(mix(96, 150, p), 2.7, mix(2.05, 1.8, p)), R(0, .1, tip - .06), 34],
      p => [R(mix(158, 204, p), 4.9, mix(1.2, 2.3, p)), V(0, 1.2, .6), 46],
      p => [R(mix(-104, -52, p), 5.2, mix(.7, 1.3, p)), V(0, 1, 0), 44],
      p => [R(mix(-24, 6, p), mix(6.6, 5.8, p), mix(9.4, 7.9, p)), V(0, .2, 1.5), 44],
      p => [R(mix(126, 74, p), 5.9, mix(4.5, 3.7, p)), V(0, 1.35, 0), 56],
      p => [R(mix(24, -16, p), 9.7, mix(3.4, 2.9, p)), V(0, 1.55, -.7), 49],
    ];
  }
  aim(t) {
    const {open, shot} = WIN_TIME, ease = k => k * k * (3 - 2 * k);
    let pos, look, fov;
    if (t < open || this.still) {
      // One move: from under the nose, back and up until the whole of Victory Lane is there.
      const k = ease(Math.min(1, t / open)), far = 3.7 + 6 * k;
      pos = this.round(-22 + 34 * k, far, .42 + 2.5 * k ** 1.4);
      look = new THREE.Vector3(0, 1.05 + .5 * k, -.7 * k);
      fov = 44 + 5 * k;
    } else {
      const n = (t - open) / shot, list = this.shots(), k = n - Math.floor(n);
      [pos, look, fov] = list[Math.floor(n) % list.length](k);
    }
    if (this.fov !== fov) { this.camera.fov = this.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
  }

  draw(t) {
    const canvas = this.renderer.domElement;
    this.aim(t);
    this.flashes.time.value = this.sparks.time.value = this.strips.time.value = this.beat.value = t;
    this.flashes.scale.value = canvas.height;
    this.sparks.screen.value.set(canvas.width, canvas.height);
    this.sparks.zoom.value = canvas.height / Math.tan(this.camera.fov * Math.PI / 360) / 2;
    const warm = [0, 0];
    for (const p of this.pylons) {
      const on = this.blast(p, t), flicker = .85 + .15 * Math.sin(t * 61 + p.at.x * 9);
      p.glow.material.opacity = on * flicker * .9;
      p.glow.scale.setScalar(.7 + on * 1.5);
      p.glow.visible = on > .01;
      warm[p.side > 0 ? 1 : 0] += on * flicker / this.pylons.length * 2;
    }
    this.warm.forEach((light, i) => { light.intensity = warm[i] * 1.5; });
    // The nearest burst colors the light on everything.
    let power = 0;
    for (const {burst, color, repeat} of this.shells) {
      const age = t - burst;
      if (age < 0) continue;
      const now = Math.exp(-(age % repeat) * 3.2);
      if (now > power) { power = now; this.pop.color.copy(color); }
    }
    this.pop.intensity = power * .8;
    if (!this.box.classList.contains('ready') && (t >= WIN_TIME.ready || this.still)) {
      this.box.classList.add('ready');
      this.box.querySelector('[data-answer]').focus({preventScroll: true});
    }
    if (this.mirror) this.drawMirror();
    this.renderer.render(this.scene, this.camera);
  }

  close() {
    cancelAnimationFrame(this.frame);
    removeEventListener('resize', this.fit);
    this.scene.traverse(m => {
      if (m.geometry) m.geometry.dispose();
      if (m.isInstancedMesh) m.dispose();
      for (const material of [].concat(m.material || [])) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); material.dispose(); }
    });
    this.shine.dispose();
    this.env?.dispose();
    this.mirror?.target.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.box.remove();
  }
}
