// Winning a race. Right after the race your car is back on the front stretch with the checkered flag out of the window.
// It lights up its rear tires and drives a burnout that writes its own number on the track in rubber, beside the finish
// line. The camera goes up over it to read the number while the crowd's cameras flash, then looks round the car with the
// trophy on its roof until you press Next.
// Each series has its own track, stands, trophy and sky, and the show grows as you move up: a sunset for Grassroots,
// fountains of sparks along the walls for Challenger, and fireworks over the stands as well for Premier.
// Everything here follows the clock alone, so any moment can be drawn by itself. Loaded by winMoment in
// js/preview/race.js only when you win. Borrows the car from reveal.js and the track and stands from the race.

// Seconds on screen: the tires lighting up, Next, how long the camera stays over the number, then each shot after it.
const WIN_TIME = {launch: .95, first: 1.55, last: 1.75, ready: 2.4, hold: 2.5, shot: 4.8};

const WIN_LOOKS = {
  grassroots: {
    trophy: 'grassroots-win', tall: .56, sky: ['#28406b', '#8d6f86', '#ff9b52'], glow: ['#ffb066', 1.1], haze: '#8a6152', trees: '#1a1518', stars: 0,
    key: ['#ffc48c', 2.2, [40, 17, 22]], fill: ['#a9b6e6', .35], hemi: ['#b3b4d0', '#5a4334', .8], lamps: .75, pool: .25, asphalt: '#85807b', walls: '#b9b4aa', grass: '#2f3a22',
    light: '#ffe2bf', shade: '#7f6a78', fountains: 0, shells: 0, flashes: 120,
  },
  challenger: {
    trophy: 'challenger-win', tall: .68, sky: ['#0a1330', '#33346a', '#b5626a'], glow: ['#d5707a', .5], haze: '#262947', trees: '#0a0c16', stars: 90,
    key: ['#eef2ff', 1.75, [-15, 27, 20]], fill: ['#93a3e0', .35], hemi: ['#9aa2cc', '#2b2d38', .42], lamps: 1, pool: .72, asphalt: '#74777b', walls: '#b7bbbf', grass: '#1b2620',
    light: '#eef1ff', shade: '#5a6186', fountains: 7, shells: 0, flashes: 260,
  },
  premier: {
    trophy: 'premier-win', tall: .74, sky: ['#02030a', '#070b19', '#1b2440'], glow: ['#2c3a66', .4], haze: '#0a0e1a', trees: '#04050a', stars: 220,
    key: ['#f6f7ff', 1.8, [-15, 27, 20]], fill: ['#8c9cd8', .3], hemi: ['#8f97b4', '#22242c', .3], lamps: 1.15, pool: .86, asphalt: '#707277', walls: '#b9bdc1', grass: '#101812',
    light: '#f0f3ff', shade: '#4a5270', fountains: 11, shells: 34, flashes: 420,
  },
};

// The strokes of each number on a square of 1 by 1, the bottom left at 0, 0. A stroke is a list of smooth lines that
// meet at a corner; the tires grip on the way from one stroke to the next.
const WIN_DIGITS = {
  0: [[[[.5, 1], [.13, .84], [0, .5], [.13, .16], [.5, 0], [.87, .16], [1, .5], [.87, .84], [.5, 1]]]],
  1: [[[[0, .74], [.3, .85], [.52, 1]], [[.52, 1], [.52, 0]]]],
  2: [[[[.02, .72], [.18, .94], [.52, 1], [.88, .89], [.97, .67], [.78, .42], [.4, .19], [.02, 0]], [[.02, 0], [1, 0]]]],
  3: [[[[.03, .86], [.3, .99], [.64, .98], [.93, .82], [.88, .62], [.64, .53], [.38, .53]], [[.38, .53], [.7, .51], [.97, .34], [.9, .11], [.56, 0], [.24, .02], [0, .16]]]],
  4: [[[[.6, 1], [0, .3]], [[0, .3], [1, .3]]], [[[.72, .68], [.72, 0]]]],
  5: [[[[.94, 1], [.14, 1]], [[.14, 1], [.07, .56]], [[.07, .56], [.36, .65], [.7, .61], [.96, .43], [.97, .24], [.8, .06], [.48, 0], [.2, .03], [0, .15]]]],
  6: [[[[.86, .98], [.5, .88], [.17, .64], [.02, .32], [.14, .09], [.48, 0], [.84, .08], [1, .3], [.85, .52], [.5, .6], [.17, .49], [.03, .31]]]],
  7: [[[[0, 1], [1, 1]], [[1, 1], [.7, .62], [.46, .3], [.34, 0]]]],
  8: [[[[.5, .53], [.13, .65], [.05, .81], [.23, .97], [.5, 1], [.77, .97], [.95, .81], [.87, .65], [.5, .53], [.1, .39], [0, .2], [.2, .03], [.5, 0], [.8, .03], [1, .2], [.9, .39], [.5, .53]]]],
  9: [[[[.97, .69], [.83, .51], [.5, .4], [.15, .48], [0, .7], [.16, .92], [.52, 1], [.86, .91], [.98, .68], [.83, .36], [.5, .12], [.14, .02]]]],
};

class Win {
  // board: the finishing order, the winner first, as [{number, color}]. track is where the race was.
  constructor(look, {still = false, low = false, series = 'premier', driver = '', track = '', board = []} = {}) {
    Object.assign(this, {still, low, series, board, mood: WIN_LOOKS[series] || WIN_LOOKS.premier});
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
    Reveal.prototype.makeCar.call(this, look);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * .8;
    this.model = series === 'grassroots' ? SC_GRASSROOTS_TRACK_MODEL : SC_TRACK_MODEL;
    this.rideAlong();
    this.plan(String(look.number ?? '').replace(/\D/g, '').slice(0, 3) || '1');
    this.makeSky();
    this.makeTrack();
    this.makeStands();
    this.makeLamps();
    this.makeRubber();
    this.makeSmoke(look);
    this.makeFlag();
    this.makeTower();
    this.makeTrophy();
    this.makeShow(look);

    this.fit = () => {
      r.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
      r.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      if (this.still) this.draw(this.above + WIN_TIME.hold - .1);
    };
    addEventListener('resize', this.fit);
    this.fit();
    this.box.focus({preventScroll: true});
    if (still) return;
    this.start = performance.now();
    this.draw(0);
    const tick = () => { this.frame = requestAnimationFrame(tick); this.draw((performance.now() - this.start) / 1000); };
    this.frame = requestAnimationFrame(tick);
  }

  tone(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  // What the paint and glass reflect: this sky, dark stands round it, and rows of track lights.
  surroundings() {
    const {sky, glow, lamps} = this.mood, faces = [0, 1, 2, 3, 4, 5].map(i => {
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
      fall.addColorStop(0, sky[0]); fall.addColorStop(.36, sky[1]); fall.addColorStop(.5, i === 0 ? glow[0] : sky[2]); fall.addColorStop(.51, '#101114'); fall.addColorStop(1, '#1a1b1e');
      g.fillStyle = fall;
      g.fillRect(0, 0, 256, 256);
      if (i < 2) { g.fillStyle = '#0b0c10'; g.fillRect(0, 84, 256, 46); }
      g.fillStyle = `rgba(255,255,255,${Math.min(1, lamps)})`;
      for (const x of [34, 122, 210]) g.fillRect(x, 40, 22, 9);
      return c;
    });
    const cube = new THREE.CubeTexture(faces);
    cube.encoding = THREE.sRGBEncoding;
    cube.needsUpdate = true;
    return cube;
  }

  // ── The drive ────────────────────────────────────────────
  // The car in a frame of its own: the back wheels at 0, the nose toward +z.
  rideAlong() {
    const turned = new THREE.Group(), wheels = [], place = new THREE.Vector3();
    turned.rotation.y = this.nose > 0 ? 0 : Math.PI;
    turned.add(this.car);
    this.body = new THREE.Group();
    this.body.add(turned);
    this.rig = new THREE.Group();
    this.rig.rotation.order = 'YXZ';
    this.rig.add(this.body);
    this.rig.updateMatrixWorld(true);
    this.car.traverse(m => { if (m.name === 'Rolling stock-car wheel') wheels.push([m, m.getWorldPosition(place.clone())]); });
    const back = Math.min(...wheels.map(([, p]) => p.z)), rear = wheels.filter(([, p]) => p.z < 0);
    this.axle = -back;
    this.half = Math.max(...rear.map(([, p]) => p.x));
    this.body.position.z = this.axle;
    this.wheels = wheels.map(([m, p]) => { const flat = Math.cos(m.rotation.y) < 0; m.rotation.set(0, flat ? Math.PI : 0, 0, 'YXZ'); return {m, rear: p.z < 0, flat}; });
    // A soft dark patch under the car, so it stands on the track without shadows too.
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    g.filter = 'blur(7px)';
    g.fillStyle = '#000';
    g.fillRect(13, 15, 38, 98);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(this.size.side * 2 * 64 / 40, this.size.half * 2 * 128 / 100), new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), transparent: true, opacity: this.low ? .85 : .55, depthWrite: false}));
    under.rotation.x = -Math.PI / 2;
    under.position.set(0, .022, this.axle);
    under.renderOrder = 2;
    this.rig.add(under);
    this.scene.add(this.rig);
  }

  // Works out the whole burnout: where the back wheels are at every moment, which way the car points, and whether its
  // tires are burning. The number reads from the left side of the track, its top toward the far stands.
  plan(number) {
    const count = number.length, high = 12 * (count > 2 ? .8 : 1), wide = 7 * (count > 2 ? .72 : 1), gap = 3 * (count > 2 ? .9 : 1);
    const widths = [...number].map(d => d === '1' ? wide * .52 : wide), across = widths.reduce((a, b) => a + b, 0) + gap * (count - 1);
    const lines = [], middle = this.middle = count === 1 ? 13 : Math.max(11.7, across / 2 + 3.2);
    let from = middle - across / 2;
    this.wide = across;
    const link = to => { const last = lines.at(-1)?.points.at(-1); if (last) lines.push({burn: false, points: this.even([last, to])}); };
    [...number].forEach((digit, k) => {
      const spot = ([u, v]) => new THREE.Vector2((v - .5) * high + .5, from + u * wide);
      for (const stroke of WIN_DIGITS[digit]) {
        link(spot(stroke[0][0]));
        for (const line of stroke) lines.push({burn: true, points: this.even(line.map(spot))});
      }
      from += widths[k] + gap;
    });
    // Then it parks under the number, facing the finish line. It turns along the track first, so its nose stays off the wall.
    const end = lines.at(-1).points.at(-1), low = -7.9, stop = Math.max(4.6, Math.min(middle + 1.3, end.y - 6.6)), below = end.x < -3.5;
    const way = below ? [[Math.max(end.x - .3, -5.8), end.y - 1.7], [-7.2, Math.max(stop + 2.1, end.y - 4.3)]] : [[-2.4, stop + 6], [-5.7, stop + 4.3], [-7.35, stop + 2]];
    lines.push({burn: false, leave: true, points: this.even([end, ...way.map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(low, stop)])});

    // Every point on the way, with how far it is from the nearest corner.
    const path = [];
    for (const {burn, points, leave} of lines) points.forEach((p, i) => { if (i || !path.length) { if (leave && i === 1) this.leaveAt = path.length; path.push({x: p.x, z: p.y, burn, turn: Math.atan2((points[Math.min(i + 1, points.length - 1)].x - points[Math.max(i - 1, 0)].x), (points[Math.min(i + 1, points.length - 1)].y - points[Math.max(i - 1, 0)].y))}); } });
    const n = path.length, step = .1, near = new Float32Array(n).fill(99), bend = new Float32Array(n), leave = this.leaveAt;
    for (let i = 1; i < n; i++) {
      while (path[i].turn - path[i - 1].turn > Math.PI) path[i].turn -= 2 * Math.PI;
      while (path[i].turn - path[i - 1].turn < -Math.PI) path[i].turn += 2 * Math.PI;
      bend[i] = Math.abs(path[i].turn - path[i - 1].turn);
      if (bend[i] > .3) near[i] = 0;
    }
    for (let i = 1; i < n; i++) near[i] = Math.min(near[i], near[i - 1] + step);
    for (let i = n - 2; i >= 0; i--) near[i] = Math.min(near[i], near[i + 1] + step);
    // How fast: slower round a tight bend and into a corner, away from a stand and back to one.
    const smooth = k => k * k * (3 - 2 * k), at = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      let turning = 0;
      for (let k = Math.max(1, i - 8); k <= Math.min(n - 1, i + 8); k++) turning += bend[k] > .3 ? 0 : bend[k];
      const round = turning / (17 * step), fast = Math.min(15, Math.sqrt(32 / Math.max(.05, round))), least = i > leave ? 5 : 3.4, corner = least + (fast - least) * smooth(Math.min(1, near[i] / 3.2));
      at[i] = at[i - 1] + step / Math.max(.6, Math.min(corner, Math.sqrt(26 * i * step) + .6, Math.sqrt(24 * (n - 1 - i) * step) + .4));
    }
    // The same drive at even moments.
    const rate = this.rate = 120, total = at[n - 1], size = Math.ceil((WIN_TIME.launch + total) * rate) + 2, drive = this.drive = {x: new Float32Array(size), z: new Float32Array(size), aim: new Float32Array(size), burn: new Float32Array(size), pace: new Float32Array(size), size};
    const raw = new Float32Array(size);
    for (let i = 0, k = 0; i < size; i++) {
      const t = Math.min(total, Math.max(0, i / rate - WIN_TIME.launch));
      while (k < n - 2 && at[k + 1] < t) k++;
      const s = Math.min(1, Math.max(0, (t - at[k]) / Math.max(1e-5, at[k + 1] - at[k]))), a = path[k], b = path[k + 1];
      drive.x[i] = a.x + (b.x - a.x) * s; drive.z[i] = a.z + (b.z - a.z) * s;
      raw[i] = a.turn + (b.turn - a.turn) * s;
      drive.burn[i] = i / rate < WIN_TIME.launch ? 1 : b.burn ? 1 : 0;
      if (i) drive.pace[i] = Math.hypot(drive.x[i] - drive.x[i - 1], drive.z[i] - drive.z[i - 1]) * rate;
    }
    this.written = WIN_TIME.launch + at[this.leaveAt];
    this.parked = WIN_TIME.launch + total;
    // The car swings round ahead of each corner and hangs its tail out in every bend.
    const reach = 40, lead = 9, weights = Array.from({length: 2 * reach + 1}, (_, k) => Math.exp(-(((k - reach) / 17) ** 2) / 2)), sum = weights.reduce((a, b) => a + b, 0);
    const soft = new Float32Array(size), clamp = (v, m) => Math.max(-m, Math.min(m, v));
    for (let i = 0; i < size; i++) { let v = 0; for (let k = -reach; k <= reach; k++) v += weights[k + reach] * raw[Math.max(0, Math.min(size - 1, i + k + lead))]; soft[i] = v / sum; }
    for (let i = 0; i < size; i++) drive.aim[i] = soft[i] + clamp((soft[Math.min(size - 1, i + 1)] - soft[Math.max(0, i - 1)]) * rate / 2 * .085, .5) * drive.burn[i];
    // One softer pass, so the tail does not snap back as the tires stop burning.
    const eased = drive.aim.slice();
    for (let i = 0; i < size; i++) { let v = 0; for (let k = -12; k <= 12; k++) v += eased[Math.max(0, Math.min(size - 1, i + k))]; drive.aim[i] = v / 25; }

    // On screen the middle of a long number is passed over between two shots.
    const {first, last} = WIN_TIME, rest = this.written - first - last, mid = Math.max(.7, Math.min(2.2, rest)), cut = Math.max(0, rest - mid);
    this.cuts = [first, first + mid];
    this.skips = [first + cut / 2 - first, this.written - last - (first + mid)];
    this.above = first + mid + last;
  }
  // The same line with a point every 10 cm.
  even(points) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x, 0, p.y)), false, 'centripetal'), n = Math.max(2, Math.round(curve.getLength() / .1));
    return curve.getSpacedPoints(n).map(p => new THREE.Vector2(p.x, p.z));
  }
  // From the time on screen to the time in the drive.
  clock(t) { return t < this.cuts[0] ? t : t < this.cuts[1] ? t + this.skips[0] : t + this.skips[1]; }
  pose(t) {
    const d = this.drive, f = Math.max(0, Math.min(d.size - 1.001, t * this.rate)), i = Math.floor(f), s = f - i, mix = list => list[i] + (list[i + 1] - list[i]) * s;
    return {x: mix(d.x), z: mix(d.z), aim: mix(d.aim), burn: mix(d.burn), pace: mix(d.pace), i};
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
        float sun = max( 0.0, dot( d, normalize( vec3( 0.86, 0.05, 0.5 ) ) ) ); c += glow * ( pow( sun, 9.0 ) * 0.55 + pow( sun, 90.0 ) * 0.9 );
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

  // The series' own walls, fence and finish line, with a track surface light enough for rubber to show on.
  makeTrack() {
    const {asphalt, walls} = this.mood, model = this.model, half = model.wallInnerX, length = model.moduleLength, d = new THREE.Object3D();
    const plain = (color, more) => new THREE.MeshLambertMaterial({color: this.tone(color), side: THREE.DoubleSide, ...more});
    const looks = {wall: plain(walls), concrete: plain('#858984'), steel: plain('#5a656b'), absorber: plain('#2a2e2d'), paint: plain('#e8e5d8'), fence: plain('#8d979c', {transparent: true, opacity: .1, depthWrite: false})};
    const shape = data => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
      g.setIndex(data.index);
      return g;
    };
    for (const [name, data] of Object.entries(model.parts)) {
      if (name === 'asphalt') continue;
      const mesh = new THREE.InstancedMesh(shape(data), looks[name] || looks.concrete, 7);
      for (let i = 0; i < 7; i++) { d.position.set(0, 0, (i - 3) * length); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); }
      mesh.receiveShadow = name === 'wall';
      mesh.frustumCulled = false;
      if (name === 'fence') mesh.renderOrder = 4;
      this.scene.add(mesh);
    }
    for (const [name, data] of Object.entries(model.finishParts)) {
      const mesh = new THREE.Mesh(shape(data), looks[name] || looks.steel);
      mesh.castShadow = name === 'steel';
      mesh.receiveShadow = name === 'concrete';
      this.scene.add(mesh);
    }
    // Gray, with the seams between the lanes and a darker line down each one where cars run.
    const c = document.createElement('canvas'), size = c.width = c.height = this.low ? 512 : 1024, g = c.getContext('2d');
    g.fillStyle = asphalt;
    g.fillRect(0, 0, size, size);
    for (const u of [.28, .5, .72]) { const run = g.createLinearGradient((u - .1) * size, 0, (u + .1) * size, 0); run.addColorStop(0, 'rgba(20,20,22,0)'); run.addColorStop(.5, 'rgba(20,20,22,.2)'); run.addColorStop(1, 'rgba(20,20,22,0)'); g.fillStyle = run; g.fillRect(0, 0, size, size); }
    const grain = g.getImageData(0, 0, size, size), px = grain.data;
    for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - .5) * 17 + (Math.random() < .02 ? 12 : 0); px[i] += n; px[i + 1] += n; px[i + 2] += n; }
    g.putImageData(grain, 0, 0);
    g.fillStyle = 'rgba(24,24,26,.6)';
    for (const u of [.17, .39, .61, .83]) g.fillRect(u * size - 1, 0, 2, size);
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.y = 7 * length / (2 * half);
    map.anisotropy = this.low ? 2 : 8;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 7 * length), new THREE.MeshPhongMaterial({map, specular: this.tone('#3c4148'), shininess: 14}));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, .001, length / 2);
    road.receiveShadow = true;
    this.scene.add(road);
    // The lights are aimed at the number. Farther off it gets darker.
    const dim = document.createElement('canvas');
    dim.width = 16; dim.height = 256;
    const k = dim.getContext('2d'), away = k.createLinearGradient(0, 0, 0, 256), {pool} = this.mood;
    for (const [at, dark] of [[0, 1], [.26, .82], [.4, .25], [.5, 0], [.6, .25], [.74, .82], [1, 1]]) away.addColorStop(at, `rgba(4,5,9,${dark * pool})`);
    k.fillStyle = away;
    k.fillRect(0, 0, 16, 256);
    const night = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 130), new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(dim), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}));
    night.rotation.x = -Math.PI / 2;
    night.position.set(0, .006, this.middle);
    this.scene.add(night);
  }

  // The stands of the series on both sides, full of people, and the flashes of their cameras.
  makeStands() {
    const all = SC_GRANDSTANDS, model = all.models[this.series] || all.models.premier, d = new THREE.Object3D(), {low} = this;
    const crowd = new THREE.TextureLoader().load(all.crowdTexture, () => { if (this.still) this.draw(this.above + WIN_TIME.hold - .1); });
    crowd.wrapS = crowd.wrapT = THREE.RepeatWrapping;
    crowd.encoding = THREE.sRGBEncoding;
    const looks = Object.fromEntries(Object.entries(all.materials).map(([name, color]) => [name, new THREE.MeshLambertMaterial({color: new THREE.Color(...color).convertSRGBToLinear(), side: name === 'crowd' ? THREE.DoubleSide : THREE.FrontSide, ...name === 'crowd' ? {map: crowd, alphaTest: .45, color: 0xffffff} : {}})]));
    // The middle of a stand is level with the middle of the number.
    const places = whole => [-2, -1, 0, 1, 2].filter(k => (Math.abs(k) < 2) === whole || low).flatMap(k => [-1, 1].map(side => {
      const z = this.middle + k * model.pitch - 30;
      d.position.set(side * model.frontX, 0, side < 0 ? z + 60 : z);
      d.rotation.y = side < 0 ? Math.PI : 0;
      d.updateMatrix();
      return d.matrix.clone();
    }));
    const lay = (parts, spots) => {
      for (const [name, data] of Object.entries(parts)) {
        const g = new THREE.BufferGeometry();
        for (const [key, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(key, new THREE.Float32BufferAttribute(data[key], n));
        g.setIndex(data.index);
        const mesh = new THREE.InstancedMesh(g, looks[name], spots.length);
        spots.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.frustumCulled = false;
        this.scene.add(mesh);
      }
    };
    if (!low) lay(model.parts, places(true));
    lay(model.distantParts, places(false));

    // A camera flash is a dot that is bright for a twentieth of a second, somewhere on the seats.
    const seats = model.distantParts.crowd, at = [], when = [], spots = [-1, 0, 1].flatMap(k => [-1, 1].map(side => [k, side])), count = low ? this.mood.flashes >> 1 : this.mood.flashes;
    const areas = [];
    let area = 0;
    const corner = i => new THREE.Vector3().fromArray(seats.position, seats.index[i] * 3);
    for (let i = 0; i < seats.index.length; i += 3) { const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]; area += b.clone().sub(a).cross(c.clone().sub(a)).length(); areas.push([area, a, b, c]); }
    for (let i = 0; i < count; i++) {
      const pick = Math.random() * area, [, a, b, c] = areas.find(([to]) => to >= pick) || areas[0], [k, side] = spots[i % spots.length];
      let u = Math.random(), v = Math.random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const p = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v), z = this.middle + k * model.pitch - 30;
      at.push(side * (model.frontX + p.x - .5), p.y + .9, side < 0 ? z + 60 - p.z : z + p.z);
      when.push(Math.random() * 100, 1.4 + Math.random() * 3.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('when', new THREE.Float32BufferAttribute(when, 2));
    this.flashes = {time: {value: 0}, scale: {value: 1}, rush: {value: 0}};
    const dots = new THREE.Points(g, new THREE.ShaderMaterial({uniforms: this.flashes, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 when; uniform float time, scale, rush; varying float vOn;
        void main() { float k = mod( time + when.x, when.y * mix( 2.4, 0.8, rush ) ); vOn = step( k, 0.055 ) + step( k, 0.13 ) * 0.25; vec4 p = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * p; gl_PointSize = vOn > 0.0 ? clamp( scale * 1.5 / - p.z, 3.0, 46.0 ) : 0.0; if ( vOn <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
      fragmentShader: 'varying float vOn; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length( q ); float star = max( 0.0, 1.0 - r ); float ray = max( 0.0, 1.0 - abs( q.x * q.y ) * 26.0 ) * star; gl_FragColor = vec4( vec3( 0.92, 0.96, 1.0 ) * ( pow( star, 3.0 ) * 1.6 + ray * 0.5 ) * vOn, 1.0 ); }'}));
    dots.frustumCulled = false;
    dots.renderOrder = 6;
    this.scene.add(dots);
  }

  // The light on everything, and the poles of track lights it comes from.
  makeLamps() {
    const {key, fill, hemi, lamps} = this.mood, sky = this.hemi = new THREE.HemisphereLight(this.tone(hemi[0]), this.tone(hemi[1]), hemi[2]);
    const sun = this.key = new THREE.DirectionalLight(this.tone(key[0]), key[1]), other = new THREE.DirectionalLight(this.tone(fill[0]), fill[1]);
    sun.position.set(key[2][0], key[2][1], this.middle + key[2][2]);
    sun.target.position.set(0, 0, this.middle);
    other.position.set(-key[2][0], 18, this.middle - key[2][2]);
    other.target.position.copy(sun.target.position);
    if (!this.low) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow, {bias: -.0006, normalBias: .03, radius: 3});
      Object.assign(sun.shadow.camera, {left: -19, right: 19, top: 19, bottom: -19, near: 4, far: 90});
    }
    // The fireworks light the whole place in their color for a moment.
    this.pop = new THREE.HemisphereLight(0xffffff, 0x333333, 0);
    this.scene.add(sky, sun, sun.target, other, other.target, this.pop);
    const pole = new THREE.CylinderGeometry(.16, .24, 17, 8), head = new THREE.PlaneGeometry(3.4, 1.7), steel = new THREE.MeshLambertMaterial({color: this.tone('#3b4248')});
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#14171a';
    g.fillRect(0, 0, 128, 64);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) { g.fillStyle = '#fff'; g.beginPath(); g.arc(12 + x * 20.8, 11 + y * 21, 8, 0, 7); g.fill(); }
    const bulbs = new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), color: new THREE.Color(1.7 * lamps, 1.7 * lamps, 1.66 * lamps), toneMapped: false, side: THREE.DoubleSide, fog: false});
    const halo = document.createElement('canvas');
    halo.width = halo.height = 64;
    const h = halo.getContext('2d'), round = h.createRadialGradient(32, 32, 0, 32, 32, 32);
    round.addColorStop(0, 'rgba(255,255,255,.85)'); round.addColorStop(.2, 'rgba(230,238,255,.3)'); round.addColorStop(1, 'rgba(200,215,255,0)');
    h.fillStyle = round;
    h.fillRect(0, 0, 64, 64);
    const shineOn = new THREE.SpriteMaterial({map: new THREE.CanvasTexture(halo), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .55 * lamps, fog: false});
    const out = this.model.wallInnerX + 4.2;
    for (const z of [-46, -18, 42, 74]) for (const side of [-1, 1]) {
      const post = new THREE.Mesh(pole, steel), face = new THREE.Mesh(head, bulbs), glow = new THREE.Sprite(shineOn);
      post.position.set(side * out, 8.5, z);
      face.position.set(side * (out - .3), 17.4, z);
      face.lookAt(0, 0, z + (this.middle - z) * .4);
      glow.position.copy(face.position);
      glow.scale.setScalar(9);
      glow.renderOrder = 5;
      this.scene.add(post, face, glow);
    }
  }

  // ── The burnout ──────────────────────────────────────────
  // Both tire marks and the scuffed track between them, laid down as the car goes by. A mark just laid is still hot.
  makeRubber() {
    const d = this.drive, position = [], when = [], edge = [], index = [], from = Math.round(WIN_TIME.launch * this.rate), to = Math.round(this.written * this.rate), width = .19;
    const lay = (offset, half, dark) => {
      let open = false, gone = 0;
      for (let i = from; i <= to; i += 2) {
        if (d.burn[i] < .5) { open = false; gone = 0; continue; }
        gone += d.pace[i] * 2 / this.rate;
        const c = Math.cos(d.aim[i]), s = Math.sin(d.aim[i]), base = position.length / 3;
        for (const k of [-1, 1]) { const o = offset + k * half; position.push(d.x[i] + c * o, .012, d.z[i] - s * o); when.push(i / this.rate, dark); edge.push(k, Math.min(1, gone / .9)); }
        if (open) index.push(base - 2, base - 1, base, base, base - 1, base + 1);
        open = true;
      }
    };
    lay(0, this.half, .34);
    lay(-this.half, width, 1);
    lay(this.half, width, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('when', new THREE.Float32BufferAttribute(when, 2));
    g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 2));
    g.setIndex(index);
    this.rubber = {time: {value: 0}, ember: {value: this.tone('#ff7a2c').multiplyScalar(1.5)}};
    const marks = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: this.rubber, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec2 when; attribute vec2 edge; varying vec2 vWhen, vEdge; varying vec3 vAt; void main() { vWhen = when; vEdge = edge; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform float time; uniform vec3 ember; varying vec2 vWhen, vEdge; varying vec3 vAt;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
        void main() { float age = time - vWhen.x; if ( age < 0.0 ) discard;
        float soft = vWhen.y > 0.9 ? smoothstep( 1.0, 0.7, abs( vEdge.x ) ) : 1.0, rough = 0.8 + 0.2 * noise( vAt.xz * 9.0 ) - 0.25 * ( 1.0 - vWhen.y ) * noise( vAt.xz * 2.1 );
        float hot = vWhen.y > 0.9 ? exp( - age * 7.0 ) * vEdge.y * smoothstep( 0.9, 0.1, abs( vEdge.x ) ) : 0.0;
        gl_FragColor = vec4( vec3( 0.006 ) + ember * hot, soft * rough * vWhen.y * 0.96 * smoothstep( 0.0, 1.0, vEdge.y ) );
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        }`}));
    marks.frustumCulled = false;
    marks.renderOrder = 1;
    this.scene.add(marks);
  }

  // Tire smoke in your car's color. Every puff's whole life is worked out by the graphics card from when and where it
  // was born, so there is nothing to move here. It thins out near the camera and where it meets the track.
  makeSmoke(look) {
    const d = this.drive, {low, rate} = this, born = [], from = [], push = [], kind = [], shape = [], index = [], end = Math.round((this.written + .15) * rate), every = low ? 9 : 4;
    const tones = [look.color, look.stripeColor, look.numberColor].filter(Boolean).map(hex => new THREE.Color(hex)), hsl = {}, strong = tones.map(c => { c.getHSL(hsl); return [hsl.s * (1 - Math.abs(2 * hsl.l - 1)), hsl.h]; }).find(([vivid]) => vivid > .3);
    const tint = strong ? new THREE.Color().setHSL(strong[1], .85, .58).convertSRGBToLinear() : new THREE.Color(.8, .82, .86);
    const puff = (x, y, z, vx, vy, vz, t, size, life, thick) => {
      const base = born.length / 2, turn = Math.random() * 6.28, seed = Math.random();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { from.push(x, y, z); push.push(vx, vy, vz); born.push(t, life); kind.push(size, turn, thick, seed); shape.push(a, b); }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    for (let i = 0; i < end; i += every) {
      const standing = i / rate < WIN_TIME.launch;
      if (d.burn[Math.min(d.size - 1, i)] < .5) continue;
      if (standing && i / rate < .12) continue;
      const c = Math.cos(d.aim[i]), s = Math.sin(d.aim[i]);
      for (const side of standing || (i / every) % 2 ? [-1, 1] : [(i / every) % 4 ? 1 : -1]) {
        const o = side * (this.half + (Math.random() - .3) * .2), back = standing ? 3.4 : 1.6, out = side * (standing ? 1.5 : .5) + (Math.random() - .5) * 1.4;
        puff(d.x[i] + c * o - s * .3, .22, d.z[i] - s * o - c * .3, -s * back + c * out + (Math.random() - .5), .7 + Math.random() * 1.1, -c * back - s * out + (Math.random() - .5), i / rate + Math.random() * .03, standing ? 1.5 + Math.random() * .8 : 1.7 + Math.random() * 1.1, standing ? 2.1 + Math.random() * .7 : 1.9 + Math.random() * 1.1, standing ? .4 : .42);
      }
    }
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', from, 3], ['push', push, 3], ['born', born, 2], ['kind', kind, 4], ['shape', shape, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    g.setIndex(index);
    const c = document.createElement('canvas'), size = c.width = c.height = 128, p = c.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 40, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, w = 9 + Math.random() * 15, blob = p.createRadialGradient(x, y, 0, x, y, w);
      blob.addColorStop(0, 'rgba(255,255,255,.17)'); blob.addColorStop(1, 'rgba(255,255,255,0)');
      p.fillStyle = blob;
      p.fillRect(0, 0, size, size);
    }
    const sun = this.key.position.clone().sub(this.key.target.position).normalize();
    this.smoke = {time: {value: 0}, map: {value: new THREE.CanvasTexture(c)}, light: {value: this.tone(this.mood.light)}, shade: {value: this.tone(this.mood.shade)}, tint: {value: tint}, sun: {value: sun}, solid: {value: null}, screen: {value: new THREE.Vector2()}};
    if (!low) this.makeDepth();
    const cloud = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: this.smoke, transparent: true, depthWrite: false, defines: low ? {} : {SOFT: 1},
      vertexShader: `attribute vec3 push; attribute vec2 born, shape; attribute vec4 kind; uniform float time; varying vec2 vUv, vShape; varying float vThick, vHigh, vNear, vFar; varying vec3 vRight, vUp;
        void main() { float age = time - born.x, k = age / born.y; if ( k < 0.0 || k > 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec3 at = position + push * ( 1.0 - exp( - 2.2 * age ) ) / 2.2 + vec3( 0.55, 0.16, 0.35 ) * age;
        float size = kind.x * ( 0.32 + 0.95 * pow( k, 0.6 ) ), turn = kind.y + ( kind.w - 0.5 ) * 1.4 * age; at.y += size * 0.36;
        vRight = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ); vUp = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
        vec3 w = at + ( vRight * shape.x + vUp * shape.y ) * size; float c = cos( turn ), s = sin( turn );
        vShape = shape; vUv = vec2( c * shape.x - s * shape.y, s * shape.x + c * shape.y ) * 0.5 + 0.5; vHigh = w.y;
        vThick = kind.z * smoothstep( 0.0, 0.05, k ) * pow( 1.0 - k, 1.5 );
        vec4 v = viewMatrix * vec4( w, 1.0 ); vNear = - ( viewMatrix * vec4( at, 1.0 ) ).z; vFar = - v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 light, shade, tint, sun; uniform sampler2D solid; uniform vec2 screen; varying vec2 vUv, vShape; varying float vThick, vHigh, vNear, vFar; varying vec3 vRight, vUp;
        void main() { float r = dot( vShape, vShape ); if ( r > 1.0 ) discard; float body = texture2D( map, vUv ).a;
        vec3 n = normalize( vRight * vShape.x + vUp * vShape.y + cross( vRight, vUp ) * sqrt( 1.0 - r ) ); float lit = clamp( 0.5 + 0.5 * dot( n, sun ) + ( body - 0.5 ) * 0.45, 0.0, 1.0 );
        float a = body * ( 1.0 - r ) * vThick * 1.7 * smoothstep( 0.0, 0.5, vHigh ) * smoothstep( 0.7, 2.6, vNear );
        #ifdef SOFT
        float d = texture2D( solid, gl_FragCoord.xy / screen ).x; a *= smoothstep( 0.0, 0.75, 0.08 * 900.0 / ( 900.0 - d * ( 900.0 - 0.08 ) ) - vFar );
        #endif
        lit = smoothstep( 0.2, 1.02, lit ); gl_FragColor = vec4( mix( shade * mix( vec3( 1.0 ), tint, 0.7 ), light * mix( vec3( 1.0 ), tint, 0.62 ) * 0.86, lit ), clamp( a, 0.0, 0.92 ) );
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        }`}));
    cloud.frustumCulled = false;
    cloud.renderOrder = 4;
    this.scene.add(cloud);
  }

  // How far away the car is at every point of the screen, so smoke that touches it fades out instead of being cut off.
  makeDepth() {
    this.solid = new THREE.WebGLRenderTarget(4, 4, {depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)});
    this.smoke.solid.value = this.solid.depthTexture;
    this.car.traverse(m => m.layers.enable(1));
  }
  drawDepth() {
    const {renderer: r, camera, scene, solid} = this, size = r.getDrawingBufferSize(this.smoke.screen.value), back = scene.background;
    if (solid.width !== size.x || solid.height !== size.y) solid.setSize(size.x, size.y);
    camera.layers.set(1);
    scene.background = null;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(solid);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.shadowMap.autoUpdate = true;
    scene.background = back;
    camera.layers.set(0);
  }

  // The checkered flag held out of the driver's window. The cloth trails behind the way the car is going.
  makeFlag() {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, 1.45, 8), new THREE.MeshLambertMaterial({color: this.tone('#c9a46a')})), foot = new THREE.Vector3(this.size.side - .32, .95, .05), way = new THREE.Vector3(.5, .86, -.1).normalize();
    pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
    pole.position.copy(foot).addScaledVector(way, .66);
    this.body.add(pole);
    this.staff = {foot: foot.clone().addScaledVector(way, .62), way, at: new THREE.Vector3(), up: new THREE.Vector3(), flow: new THREE.Vector3(1, 0, 0)};
    this.flag = {time: {value: 0}, at: {value: this.staff.at}, up: {value: this.staff.up}, flow: {value: this.staff.flow}, light: {value: this.tone(this.mood.light)}, shade: {value: this.tone(this.mood.shade)}};
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 22, 10), new THREE.ShaderMaterial({uniforms: this.flag, side: THREE.DoubleSide,
      vertexShader: `uniform float time; uniform vec3 at, up, flow; varying vec2 vUv; varying float vFold;
        void main() { vUv = uv; vec3 side = normalize( cross( flow, up ) ); float s = uv.x, w = s * 7.5 - time * 13.0 + uv.y * 1.3;
        vec3 p = at + up * uv.y * 0.76 + flow * s * 1.12 + side * sin( w ) * 0.13 * s + up * sin( w * 0.6 + 1.0 ) * 0.05 * s - vec3( 0.0, 0.1 * s * s, 0.0 ); vFold = cos( w );
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: `uniform vec3 light, shade; varying vec2 vUv; varying float vFold; void main() { vec2 q = floor( vUv * vec2( 8.0, 6.0 ) ); float white = mod( q.x + q.y, 2.0 );
        gl_FragColor = vec4( mix( shade, light, 0.62 + 0.38 * vFold ) * mix( 0.015, 0.95, white ), 1.0 );
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        }`}));
    cloth.frustumCulled = false;
    this.scene.add(cloth);
  }

  // The scoring tower behind the far wall: the winner on top, then the rest of the field in order.
  makeTower() {
    const rows = this.board.slice(0, 7), c = document.createElement('canvas'), w = c.width = 256, h = c.height = 1024, g = c.getContext('2d'), mine = rows[0];
    if (!mine) return;
    g.fillStyle = '#08090b';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f5f5f2';
    g.font = '800 44px "Archivo Wide"';
    g.fillText('WINNER', w / 2, 54, w - 28);
    g.font = '800 170px "Archivo Wide"';
    g.fillStyle = '#ffd36b';
    g.fillText(String(mine.number), w / 2, 200, w - 34);
    g.font = '800 66px "Archivo Wide"';
    rows.slice(1).forEach((r, i) => {
      const y = 364 + i * 112;
      g.fillStyle = 'rgba(255,255,255,.14)';
      g.fillRect(16, y - 56, w - 32, 3);
      g.fillStyle = '#8f979d';
      g.fillText(String(i + 2), 62, y);
      g.fillStyle = '#ffffff';
      g.fillText(String(r.number), 172, y, 128);
    });
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 8;
    const face = new THREE.MeshBasicMaterial({map, toneMapped: false, fog: false}), dark = new THREE.MeshLambertMaterial({color: 0x0c0e10});
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 3), [face, face, dark, dark, face, face]);
    tower.position.set(this.model.wallInnerX + 5, 8.6, this.middle + 17);
    tower.rotation.y = -.2;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1), dark);
    legs.position.set(tower.position.x, 1.4, tower.position.z);
    this.towerAt = tower.position;
    this.scene.add(tower, legs);
  }

  // The series' race trophy, on the roof once the burnout is over.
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
    cup.position.set(0, this.roof() - .004, -.1);
    this.body.add(cup);
  }
  // How high the roof is where the trophy stands.
  roof() {
    this.scene.updateMatrixWorld(true);
    const down = new THREE.Raycaster(this.body.localToWorld(new THREE.Vector3(0, 5, -.1)), new THREE.Vector3(0, -1, 0)), hit = down.intersectObject(this.car, true).find(h => !h.object.material.transparent);
    return hit ? hit.point.y : this.size.tall;
  }

  // Fountains along the walls and fireworks over the stands, all in one draw. Each spark is a short line along the way it
  // flies, slowed by the air and pulled down.
  makeShow(look) {
    const {fountains, shells} = this.mood, {low} = this, from = [], push = [], life = [], tone = [], tail = [], start = this.fire = this.above - .35;
    const spark = (p, v, birth, long, again, drag, color, trail) => { for (const k of [0, trail]) { from.push(p.x, p.y, p.z); push.push(v.x, v.y, v.z); life.push(birth, long, again, drag); tone.push(color.r, color.g, color.b); tail.push(k); } };
    const white = new THREE.Color(1.5, 1.25, .8);
    for (let k = 0; k < fountains; k++) for (const side of [-1, 1]) {
      const spot = new THREE.Vector3(side * (this.model.wallInnerX + .32), 1.42, this.middle + (k - (fountains - 1) / 2) * 5.6), wait = Math.abs(k - (fountains - 1) / 2) * .09;
      for (let i = 0; i < (low ? 60 : 210); i++) {
        const long = .75 + Math.random() * .55, v = new THREE.Vector3((Math.random() - .5) * 1.7 + side * .5, 8.5 + Math.random() * 4.5, (Math.random() - .5) * 1.7);
        spark(spot, v, start + wait + Math.random() * 1.3, long, 1.3, .9, white, .05);
      }
    }
    // Shells go up behind both stands and down the track, a volley first and then one after another.
    this.shells = [];
    const palette = [new THREE.Color(look.color || '#c91f39'), new THREE.Color('#ffd27a'), new THREE.Color(look.stripeColor || '#ffffff'), new THREE.Color('#ffffff')].map(c => { const v = c.clone().convertSRGBToLinear(), m = Math.max(v.r, v.g, v.b); return m < .12 ? new THREE.Color(1, 1, 1) : v.multiplyScalar(1 / m).lerp(new THREE.Color(1, 1, 1), .12); });
    for (let k = 0; k < shells; k++) {
      const burst = start + .35 + (k < 5 ? k * .17 : 1.5 + (k - 5) * .235), side = k % 2 ? 1 : -1, end = k % 8 < 6 ? 1 : -1, color = palette[k % palette.length];
      const p = new THREE.Vector3(side * (3 + Math.random() * 22), 40 + Math.random() * 20, this.middle + end * (82 + Math.random() * 45));
      this.shells.push({burst, color});
      for (let i = 0; i < (low ? 60 : 170); i++) {
        const a = Math.random() * 6.283, y = 2 * Math.random() - 1, r = Math.sqrt(1 - y * y), speed = (33 + (k % 3) * 6) * (.82 + Math.random() * .25);
        spark(p, new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(speed), burst, 1.5 + Math.random() * .8, 8.4, 1.5, color, .1);
      }
      spark(new THREE.Vector3(p.x * .9, 2, p.z), new THREE.Vector3(p.x * .1 / .9, (p.y - 2) / .9 + 4.4, 0), burst - .9, .9, 8.4, .01, white, .05);
    }
    if (!from.length) return;
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', from, 3], ['push', push, 3], ['life', life, 4], ['tone', tone, 3], ['tail', tail, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    this.sparks = {time: {value: 0}};
    const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({uniforms: this.sparks, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 push, tone; attribute vec4 life; attribute float tail; uniform float time; varying vec3 vTone;
        void main() { float age = time - life.x; if ( age < 0.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vTone = vec3( 0.0 ); return; } age = mod( age, life.z ); if ( age > life.y ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vTone = vec3( 0.0 ); return; }
        float k = age / life.y, a = max( 0.0, age - tail ), d = life.w, e = 1.0 - exp( - d * a ); vec3 p = position + push * e / d; p.y -= 9.8 * ( a - e / d ) / d;
        vTone = tone * pow( 1.0 - k, 1.1 ) * ( tail > 0.0 ? 0.3 : 2.4 ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: 'varying vec3 vTone; void main() { gl_FragColor = vec4( vTone, 1.0 ); }'}));
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    this.scene.add(lines);
  }

  // ── Each moment ──────────────────────────────────────────
  setCar(t, r) {
    const p = this.pose(r), before = this.pose(r - .05), after = this.pose(r + .05), standing = r < WIN_TIME.launch, {rig, body} = this;
    const swing = (after.aim - before.aim) / .1, push = (after.pace - before.pace) / .1;
    rig.position.set(p.x, 0, p.z);
    rig.rotation.y = p.aim;
    // It leans out of each bend and squats as it goes, and shakes while the tires spin.
    const shake = p.burn * (standing ? 1 : .5);
    body.rotation.z = Math.max(-.05, Math.min(.05, swing * p.pace * -.0011)) + Math.sin(r * 71) * .0022 * shake;
    body.rotation.x = Math.max(-.02, Math.min(.02, -push * .0011));
    body.position.y = Math.sin(r * 97) * .0025 * shake;
    const rolled = (this.rolled ||= this.miles())[p.i];
    // The wheels on one side are turned round to face out, so they roll the other way.
    for (const {m, rear, flat} of this.wheels) {
      m.rotation.x = (rear ? rolled / .4 + p.burn * r * 46 : rolled / .4) * this.nose * (flat ? -1 : 1);
      if (!rear) m.rotation.y = (flat ? Math.PI : 0) + Math.max(-.5, Math.min(.5, -swing * .07 * p.burn));
    }
    // Which way the flag trails: against the car, or on the breeze once it stops.
    const {foot, way, at, up, flow} = this.staff;
    rig.updateMatrixWorld(true);
    at.copy(foot);
    body.localToWorld(at);
    up.copy(way).transformDirection(body.matrixWorld);
    const c = Math.cos(p.aim), s = Math.sin(p.aim);
    flow.set(-(after.x - before.x) / .1 + c * 4 - s * 1.6, .3, -(after.z - before.z) / .1 - s * 4 - c * 1.6);
    flow.addScaledVector(up, -flow.dot(up) * .8).normalize();
    this.flag.time.value = t;
    return p;
  }
  // How far the car has gone at every moment, for its front wheels.
  miles() { const d = this.drive, out = new Float32Array(d.size); for (let i = 1; i < d.size; i++) out[i] = out[i - 1] + d.pace[i] / this.rate; return out; }

  // How far up the camera goes for the whole number to fit, whatever the shape of the window.
  height() {
    const tall = Math.tan(this.camera.fov * Math.PI / 360);
    return Math.max(9.9 / tall, (this.wide / 2 + 3.4) / (tall * this.camera.aspect));
  }

  // Which side to watch the car from in the second shot: the one it faces the most.
  facing() {
    const [from, to] = this.cuts.map((t, i) => this.pose(i ? this.clock(t - .01) : this.clock(t)).i);
    let best = -Infinity, found = 0;
    for (let a = 0; a < 6.283; a += .2618) {
      let score = 0;
      for (let i = from; i <= to; i += 6) score += Math.cos(this.drive.aim[i] - a) - .12 * Math.max(0, Math.abs(this.drive.x[i] + Math.sin(a) * 7) - 9.3);
      if (score > best) { best = score; found = a; }
    }
    return found;
  }

  // After the number: round the parked car, along the rubber, past the tower, and over it all again.
  shots() {
    const car = this.pose(this.parked), c = Math.cos(car.aim), s = Math.sin(car.aim), mid = new THREE.Vector3(car.x + s * this.axle, 0, car.z + c * this.axle), z = this.middle, mix = (a, b, p) => a + (b - a) * p, way = Math.sign(c) || 1;
    const V = (x, y, k) => new THREE.Vector3(x, y, k), list = [
      // Low at the nose, the trophy against the sky down the track.
      p => [V(mid.x + mix(2.5, 3.5, p), mix(.5, .62, p), mid.z + way * mix(5.1, 4.5, p)), V(mid.x + .35 + way * .75, 1.22, mid.z - way * .3), 40],
      // Up off the number to the car behind it.
      p => [V(mix(8.6, 5.4, p), mix(2.1, 3, p), z - mix(7, 1.5, p)), V(mid.x + 1.6, .5, z), 42],
      p => [V(mid.x + mix(1.9, 2.4, p), 1.55, mid.z + way * mix(-1.7, 1.2, p)), V(mid.x, 1.42, mid.z - way * .15), 36],
      p => { const high = this.height(); return [V(-high * mix(.42, .3, p), high * mix(.8, 1.02, p), z - mix(3.5, 0, p)), V(-.95, 0, z), 40]; },
    ];
    if (this.towerAt) list.splice(2, 0, p => [V(mix(-9.5, -8.6, p), mix(1, 1.5, p), Math.min(z - 7, mid.z - 4.6) - mix(2.5, 0, p)), V(mix(-1.2, .4, p), mix(2.4, 4.2, p), z + 12), 44]);
    return list;
  }

  aim(t, r) {
    const p = this.pose(r), from = this.pose(0), V = (x, y, z) => new THREE.Vector3(x, y, z), ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    const ahead = q => V(q.x + Math.sin(q.aim) * this.axle, .55, q.z + Math.cos(q.aim) * this.axle);
    let pos, look, fov = 40;
    if (this.still) t = Math.min(t, this.above + WIN_TIME.hold - .01);
    if (t < this.cuts[0]) {
      // Down beside a back tire as it lights up, then watching the car go.
      const c = Math.cos(from.aim), s = Math.sin(from.aim), side = from.x > 0 ? -1 : 1, place = (x, y, a) => V(from.x + c * x + s * a, y, from.z - s * x + c * a), k = ease((t - WIN_TIME.launch) / .55), across = c > .2 || c < -.2 ? 1 : side;
      pos = place(across * mix2(2.5, 2.9, t / 1.5), mix2(.42, .62, t / 1.5), mix2(-2.3, -2.7, t / 1.5));
      look = place(across * .55, .5, .35).lerp(ahead(p), k);
      fov = 44;
    } else if (t < this.cuts[1]) {
      // Beside the car, swinging round it.
      const k = (t - this.cuts[0]) / (this.cuts[1] - this.cuts[0]), a = (this.view ??= this.facing()) + (k - .5) * .7, reach = 7.4 - k * 1.1, car = ahead(p);
      pos = V(Math.max(-9.3, Math.min(9.3, car.x + Math.sin(a) * reach)), .95 + k * 1.1, car.z + Math.cos(a) * reach);
      look = car;
      fov = 42;
    } else if (t < this.above + WIN_TIME.hold || this.still) {
      // Up and over, until the whole number is there to read.
      const k = ease((t - this.cuts[1]) / (this.above - this.cuts[1] + .5)), slow = Math.max(0, t - this.above - .5) * .28;
      this.camera.fov = 40;
      const high = this.height();
      pos = V(-8.6, 4.6, this.middle - 8).lerp(V(-high * .3, high * 1.02 - slow, this.middle), k);
      look = ahead(p).lerp(V(-.95, 0, this.middle), ease(k * 1.25));
    } else {
      const n = (t - this.above - WIN_TIME.hold) / WIN_TIME.shot, list = this.list ||= this.shots(), k = n - Math.floor(n);
      [pos, look, fov] = list[Math.floor(n) % list.length](k);
    }
    if (this.camera.fov !== fov || this.fov !== fov) { this.camera.fov = this.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  draw(t) {
    const r = this.clock(t), after = t - this.above - WIN_TIME.hold;
    this.setCar(t, r);
    this.cup.visible = this.still || after >= 0;
    this.rubber.time.value = this.smoke.time.value = r;
    this.flashes.time.value = t;
    this.flashes.rush.value = t > this.above - .6 ? 1 : 0;
    this.flashes.scale.value = this.renderer.domElement.height;
    if (this.sparks) this.sparks.time.value = t;
    // The nearest burst colors the light on the track.
    let power = 0;
    for (const {burst, color} of this.shells) {
      const age = t - burst;
      if (age < 0) continue;
      const now = Math.exp(-(age % 8.4) * 3.2);
      if (now > power) { power = now; this.pop.color.copy(color); }
    }
    this.pop.intensity = power * .95;
    this.aim(t, r);
    if (!this.box.classList.contains('ready') && t >= WIN_TIME.ready) {
      this.box.classList.add('ready');
      this.box.querySelector('[data-answer]').focus({preventScroll: true});
    }
    if (this.solid) this.drawDepth();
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
    this.env?.dispose();
    this.solid?.depthTexture.dispose();
    this.solid?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.box.remove();
  }
}
const mix2 = (a, b, p) => a + (b - a) * Math.max(0, Math.min(1, p));
