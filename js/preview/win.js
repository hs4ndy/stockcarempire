// Winning a race. Right after the race your car stands in Victory Lane, the trophy on its roof: a checkered floor, a wall
// with your name on it, stands full of people on their feet, and pylons all round that shoot sparks into the air. The
// camera pulls back from the nose until the whole place is in the picture, then goes round the car until you press Next.
// Each series has its own Victory Lane and trophy, and it all grows as you move up: four pylons and a few rows of
// bleachers for Grassroots, up to eight pylons and ten rows for Premier, with fireworks behind it at dusk and at night.
// The sky and the light are those of the race you just won.
// Everything here follows the clock alone, so any moment can be drawn by itself. Loaded by winMoment in
// js/preview/race.js only when you win. Borrows the car from reveal.js.

// Seconds on screen: the first sparks, Next, the first fireworks, the end of the opening move, then each shot after it.
// Every `again` seconds the pylons go off twice: from the front to the back, then from the back to the front.
const WIN_TIME = {fire: .85, ready: 2.4, shells: 1.9, open: 5.6, shot: 5.4, again: 6.4, waves: [[0, 1.7, 1], [3.4, 1.3, -1]]};

// What the series brings: its trophy, colors and size, and which side the car shows to the light.
const WIN_LOOKS = {
  grassroots: {
    trophy: 'grassroots-win', tall: .56, side: 1, asphalt: '#6f6a66', flashes: 50, pylons: [50], pylon: 2.5, power: 8.8, wall: [8.4, 2.5], rows: 4, rise: .34, reach: 9.4, stand: 7.6, gloss: .35,
    paint: '#173a28', ink: '#f3ead6', trim: '#c98f58', light: '#ffb964', seats: '#a9afb2',
  },
  challenger: {
    trophy: 'challenger-win', tall: .68, side: -1, asphalt: '#54575c', flashes: 90, pylons: [46, 90], pylon: 3.1, power: 10.2, wall: [10, 3], rows: 7, rise: .37, reach: 10.3, stand: 8.6, gloss: .7,
    paint: '#10234c', ink: '#ffffff', trim: '#b9c3cd', light: '#6db4ff', seats: '#24447c',
  },
  premier: {
    trophy: 'premier-win', tall: .74, side: -1, asphalt: '#4b4d53', flashes: 150, pylons: [44, 72, 100], pylon: 3.8, power: 11.8, wall: [12, 3.6], rows: 10, rise: .4, reach: 11.4, stand: 9.8, gloss: 1,
    paint: '#0c0d10', ink: '#ffffff', trim: '#e0b04a', light: '#ffc95c', seats: '#23262c', shells: true,
  },
};
// What the time of day of the race brings. sky: the same colors as over the race (LOOKS in track.js), from the horizon up.
// sun: its glow in the sky, how strong and how high. lamps: the track lights, 0 when they are off. pool: how dark it gets
// away from the car. signs: how much light the panels give of their own. mirror and paintwork: how much the floor and the
// car reflect. halos: how far the sparks glow into the air. Only dusk and night are dark enough for fireworks.
const WIN_TIMES = {
  midday: {
    sky: [[0, '#dce9f0'], [.1, '#b9d4e8'], [.38, '#73a6d8'], [1, '#3b78c0']], sun: ['#fff2de', .5, .9], haze: '#cfe0ea', trees: '#4c6650', stars: 0, grass: '#5d7a3f',
    key: ['#fff2de', 2.1, [16, 38, 30]], fill: ['#d8e8ff', .5], hemi: ['#d8e8ff', '#6d6a5c', .85], lamps: 0, pool: 0, signs: .3, mirror: .4, paintwork: .35, halos: .3, shades: true,
  },
  sunset: {
    sky: [[0, '#ffb36b'], [.05, '#f59a6a'], [.14, '#c98a8e'], [.34, '#6d7fae'], [1, '#2b4a7e']], sun: ['#ffad66', .55, .05], haze: '#8a6152', trees: '#1f191c', stars: 0, grass: '#2f3a22',
    key: ['#ffc48c', 1.75, [19, 18, 42]], fill: ['#a9b6e6', .6], hemi: ['#b3b4d0', '#5a4334', 1], lamps: 0, pool: .25, signs: .8, mirror: .8, paintwork: .5, halos: .6, shades: true,
  },
  dusk: {
    sky: [[0, '#e9a98a'], [.05, '#c99aa0'], [.14, '#7f93b8'], [.32, '#33527d'], [.62, '#0e1c33'], [1, '#0a1428']], sun: ['#e08a70', .3, .05], haze: '#262947', trees: '#0a0c16', stars: 0, grass: '#1b2620',
    key: ['#eef2ff', 1.75, [15, 27, 20]], fill: ['#93a3e0', .35], hemi: ['#9aa2cc', '#2b2d38', .42], lamps: 1, pool: .72, signs: 1, mirror: 1, paintwork: .65, halos: .7, fireworks: true,
  },
  night: {
    sky: [[0, '#1b2333'], [.06, '#121a2a'], [.25, '#080d18'], [1, '#03060c']], sun: ['#2c3a66', .25, .05], haze: '#0a0e1a', trees: '#04050a', stars: 220, grass: '#101812',
    key: ['#f6f7ff', 1.8, [15, 27, 20]], fill: ['#8c9cd8', .3], hemi: ['#8f97b4', '#22242c', .3], lamps: 1.15, pool: .86, signs: 1, mirror: 1, paintwork: .8, halos: 1, fireworks: true,
  },
};

class Win {
  // board: the finishing order, the winner first, as [{number}]. track is where the race was, time when it was.
  constructor(look, {still = false, low = false, series = 'premier', time = 'midday', driver = '', track = '', board = []} = {}) {
    Object.assign(this, {still, low, series, board, driver, track, mood: {...(WIN_LOOKS[series] || WIN_LOOKS.premier), ...(WIN_TIMES[time] || WIN_TIMES.midday)}});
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
    this.side = this.mood.side;
    this.boxes = [];
    Reveal.prototype.makeCar.call(this, look);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * this.mood.paintwork;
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
        g.fillStyle = sky[sky.length - 1][1];
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = `rgba(255,255,255,${Math.min(1, .85 * lamps)})`;
        for (const x of [30, 206]) for (let y = 20; y < 250; y += 54) g.fillRect(x, y, 20, 30);
        return c;
      }
      // The top of a side is halfway up the sky.
      for (const [high, color] of sky) if (high < .7) fall.addColorStop(.5 - high / Math.sqrt(1 - high * high) / 2, color);
      fall.addColorStop(.51, '#101114'); fall.addColorStop(1, '#1a1b1e');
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
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({map, emissiveMap: map, emissive: new THREE.Color(1, 1, 1).multiplyScalar(bright * this.mood.signs)}));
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
    const {sky, sun, trees, stars, grass} = this.mood, stops = [...sky], glow = new THREE.Vector3(.41 * this.side, sun[2], .91).normalize();
    while (stops.length < 6) stops.push(stops[stops.length - 1]);
    this.scene.background = this.tone(stops[2][1]);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: {at: {value: stops.map(([high]) => high)}, tint: {value: stops.map(([, color]) => this.tone(color))}, sun: {value: glow}, glow: {value: this.tone(sun[0]).multiplyScalar(sun[1])}},
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform float at[ 6 ]; uniform vec3 tint[ 6 ]; uniform vec3 sun, glow; varying vec3 vDir;
        void main() { vec3 d = normalize( vDir ), c = tint[ 0 ]; float h = max( 0.0, d.y );
        for ( int i = 1; i < 6; i ++ ) c = mix( c, tint[ i ], clamp( ( h - at[ i - 1 ] ) / max( at[ i ] - at[ i - 1 ], 1e-4 ), 0.0, 1.0 ) );
        float near = max( 0.0, dot( d, sun ) ); c += glow * ( pow( near, 9.0 ) * 0.55 + pow( near, 90.0 ) * 0.9 );
        gl_FragColor = linearToOutputTexel( vec4( c, 1.0 ) ); }`}));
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
    const [x, y, z] = key[2];
    sun.position.set(x * this.side, y, z);
    other.position.set(-x * this.side, 18, -z);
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
    const bulbs = new THREE.MeshBasicMaterial({map: this.picture(128, 64, g => { g.fillStyle = '#14171a'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc(12 + x * 20.8, 11 + y * 21, 8, 0, 7); g.fill(); } }), color: new THREE.Color(1, 1, .98).multiplyScalar(lamps ? 1.7 * lamps : .42), toneMapped: false, side: THREE.DoubleSide, fog: false});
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
      glow.visible = lamps > 0;
      this.scene.add(face, glow);
    }
  }

  // The checkered floor with its name on it, on a paved yard that gets darker farther out. Both shine a little.
  makeFloor() {
    const {asphalt, paint, ink, trim, pool, gloss, mirror} = this.mood, wide = 10.4, long = 12.8, size = this.low ? 1024 : 2048, dots = size / long;
    this.floors = [];
    const lay = (w, h, map, z, y, shine, order) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhongMaterial({map, specular: this.tone('#3c4148'), shininess: 24}));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, y, z);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      this.floors.push([mesh, shine * gloss * mirror]);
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
    const sides = new THREE.InstancedMesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshLambertMaterial({map: face, emissiveMap: face, emissive: new THREE.Color(1, 1, 1).multiplyScalar(.42 * this.mood.signs)}), this.pylons.length * 4), strip = new THREE.InstancedMesh(new THREE.BoxGeometry(.055, tall, .055), null, this.pylons.length * 4), waits = [], m = new THREE.Matrix4(), foot = .22;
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

    // Flashes from the photographers' cameras and the fans' phones: a dot that is bright for a twentieth of a second.
    const at = [], when = [], [phones, cameras] = this.flashFrom;
    for (let i = 0; i < (low ? flashes >> 1 : flashes); i++) {
      const list = i % 3 && phones.length ? phones : cameras, p = list[i % 3 ? Math.random() * list.length | 0 : i / 3 % list.length];
      at.push(p.x, p.y, p.z);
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

  // The fans and the photographers. Each kind is one figure drawn for everybody, with clothes, skin, hair and a pose of
  // their own, and the graphics card moves them. Many fans wear the color of the car that won.
  makePeople(people, look) {
    this.beat = {value: 0};
    this.flashFrom = [[], []];
    const kinds = [people.filter(([, kind]) => !kind), people.filter(([, kind]) => kind)];
    kinds.forEach((list, kind) => list.length && this.scene.add(this.makeCrowd(list.map(([m]) => m), look, !!kind)));
  }
  // What each part is: 0 shirt, 1 skin, 2 hair or cap, 3 pants, 4 a cap's brim, 5 long hair, 6 shoes, 7 sunglasses,
  // 8 vest, 9 lower legs; on what they hold 30 black, 31 lens, 32 glass, 33 the flash's face, 34 white, 35 a phone.
  // 10 sleeve, 11 lower arm and 12 hand of the right arm; 20, 21 and 22 of the left.
  figure(press) {
    const {low} = this, n = low ? 5 : press ? 10 : 7, at = [], normal = [], part = [], index = [];
    // A round shape from the bottom up: rings of [how wide, how high]. `slot` leaves out the piece in front.
    const round = (rings, n, what, {x = 0, y = 0, z = 0, wide = 1, deep = 1, ahead = false, slot = false} = {}) => {
      const base = at.length / 3;
      rings.forEach(([r, h], j) => {
        const [r0, h0] = rings[Math.max(0, j - 1)], [r1, h1] = rings[Math.min(rings.length - 1, j + 1)], long = Math.hypot(r1 - r0, h1 - h0) || 1, out = (h1 - h0) / long, up = (r0 - r1) / long;
        for (let i = 0; i < n; i++) {
          const a = (i + .5) / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), m = Math.hypot(s * out / wide, up, c * out / deep) || 1;
          // `ahead` lays it down, pointing the way the figure looks.
          if (ahead) { at.push(x + s * r * wide, y - c * r * deep, z + h); normal.push(s * out / wide / m, -c * out / deep / m, up / m); }
          else { at.push(x + s * r * wide, y + h, z + c * r * deep); normal.push(s * out / wide / m, up / m, c * out / deep / m); }
          part.push(what);
        }
      });
      for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
        if (slot && i === n - 1) continue;
        const a = base + j * n + i, b = base + j * n + (i + 1) % n;
        if (rings[j][0]) index.push(a, b, b + n);
        if (rings[j + 1][0]) index.push(a, b + n, a + n);
      }
    };
    const box = (w, h, d, x, y, z, what) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), base = at.length / 3;
      at.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array);
      for (let i = 0; i < 24; i++) part.push(what);
      index.push(...[...g.index.array].map(i => i + base));
    };
    const legs = low ? 4 : press ? 7 : 5;
    for (const x of [-.088, .088]) {
      if (press) { round([[.062, .05], [.058, .24], [.07, .46]], legs, 9, {x}); round([[.079, .43], [.09, .7], [.082, .82]], legs, 3, {x}); box(.1, .075, .25, x, .038, .035, 6); }
      else round([[.06, 0], [.077, .82]], legs, 3, {x});
    }
    const chest = [[.188, .79], [.176, .93], [.182, 1.12], [.2, 1.27], [.182, 1.375], [.095, 1.44], [.045, 1.465]];
    round(low ? chest.filter((_, i) => i % 2 === 0) : chest, n, 0, {deep: .64});
    round([[.05, 1.41], [.048, 1.52]], low ? 4 : 6, 1);
    const head = [[0, -.13], [.055, -.118], [.088, -.05], [.099, .03], [.084, .1], [0, .138]];
    round(low ? head.filter((_, i) => i !== 1) : head, n, 1, {y: 1.605, wide: .93, deep: 1.06});
    round([[.107, .012], [.11, .06], [.088, .118], [0, .158]], n, 2, {y: 1.605, z: -.014, wide: .97, deep: 1.1});
    round([[.062, -.22], [.098, -.1], [.106, .03]], n, 5, {y: 1.605, z: -.03, deep: .84});
    box(.16, .014, .11, 0, 1.628, .142, 4);
    if (!press) box(.165, .034, .03, 0, 1.622, .097, 7);
    if (!press && !low) for (const x of [-.034, .034]) box(.019, .024, .012, x, 1.618, .095, 30);
    // An arm is two bones. Along each one y runs from the joint it hangs from to the next; the ends are round and reach
    // into the body and each other, so an arm never comes apart however it bends.
    const thin = low ? 4 : press ? 8 : 5;
    for (const arm of [10, 20]) {
      round(low ? [[.05, -.045], [.064, .02], [.05, .28]] : [[0, -.066], [.054, -.04], [.067, .015], [.057, .14], [.05, .26], [0, .305]], thin, arm);
      round(low ? [[.048, -.03], [.034, .25]] : [[0, -.05], [.046, -.012], [.043, .08], [.033, .25]], thin, arm + 1);
      round(low ? [[.03, .235], [.043, .29], [0, .35]] : [[.028, .235], [.044, .27], [.04, .315], [0, .352]], thin, arm + 2, {deep: .72});
    }
    if (press) {
      // The vest over the shirt, open in front, and a pass round the neck.
      round([[.205, .82], [.196, .95], [.203, 1.12], [.221, 1.27], [.2, 1.385], [.12, 1.44]], n, 8, {deep: .68, slot: true});
      box(.062, .09, .008, 0, 1.13, .134, 34);
      for (const x of [-.026, .026]) box(.008, .2, .006, x, 1.27, .13, 30);
      // The camera at the eye: body, grip, viewfinder, a lens that can be long, and a flash on top with its face to the car.
      box(.15, .1, .068, 0, 1.592, .188, 30);
      box(.036, .108, .036, -.07, 1.588, .226, 30);
      box(.062, .042, .07, 0, 1.655, .185, 30);
      box(.034, .034, .034, .055, 1.65, .185, 34);
      round([[.03, .218], [.036, .224], [.036, .285], [.042, .29], [.042, .34], [.046, .345], [.046, .37], [.034, .37]], 10, 31, {y: 1.588, ahead: true});
      round([[.036, .362], [0, .366]], 10, 32, {y: 1.588, ahead: true});
      box(.036, .034, .036, 0, 1.69, .18, 30);
      box(.082, .056, .088, 0, 1.732, .19, 30);
      box(.074, .046, .008, 0, 1.732, .238, 33);
    } else { box(.076, .152, .012, .02, 1.62, .4, 30); box(.066, .138, .002, .02, 1.62, .393, 35); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    g.setIndex(index);
    return g;
  }
  makeCrowd(places, look, press) {
    const g = this.figure(press), any = list => list[Math.random() * list.length | 0], put = {shirt: [], skin: [], hair: [], pants: [], pose: [], gear: []}, add = (key, hex, ...more) => { const c = this.tone(hex); put[key].push(c.r, c.g, c.b, ...more); };
    const plain = ['#e9e8e3', '#c8ccd0', '#4a5059', '#2b3a5c', '#8f1d2a', '#2d4a7c', '#6f7a83', '#d8c9a6', '#47603f', '#b8562c', '#26282d', '#7d8fa8'], team = [look.color, look.color, look.stripeColor].filter(Boolean);
    // Photographers each dress in their own way: nobody next to anybody wears the same.
    const shirts = ['#4f8fc4', '#c8452f', '#e8e2d2', '#5f9a55', '#e3a72f', '#8a5fae', '#2f8f8c', '#d9774a', '#9aa7b4', '#c94f7c', '#3e5f9e', '#efefec'], bottoms = ['#40597f', '#b8a17a', '#4b4f55', '#6a7048', '#8c939a', '#2f4466'], caps = ['#c23b2e', '#2f5d9e', '#e8e6df', '#3f4a52', '#3f7f4f', '#d99a2b'], natural = ['#1b1512', '#2f2019', '#4d3524', '#8a5a34', '#b98d52', '#8d8a86'];
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), places.length), own = new THREE.Matrix4(), first = Math.random() * 12 | 0, eye = new THREE.Vector3();
    places.forEach((m, i) => {
      const s = .93 + Math.random() * .13, way = Math.random(), cap = press ? i % 5 < 2 : way * 7 % 1 < .5, long = !cap && Math.random() < .42;
      own.copy(m).multiply(new THREE.Matrix4().makeRotationY((Math.random() - .5) * (press ? .24 : .5)).scale(new THREE.Vector3(s, s, s)));
      mesh.setMatrixAt(i, own);
      add('shirt', press ? shirts[(first + i * 5) % 12] : Math.random() < .36 ? any(team) : any(plain));
      add('skin', any(['#f0c8a8', '#e0ac86', '#c68a62', '#9c6540', '#6f4529', '#f3d3b8']));
      add('hair', cap ? press ? caps[(first + i) % 6] : any(Math.random() < .5 ? team : plain) : any(natural), cap ? 1 : long ? 2 : 0);
      add('pants', press ? bottoms[(first + i * 5) % 6] : any(bottoms));
      // Which way each arm is: 0 down, 1 up, 2 clapping, 3 holding a phone, 4 at a camera. Then how fast and where in the beat.
      const [left, right] = press ? [4, 4] : way < .4 ? [1, 1] : way < .52 ? [1, 0] : way < .64 ? [0, 1] : way < .82 ? [2, 2] : [3, way < .92 ? 1 : 3];
      put.pose.push(left, right, 5 + Math.random() * 4, Math.random() * 6.28);
      // Long sleeves; a vest (which color) or sunglasses; shorts; how long the lens is.
      put.gear.push(Math.random() < (press ? .35 : .3) ? 1 : 0, press ? [0, 1, 0, 2, 3, 0, 4][(first + i) % 7] : this.mood.shades && Math.random() < .3 ? 1 : 0, press && i % 4 === 1 ? 1 : 0, press && i % 3 === 0 ? 2.1 : 1);
      if (press) this.flashFrom[1].push(eye.set(0, 1.732, .3).applyMatrix4(own).clone());
      else if (left === 3) this.flashFrom[0].push(eye.set(.02, 1.66, .44).applyMatrix4(own).clone());
    });
    for (const key in put) g.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(put[key]), put[key].length / places.length));
    mesh.material.onBeforeCompile = shader => {
      shader.uniforms.beat = this.beat;
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `attribute float part; attribute vec3 shirt, skin, pants; attribute vec4 hair, pose, gear; uniform float beat; varying vec3 vWear;
          mat3 bone; vec3 joint; float stretch;
          // Where the shoulder, elbow and hand of this arm are, and from them the bone this point belongs to.
          void reach() {
            float side = part > 15.0 ? 1.0 : - 1.0, how = part > 15.0 ? pose.x : pose.y, go = sin( beat * pose.z + pose.w + side * 0.25 );
            vec3 s = vec3( side * 0.176, 1.335, 0.0 ), e, h;
            if ( how < 0.5 ) { e = s + vec3( side * 0.075, - 0.25, - 0.02 ); h = e + vec3( - side * 0.02, - 0.27, 0.09 ); }
            else if ( how < 1.5 ) { float a = 0.62 + go * 0.2 + sin( pose.w * 3.0 ) * 0.14, b = 0.12 + go * 0.34 + sin( pose.w * 5.0 ) * 0.12; e = s + 0.265 * normalize( vec3( side * sin( a ), cos( a ), 0.22 ) ); h = e + 0.29 * normalize( vec3( side * sin( b ), cos( b ), 0.12 ) ); }
            else if ( how < 2.5 ) { float clap = abs( go ); e = s + vec3( side * 0.07, - 0.215, 0.13 ); h = vec3( side * ( 0.035 + 0.1 * clap ), 1.27, 0.33 ); }
            else if ( how < 3.5 ) { e = s + vec3( side * 0.05, - 0.1, 0.235 ); h = vec3( 0.02 + side * 0.045, 1.55, 0.39 ); }
            else if ( side < 0.0 ) { e = vec3( - 0.285, 1.2, 0.15 ); h = vec3( - 0.078, 1.56, 0.215 ); }
            else { e = vec3( 0.2, 1.17, 0.2 ); h = vec3( 0.02, 1.515, 0.3 ); }
            bool low = mod( part, 10.0 ) > 0.5; joint = low ? e : s; vec3 along = low ? h - e : e - s; stretch = length( along ) / ( low ? 0.29 : 0.265 );
            vec3 y = normalize( along ), x = normalize( cross( y, vec3( 0.0, 0.05, 1.0 ) ) ); bone = mat3( x, y, cross( x, y ) );
          }
          void main() {
          bool sleeve = part == 10.0 || part == 20.0 || ( ( part == 11.0 || part == 21.0 ) && gear.x > 0.5 );
          bool arm = part > 9.5 && part < 25.0;
          vWear = part < 0.5 || sleeve ? shirt : part == 2.0 || part == 4.0 || part == 5.0 ? hair.rgb : part == 3.0 || ( part == 9.0 && gear.z < 0.5 ) ? pants
            : part == 6.0 ? mix( vec3( 0.03 ), vec3( 0.62 ), step( 0.5, fract( pose.w * 7.0 ) ) ) : part == 7.0 ? vec3( 0.012 )
            : part == 8.0 ? ( gear.y < 1.5 ? vec3( 0.42, 0.32, 0.17 ) : gear.y < 2.5 ? vec3( 0.86, 0.2, 0.03 ) : gear.y < 3.5 ? vec3( 0.05, 0.13, 0.36 ) : vec3( 0.2, 0.24, 0.16 ) )
            : part == 30.0 ? vec3( 0.022 ) : part == 31.0 ? ( gear.w > 1.5 ? vec3( 0.7, 0.68, 0.61 ) : vec3( 0.03 ) ) : part == 32.0 ? vec3( 0.03, 0.05, 0.13 ) : part == 33.0 ? vec3( 1.5 ) : part == 34.0 ? vec3( 0.75 ) : part == 35.0 ? vec3( 0.25, 0.4, 0.65 ) : skin;
          if ( arm ) reach();`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  if ( arm ) objectNormal = bone * objectNormal;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if ( arm ) transformed = joint + bone * vec3( transformed.x, transformed.y * stretch, transformed.z );
          if ( part == 31.0 || part == 32.0 ) transformed.z = 0.218 + ( transformed.z - 0.218 ) * gear.w;
          bool away = part == 4.0 && ( hair.a < 0.5 || hair.a > 1.5 ) || part == 5.0 && hair.a < 1.5 || ( part == 7.0 || part == 8.0 ) && gear.y < 0.5${press ? '' : ' || part >= 30.0 && transformed.z > 0.3 && pose.x < 2.5'};
          if ( away ) transformed = vec3( 0.0, 1.2, 0.0 );${press ? '' : `
          if ( pose.x == 1.0 || pose.y == 1.0 ) transformed.y += abs( sin( beat * pose.z * 0.5 + pose.w ) ) * 0.06;`}`);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vWear;\nvoid main() {').replace('#include <color_fragment>', 'diffuseColor.rgb *= vWear;');
    };
    mesh.material.customProgramCacheKey = () => press ? 'press' : 'fans';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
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
    hall.add(new THREE.Mesh(new THREE.SphereGeometry(40, 16, 10), new THREE.MeshBasicMaterial({color: this.tone(this.mood.sky[2][1]), side: THREE.BackSide})));
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; panel(5, 3, Math.cos(a) * 15, 7, Math.sin(a) * 15, '#fff4e2', 4); panel(3, 8, Math.cos(a + .5) * 18, 0, Math.sin(a + .5) * 18, this.mood.sun[0], 1.3); panel(1.1, 9, Math.cos(a + .85) * 16, 1, Math.sin(a + .85) * 16, '#ffffff', 2.6); }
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
    const {power} = this.mood, shells = this.mood.shells && this.mood.fireworks, {low} = this, from = [], push = [], life = [], tone = [], shape = [], {fire, again, waves} = WIN_TIME;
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
  aim(t, view) {
    const {open, shot} = WIN_TIME, ease = k => k * k * (3 - 2 * k);
    let pos, look, fov;
    if (view) [pos, look, fov] = view;
    else if (t < open || this.still) {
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

  draw(t, view) {
    const canvas = this.renderer.domElement;
    this.aim(t, view);
    this.flashes.time.value = this.sparks.time.value = this.strips.time.value = this.beat.value = t;
    this.flashes.scale.value = canvas.height;
    this.sparks.screen.value.set(canvas.width, canvas.height);
    this.sparks.zoom.value = canvas.height / Math.tan(this.camera.fov * Math.PI / 360) / 2;
    const warm = [0, 0];
    for (const p of this.pylons) {
      const on = this.blast(p, t), flicker = .85 + .15 * Math.sin(t * 61 + p.at.x * 9);
      p.glow.material.opacity = on * flicker * .9 * this.mood.halos;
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

  // The picture for the newspaper, from where the photographers stand, with every pylon going. Taken once the scene is
  // over and the screen is dark; it is drawn twice as large as it is kept, so its edges are smooth on Low too.
  photo() {
    cancelAnimationFrame(this.frame);
    const r = this.renderer, c = Object.assign(document.createElement('canvas'), {width: 1024, height: 576});
    r.setPixelRatio(1);
    r.setSize(c.width * 2, c.height * 2, false);
    this.mirror?.target.setSize(c.width, c.height);
    this.camera.aspect = c.width / c.height;
    this.fov = 0;
    this.draw(2.56, [this.round(13, this.mood.reach - .3, 2), new THREE.Vector3(0, 1.45 + this.mood.wall[1] * .14, -1.6), 34 * Math.pow(9.4 / this.mood.reach, .7)]);
    c.getContext('2d').drawImage(r.domElement, 0, 0, c.width, c.height);
    return c;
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
