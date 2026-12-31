// The Premier Cup reveal. A season that takes you up from the Challenger Series ends on a dark stage: your new car
// waits under a cover in a pool of dim light. The lights bang on as the cover is pulled off, then the camera looks
// round the car until you press Next. Loaded by js/preview/career.js only when it is needed.

// Seconds from the start: the dim wait, the lights coming on bank by bank, the pull, Next, then the camera's shots.
const REVEAL_TIME = {dim: 2.8, banks: [2.8, 3.08, 3.36], pull: [2.9, 1.8], ready: 5.1, shots: 6.2, shot: 3.6};

// ── What the scenes share ────────────────────────────────
// This one, crown.js, clinch.js and win.js are each a picture over the whole page with a Next button on it.

// The box, the button and the picture. scene.done is over on Next, or if the computer takes the picture away.
function openScene(scene, {id, look = 'reveal', words, focus = false, smooth = !scene.low, shadows = !scene.low, exposure, clear = 0x000000}) {
  const box = scene.box = Object.assign(document.createElement('div'), {id, className: look}), r = scene.renderer = new THREE.WebGLRenderer({antialias: smooth, powerPreference: 'high-performance'});
  box.innerHTML = `<h1 class="sr">${esc(words)}</h1><div class="answers"><button type="button" class="pill" data-answer="next">Next</button></div>`;
  scene.done = new Promise(done => { scene.finish = done; });
  box.querySelector('[data-answer]').addEventListener('click', () => scene.finish());
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && box.classList.contains('ready')) scene.finish(); });
  r.debug.checkShaderErrors = false;
  r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = exposure;
  r.setClearColor(clear, 1);
  r.shadowMap.enabled = shadows;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.domElement.setAttribute('aria-hidden', 'true');
  r.domElement.addEventListener('webglcontextlost', () => scene.finish(), {once: true});
  box.prepend(r.domElement);
  document.body.append(box);
  if (focus) box.tabIndex = -1;
}
// The picture fills the window, now and whenever that changes. sharp: the most dots to a point of the page.
function fitScene(scene, sharp = scene.low ? 1 : 1.5, after = () => {}) {
  const {renderer: r, camera} = scene;
  scene.fit = () => {
    r.setPixelRatio(Math.min(devicePixelRatio || 1, sharp));
    r.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    after();
  };
  addEventListener('resize', scene.fit);
  scene.fit();
}
function runScene(scene, start = performance.now()) {
  const tick = () => { scene.frame = requestAnimationFrame(tick); scene.draw((performance.now() - start) / 1000); };
  scene.frame = requestAnimationFrame(tick);
}
function showNext({box}) {
  if (box.classList.contains('ready')) return;
  box.classList.add('ready');
  box.querySelector('[data-answer]').focus({preventScroll: true});
}
function closeScene({frame, fit, scene, renderer, box}, ...rest) {
  cancelAnimationFrame(frame);
  removeEventListener('resize', fit);
  scene.traverse(m => {
    m.geometry?.dispose();
    if (m.isInstancedMesh) m.dispose();
    for (const material of [].concat(m.material || [])) { for (const value of [...Object.values(material), ...Object.values(material.uniforms || {}).map(u => u.value)]) if (value?.isTexture) value.dispose(); material.dispose(); }
  });
  for (const thing of rest) thing?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  box.remove();
}

// Six pictures for paint and glass to reflect. paint draws side i: the two sides, up, down, then the front and back.
function cubeOf(paint) {
  const cube = new THREE.CubeTexture([0, 1, 2, 3, 4, 5].map(i => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    paint(c.getContext('2d'), i);
    return c;
  }));
  cube.encoding = THREE.sRGBEncoding;
  cube.needsUpdate = true;
  return cube;
}
// What polished metal reflects, from a small hall of bright panels, which is not needed after.
function reflectionsOf(renderer, hall) {
  const maker = new THREE.PMREMGenerator(renderer), made = maker.fromScene(hall, .03).texture;
  maker.dispose();
  hall.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
  return made;
}
// The car upside down: its reflection in the gloss under it.
function upsideDown(car) {
  const group = new THREE.Group(), below = car.clone();
  below.traverse(m => { if (m.isMesh) { m.castShadow = false; if (m.material.transparent) m.renderOrder = -1; } });
  group.scale.y = -1;
  group.add(below);
  return group;
}
function trophyOf(model, looks) {
  const cup = new THREE.Group();
  for (const part of model.parts) {
    const g = new THREE.BufferGeometry(), mesh = new THREE.Mesh(g, looks[part.material] || looks.silver);
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3));
    g.setIndex(part.indices);
    mesh.castShadow = true;
    cup.add(mesh);
  }
  return cup;
}

class Reveal {
  constructor(look, {still = false, low = false} = {}) {
    this.still = still;
    openScene(this, {id: 'reveal', words: `Your ${SERIES[2].name} car`, smooth: true, shadows: !low, exposure: 1.05, clear: 0x040506});
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x040506, .028);
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, .1, 120);
    this.shine = this.studio();
    this.lit = [];
    this.makeCar(look);
    this.makeStage();
    this.makeLights();
    this.cover = this.makeCover(look);

    fitScene(this, 2, () => { if (still) this.draw(REVEAL_TIME.shots + REVEAL_TIME.shot / 2); });
    if (still) return;
    const start = performance.now();
    this.draw(0);
    runScene(this, start);
  }

  // Where things stand, measured from the car: x across, y up, a along the car with the nose ahead.
  at(x, y, a) { return new THREE.Vector3(x * this.nose, y, a * this.nose); }

  // ── The car ──────────────────────────────────────────────
  makeCar(look) {
    const engine = Object.create(Race3DEngine.prototype);
    const {classId} = look;
    Object.assign(engine, {classId, preview: true, isGrassroots: classId === 'stock', isPremier: classId === 'premier', scene: new THREE.Group(), previewOnAssetReady: () => {}});
    engine._initGeometries();
    for (const material of Object.values(engine.M)) material.color?.convertSRGBToLinear();
    const {mesh: car} = engine._makeCar(0, 0, {color: look.color, number: look.number, power: .75, isPlayer: true, isTeammate: false, appearance: {...look}});
    engine.scene.remove(car);
    const shared = Object.values(engine.M), done = new Set();
    car.traverse(m => {
      if (!m.isMesh) return;
      const material = m.material;
      if (material.map) material.map.encoding = THREE.sRGBEncoding;
      else if (!shared.includes(material) && !done.has(material)) material.color.convertSRGBToLinear();
      if (!done.has(material) && material.isMeshPhongMaterial) {
        const gloss = m.name === 'glass' ? .34 : m.name === 'paint' ? .16 : material.reflectivity && material.userData.dress ? material.reflectivity * 1.3 : .22;
        Object.assign(material, {envMap: this.shine, combine: THREE.AddOperation, reflectivity: 0});
        material.needsUpdate = true;
        this.lit.push([material, gloss]);
      }
      done.add(material);
      m.castShadow = !material.transparent;
      m.receiveShadow = false;
    });
    car.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(car);
    car.position.set(-(box.min.x + box.max.x) / 2, 0, -(box.min.z + box.max.z) / 2);
    car.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(car);
    let lamp = null;
    car.traverse(m => { if (!lamp && m.isMesh && m.name === 'headlight') lamp = m; });
    this.nose = lamp ? Math.sign(new THREE.Box3().setFromObject(lamp).getCenter(new THREE.Vector3()).z) || 1 : 1;
    this.size = {half: (box.max.z - box.min.z) / 2, side: (box.max.x - box.min.x) / 2, tall: box.max.y};
    this.car = car;
    this.scene.add(car);
  }

  // A cube of dark studio with soft boxes overhead and light bars round the walls, for paint and glass to reflect.
  studio() {
    return cubeOf((g, i) => {
      g.fillStyle = '#040506';
      g.fillRect(0, 0, 256, 256);
      if (i === 2) {
        g.fillStyle = '#f4f6f8';
        g.fillRect(70, 30, 116, 196);
        g.fillStyle = '#8a9098';
        g.fillRect(20, 60, 22, 136); g.fillRect(214, 60, 22, 136);
      } else if (i !== 3) {
        const fall = g.createLinearGradient(0, 0, 0, 256);
        fall.addColorStop(0, '#2a2e33'); fall.addColorStop(.5, '#0b0c0e'); fall.addColorStop(1, '#050607');
        g.fillStyle = fall;
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = '#dfe4ea';
        for (const x of [40, 124, 208]) g.fillRect(x, 26, 9, 120);
      }
    });
  }

  // ── The stage ────────────────────────────────────────────
  makeStage() {
    const {half} = this.size, ring = Math.max(half + 1.1, 3.6);
    // A dark gloss floor, with the car's reflection in it.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 72), new THREE.MeshPhongMaterial({color: 0x08090b, specular: 0x1c1f23, shininess: 70, transparent: true, opacity: .8}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.renderOrder = 1;
    this.mirror = upsideDown(this.car);
    // A line of light round the turntable, and its glow on the floor.
    const band = new THREE.Mesh(new THREE.RingGeometry(ring, ring + .07, 160), new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}));
    const glow = new THREE.Mesh(new THREE.RingGeometry(ring - .5, ring + .6, 160), new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {power: {value: 0}, inner: {value: ring - .5}, mid: {value: ring + .035}, outer: {value: ring + .6}},
      vertexShader: 'varying float vR; void main() { vR = length( position.xy ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform float power, inner, mid, outer; varying float vR; void main() { float k = vR < mid ? ( vR - inner ) / ( mid - inner ) : ( outer - vR ) / ( outer - mid ); gl_FragColor = vec4( vec3( 0.75, 0.82, 0.95 ) * pow( clamp( k, 0.0, 1.0 ), 3.0 ) * power * 0.35, 1.0 ); }'}));
    for (const m of [band, glow]) { m.rotation.x = -Math.PI / 2; m.position.y = .004; m.renderOrder = 2; }
    this.band = band.material;
    this.glow = glow.material.uniforms.power;
    // The wall all round: light bars, and the series name twice, behind the car from the front and from the back.
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 11, 120, 1, true), new THREE.MeshBasicMaterial({side: THREE.BackSide, map: this.wallPicture()}));
    wall.position.y = 4.5;
    // Turned so the name stands right behind the car in the opening shot.
    wall.rotation.y = 30 * Math.PI / 180;
    this.wall = wall.material;
    this.scene.add(floor, this.mirror, band, glow, wall);
  }

  wallPicture() {
    const c = document.createElement('canvas'), w = c.width = 8192, h = c.height = 1024, g = c.getContext('2d');
    const fall = g.createLinearGradient(0, 0, 0, h);
    fall.addColorStop(0, '#020203'); fall.addColorStop(.62, '#121519'); fall.addColorStop(.9, '#1c2026'); fall.addColorStop(1, '#0d0f12');
    g.fillStyle = fall;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 48; i++) {
      const x = (i + .5) * w / 48, bar = g.createLinearGradient(0, h * .2, 0, h * .86);
      bar.addColorStop(0, 'rgba(210,222,240,0)'); bar.addColorStop(.5, 'rgba(210,222,240,.85)'); bar.addColorStop(1, 'rgba(210,222,240,0)');
      g.fillStyle = bar;
      g.fillRect(x - 5, h * .2, 10, h * .66);
    }
    // CylinderGeometry starts its picture at +z: the name goes in front of the car and behind it.
    g.font = '800 150px "Archivo Wide"';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const u of [0, .5, 1]) {
      g.fillStyle = 'rgba(8,9,11,.92)';
      g.fillRect(u * w - 980, h * .6 - 150, 1960, 300);
      g.fillStyle = '#f5f5f2';
      g.fillText(SERIES[2].name.toUpperCase(), u * w, h * .6 + 8);
      g.fillStyle = '#c91f39';
      g.fillRect(u * w - 980, h * .6 - 150, 1960, 10);
      g.fillRect(u * w - 980, h * .6 + 140, 1960, 10);
    }
    // Seen from inside, so the picture is turned round to read the right way.
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = -1;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }

  // Four lamps on the rig overhead, each with its beam through the haze.
  makeLights() {
    const {half} = this.size, sky = this.hemi = new THREE.HemisphereLight(0x8d9aac, 0x0a0b0d, 0);
    this.scene.add(sky);
    const lamp = (from, to, angle, beam) => {
      const light = new THREE.SpotLight(0xf2f5ff, 0, 0, angle, .55);
      light.position.copy(from);
      light.target.position.copy(to);
      this.scene.add(light, light.target);
      const length = from.distanceTo(to) + 1.2, cone = new THREE.ConeGeometry(Math.tan(angle * .82) * length, length, 48, 1, true);
      cone.translate(0, -length / 2, 0);
      const shaft = new THREE.Mesh(cone, new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: {power: {value: 0}},
        vertexShader: 'varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vSide = normalize( normalMatrix * normal ); vLook = normalize( - p.xyz ); gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform float power; varying vec2 vUv; varying vec3 vSide; varying vec3 vLook; void main() { float face = pow( abs( dot( vSide, vLook ) ), 2.2 ); gl_FragColor = vec4( vec3( 0.80, 0.86, 1.0 ) * face * mix( 0.12, 1.0, vUv.y ) * power * beam, 1.0 ); }'.replace('beam', beam.toFixed(3))}));
      shaft.position.copy(from);
      shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
      shaft.renderOrder = 3;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(.22, 32), new THREE.MeshBasicMaterial({color: 0x000000, toneMapped: false, side: THREE.DoubleSide}));
      lens.position.copy(from);
      lens.lookAt(to);
      this.scene.add(shaft, lens);
      return {light, shaft: shaft.material.uniforms.power, lens: lens.material};
    };
    this.key = lamp(this.at(0, 8.5, 0), this.at(0, 0, 0), .5, .16);
    this.key.light.castShadow = true;
    Object.assign(this.key.light.shadow, {bias: -.0004, radius: 4});
    this.key.light.shadow.mapSize.set(2048, 2048);
    Object.assign(this.key.light.shadow.camera, {near: 4, far: 13});
    const round = (deg, r, y, to) => lamp(this.at(r * Math.sin(deg * Math.PI / 180), y, r * Math.cos(deg * Math.PI / 180)), to, .36, .1);
    this.lamps = [round(30, 6.2, 7, this.at(0, .5, half * .35)), round(-150, 6.2, 7, this.at(0, .5, -half * .35)), round(-80, 6, 6.6, this.at(0, .5, 0)), round(95, 6.4, 6.4, this.at(0, .5, 0))];
  }

  // Each bank of lights bangs on: a flash, a dip, then full.
  bank(t, on) {
    if (t < on) return 0;
    const s = t - on;
    return s < .06 ? 1.3 : s < .11 ? .45 : Math.min(1, .8 + (s - .11) * 1.4);
  }

  setLights(t) {
    const [a, b, c] = REVEAL_TIME.banks.map(on => this.still ? 1 : this.bank(t, on)), wake = this.still ? 1 : Math.min(1, t / .9);
    this.key.light.intensity = .55 * wake + 2.1 * a;
    this.key.shaft.value = .45 * wake + .55 * a;
    this.key.lens.color.setScalar(.25 * wake + 1.6 * a);
    const sides = [b, b, c, c];
    this.lamps.forEach((l, i) => { l.light.intensity = [1.5, 1.2, 1.0, .9][i] * sides[i]; l.shaft.value = sides[i]; l.lens.color.setScalar(1.6 * sides[i]); });
    this.hemi.intensity = .04 * wake + .3 * c;
    this.wall.color.setScalar(.08 * wake + .92 * c);
    this.band.color.setScalar(.06 * wake + 1.4 * c);
    this.glow.value = c;
    const up = Math.max(.15 * wake, (a + b + c) / 3);
    for (const [material, gloss] of this.lit) material.reflectivity = gloss * up;
  }

  // ── The cover ────────────────────────────────────────────
  // Shaped over the car from above: the car's height on a fine grid, widened so the cloth falls steeply from every
  // edge to the floor, then softened. The cloth slides off backwards along the car and is pulled up into the dark.
  makeCover(look) {
    const car = this.car, box = new THREE.Box3().setFromObject(car), cell = .04, margin = .6;
    const x0 = box.min.x - margin, z0 = box.min.z - margin, nx = Math.ceil((box.max.x - box.min.x + 2 * margin) / cell) + 1, nz = Math.ceil((box.max.z - box.min.z + 2 * margin) / cell) + 1;
    const top = new Float32Array(nx * nz), v = new THREE.Vector3();
    const put = (i, j, y) => { if (i >= 0 && j >= 0 && i < nx && j < nz && y > top[j * nx + i]) top[j * nx + i] = y; };
    car.traverse(m => {
      if (!m.isMesh || !m.visible || m.material.transparent) return;
      const p = m.geometry.attributes.position, list = m.geometry.index, w = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        w[i * 3] = (v.x - x0) / cell; w[i * 3 + 1] = v.y; w[i * 3 + 2] = (v.z - z0) / cell;
        put(Math.round(w[i * 3]), Math.round(w[i * 3 + 2]), v.y);
      }
      const count = list ? list.count : p.count;
      for (let t = 0; t + 2 < count; t += 3) {
        const [a, b, c] = [0, 1, 2].map(k => (list ? list.getX(t + k) : t + k) * 3);
        const ax = w[a], az = w[a + 2], bx = w[b], bz = w[b + 2], cx = w[c], cz = w[c + 2], area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        if (Math.abs(area) < 1e-6) continue;
        for (let j = Math.ceil(Math.min(az, bz, cz)); j <= Math.floor(Math.max(az, bz, cz)); j++) for (let i = Math.ceil(Math.min(ax, bx, cx)); i <= Math.floor(Math.max(ax, bx, cx)); i++) {
          const u = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area, s = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area, r = 1 - u - s;
          if (u >= -1e-4 && s >= -1e-4 && r >= -1e-4) put(i, j, u * w[a + 1] + s * w[b + 1] + r * w[c + 1]);
        }
      }
    });
    // The cloth falls about 3.2 m for every metre outward, so it hangs straight down and spreads on the floor.
    const fall = 3.2 * cell, reach = Math.ceil(this.size.tall / fall) + 1, near = [];
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) if (Math.hypot(i, j) <= reach) near.push(i, j, fall * Math.hypot(i, j));
    let drape = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let best = 0;
      for (let k = 0; k < near.length; k += 3) {
        const ii = i + near[k], jj = j + near[k + 1];
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const y = top[jj * nx + ii] - near[k + 2];
        if (y > best) best = y;
      }
      drape[j * nx + i] = best;
    }
    // Thin parts like the spoiler are widened first, so the cloth rests on them without a ragged edge.
    const bound = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let best = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < nx && jj < nz && top[jj * nx + ii] > best) best = top[jj * nx + ii];
      }
      bound[j * nx + i] = best;
    }
    for (let pass = 0; pass < 3; pass++) {
      const soft = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        let sum = 0, n = 0;
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
          sum += drape[jj * nx + ii]; n++;
        }
        soft[j * nx + i] = Math.max(sum / n, bound[j * nx + i] > 0 ? bound[j * nx + i] + .03 : 0);
      }
      drape = soft;
    }
    // How freely the cloth hangs at each point: 0 lying on the car, 1 down the sides, where it folds.
    const loose = drape.map((y, k) => Math.min(1, Math.max(0, (y - top[k]) / .25)) * (y > .02 ? 1 : 0));
    const read = (grid, x, z) => {
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return 0;
      const u = fx - i, s = fz - j, k = j * nx + i;
      return (grid[k] * (1 - u) + grid[k + 1] * u) * (1 - s) + (grid[k + nx] * (1 - u) + grid[k + nx + 1] * u) * s;
    };

    // Only the part of the grid the cloth covers, with one row lying on the floor round it.
    const used = new Int32Array(nx * nz).fill(-1), rest = [], uvs = [], index = [];
    const inside = k => drape[k] > .02;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const q = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i];
      if (!q.some(inside)) continue;
      const [a, b, c, d] = q.map(k => {
        if (used[k] < 0) {
          used[k] = rest.length / 3;
          const x = x0 + (k % nx) * cell, a = (z0 + Math.floor(k / nx) * cell) * this.nose;
          rest.push(x, a, .035 * Math.sin(a * 8.5 + 1.3 * Math.sin(a * 2.1) + x * .6));
          uvs.push((k % nx) / (nx - 1), Math.floor(k / nx) / (nz - 1));
        }
        return used[k];
      });
      index.push(a, d, b, b, d, c);
    }
    const count = rest.length / 3, geometry = new THREE.BufferGeometry();
    // The hem follows the grid in little steps, so it is evened out along its length.
    const sides = new Map(), hem = new Map(), step = 1 / this.nose;
    for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const p = index[t + a], q = index[t + b], key = p < q ? `${p} ${q}` : `${q} ${p}`;
      if (!sides.delete(key)) sides.set(key, [p, q]);
    }
    for (const [p, q] of sides.values()) for (const [m, o] of [[p, q], [q, p]]) hem.set(m, [...hem.get(m) || [], o]);
    for (let pass = 0; pass < 10; pass++) {
      const moved = [...hem].map(([n, near]) => [n, ...[0, 1].map(k => (rest[n * 3 + k] + near.reduce((sum, m) => sum + rest[m * 3 + k], 0) / near.length) / 2)]);
      for (const [n, x, a] of moved) { rest[n * 3] = x; rest[n * 3 + 1] = a; }
    }
    for (const n of hem.keys()) { uvs[n * 2] = (rest[n * 3] - x0) / cell / (nx - 1); uvs[n * 2 + 1] = (rest[n * 3 + 1] * step - z0) / cell / (nz - 1); }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    const cloth = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({map: this.clothPicture(look), color: 0xffffff, specular: 0x23272c, shininess: 16, side: THREE.DoubleSide}));
    cloth.castShadow = true;
    cloth.frustumCulled = false;
    const below = new THREE.Mesh(geometry, cloth.material);
    below.frustumCulled = false;
    this.mirror.add(below);
    this.scene.add(cloth);
    const back = -this.size.half + .35, front = Math.max(...rest.filter((n, k) => k % 3 === 1));
    const cover = {cloth, below, geometry, rest, count, read, drape, loose, back, rise: read(drape, 0, back * this.nose), slide: front - back + .4};
    this.pull(cover, 0, 0);
    return cover;
  }

  // Dark cloth with two stripes in the car's color and the team's name along the roof.
  clothPicture(look) {
    const c = document.createElement('canvas'), w = c.width = 512, h = c.height = 1024, g = c.getContext('2d');
    g.fillStyle = '#1b1e22';
    g.fillRect(0, 0, w, h);
    const noise = g.getImageData(0, 0, w, h), d = noise.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 14 + ((i >> 2) % 2 ? 3 : -3); d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(noise, 0, 0);
    g.fillStyle = look.color || '#c91f39';
    g.fillRect(w / 2 - 74, 0, 16, h);
    g.fillRect(w / 2 + 58, 0, 16, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(this.nose > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.fillStyle = '#8b9199';
    g.font = '800 44px "Archivo Wide"';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText((game.teamName || '').toUpperCase(), 0, 0, h * .5);
    g.restore();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    t.flipY = false;
    return t;
  }

  // done: 0 on the car, 1 gone. The cloth slides back along the car; once past the back of the roof it curves up
  // toward the hand pulling it, gathered narrow and flapping.
  pull(cover, done, time) {
    const {rest, count, read, drape, loose, back, rise, slide} = cover, pos = cover.geometry.attributes.position, nose = this.nose;
    const e = done < .5 ? 2 * done * done : 1 - (-2 * done + 2) ** 2 / 2, d = slide * e, lift = Math.min(1, d / .5) ** 2 * (3 - 2 * Math.min(1, d / .5));
    const away = .6 + 3.8 * e, up = .5 + 5.6 * e, length = Math.hypot(away, up) * 1.1, bend = [back - away * .7, rise + .15], hand = [back - away, rise + up];
    const ha = hand[0] - bend[0], hy = hand[1] - bend[1], hl = Math.hypot(ha, hy);
    for (let n = 0; n < count; n++) {
      const x = rest[n * 3], a0 = rest[n * 3 + 1], fold = rest[n * 3 + 2], a = a0 - d;
      let X = x + Math.sign(x) * fold * read(loose, x, a * nose), A = a, Y = Math.max(.004, read(drape, x, a * nose) + .004 * Math.sin(x * 13 + a0 * 7));
      if (a < back && lift > 0) {
        const f = back - a, s = Math.min(1, f / length), over = Math.max(0, f - length), wave = Math.min(1, f / .8);
        let fa = (1 - s) ** 2 * back + 2 * s * (1 - s) * bend[0] + s * s * hand[0] + ha / hl * over;
        let fy = (1 - s) ** 2 * rise + 2 * s * (1 - s) * bend[1] + s * s * hand[1] + hy / hl * over;
        fy += .09 * Math.sin(f * 4 - time * 13) * wave;
        fa += .05 * Math.sin(f * 3 + x * 2 - time * 9) * wave;
        X += (x * (1 - .85 * Math.min(1, f / 1.4)) + .05 * Math.sin(f * 5 + x * 3 - time * 9) * wave - X) * lift;
        A += (fa - A) * lift;
        Y += (fy - Y) * lift;
        // It slides over the spoiler and the tail, never through them.
        Y = Math.max(Y, read(drape, X, A * nose));
      }
      pos.setXYZ(n, X, Y, A * nose);
    }
    pos.needsUpdate = true;
    cover.geometry.computeVertexNormals();
  }

  // ── The camera ───────────────────────────────────────────
  orbit(deg, r, y, look = [0, .55, 0]) {
    const turn = deg * Math.PI / 180;
    return [this.at(r * Math.sin(turn), y, r * Math.cos(turn)), this.at(...look)];
  }

  shots() {
    const {half, side} = this.size, mix = (a, b, p) => a + (b - a) * p;
    return [
      p => [this.at(mix(side + 2.6, side + 1.5, p), mix(.62, .5, p), mix(half + 2.3, half + 3.1, p)), this.at(0, .55, half * .4)],
      p => [this.at(side + 4.4, .95, mix(-half * .7, half * .7, p)), this.at(0, .6, mix(-half * .5, half * .5, p))],
      p => this.orbit(mix(150, 122, p), 6.6, 2.5),
      p => [this.at(mix(-1.3, 1.3, p), 1.6, half + .95), this.at(0, .92, half * .3)],
      p => this.orbit(mix(25, 75, p), 2.3, 8.4, [0, 0, 0]),
      p => [this.at(mix(-(side + 1.6), side + 1.6, p), .42, -(half + 3)), this.at(0, .6, -half * .3)],
      p => this.orbit(mix(-42, -12, p), 8.6, 1.35),
    ];
  }

  aim(t) {
    if (!this.list) this.list = this.shots();
    let pos, look;
    if (t < REVEAL_TIME.shots) {
      const p = Math.min(1, t / REVEAL_TIME.shots), e = 1 - (1 - p) ** 2;
      [pos, look] = this.orbit(36 - 8 * e, 9.2 - 1.8 * e, 2.1 - .5 * e, [0, .6, 0]);
    } else {
      const s = (t - REVEAL_TIME.shots) / REVEAL_TIME.shot, i = Math.floor(s) % this.list.length, p = s - Math.floor(s);
      [pos, look] = this.list[i](p * .9 + .05);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  draw(t) {
    const [from, length] = REVEAL_TIME.pull, done = this.still ? 1 : Math.min(1, Math.max(0, (t - from) / length));
    if (done < 1) this.pull(this.cover, done, t);
    this.cover.cloth.visible = this.cover.below.visible = done < 1;
    this.setLights(t);
    this.aim(t);
    if (t >= REVEAL_TIME.ready) showNext(this);
    this.renderer.render(this.scene, this.camera);
  }

  close() { closeScene(this, this.shine); }
}
