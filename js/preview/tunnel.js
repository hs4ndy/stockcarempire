// The tunnel under the grandstand, where cars line up before a race.
// Quick Race, Split Screen and the multiplayer lobby all use it. Built on the race shop's stage.

// Everything solid on a car is one mesh. finish says how each point shines: reflection, blur, highlight, and 1 for a lamp.
const SHOW_POLISH = CAR_POLISH.replace(/\breflectivity\b/g, 'vFinish.x').replace(/\bpolishBlur\b/g, 'vFinish.y');
const FINISHES = {paint: [.075, 1.5, 1, 0], accent: [.05, 1.6, .7, 0], 'Racing stripes': [.06, 1.5, 1, 0], glass: [.18, .5, .4, 0], metal: [.22, 1.4, .5, 0], trim: [.02, 2.5, .1, 0], headlight: [0, 0, 0, 1], taillight: [0, 0, 0, 1]};
const GRID_SIZE = 8, STEER = .30, PUFFS = 60;

// Where everyone parks: your car in front, then out to both sides, then the row behind. No two places touch.
const GRID = [[0, 2.6, -.20], [-4.3, .7, .12], [4.3, .7, -.28], [-8.5, -1.4, .20], [8.8, -1.5, -.32], [-2.3, -6.6, .06], [2.3, -6.6, -.20], [-9.1, -8.8, .26]];

class Tunnel extends ShopScene {
  async open(series) {
    await this.loadKit();
    const room = await BakedRoom.load(this, 'tunnel');
    this.rooms.shop = this.here = room;
    room.lift.value = 1;
    room.shared.team.value.copy(this.team.copy(shopLinear('#c91f39')));
    this.softFloor(room);
    room.beyond = this.trackOutside();
    room.group.add(room.beyond);
    room.scene.add(this.fleet = new THREE.Group());
    for (const [key, from] of [['shopMin', 'boxMin'], ['shopMax', 'boxMax'], ['shopAt', 'envAt']]) this.around[key].value.copy(room.shared[from].value);
    this.boxes = this.gridBoxes();
    this.smoke = this.tireSmoke();
    room.scene.add(this.boxes, this.smoke);
    await this.setSeries(series, this.firstPhoto);
  }

  // The long lights would show as stair steps in the floor, so their reflection is read in several spots and mixed.
  softFloor(room) {
    for (const {material} of room.sections) if (material.defines.MIRROR) {
      material.fragmentShader = material.fragmentShader.replace('color += textureCube( env, toward, blur ).rgb * shine;', `
    vec3 across = normalize( vec3( toward.z, 0.0, - toward.x ) ) * length( toward ) * 0.034, along = normalize( cross( toward, across ) ) * length( toward ) * 0.034;
    vec3 seen = vec3( 0.0 );
    for ( int i = 0; i < 8; i ++ ) { float a = float( i ) * 2.3562, r = 0.35 + 0.65 * fract( float( i ) * 0.375 ); seen += min( textureCube( env, toward + ( across * cos( a ) + along * sin( a ) ) * r, blur ).rgb, vec3( 2.2 ) ); }
    color += seen * 0.085 * shine;`);
      material.uniforms.blur.value = 1.4;
      material.needsUpdate = true;
    }
  }

  // ── The track outside ────────────────────────────────────
  trackOutside() {
    const group = new THREE.Group(), zf = this.rooms.shop.data.size[2];
    this.view = new THREE.Mesh(new THREE.PlaneGeometry(30, 30 * 448 / 1024), new THREE.MeshBasicMaterial({toneMapped: false, transparent: true}));
    // Drawn after the see-through floor, which would otherwise show the bottom of the picture.
    this.view.renderOrder = 2;
    this.view.position.set(0, 2.25, zf - 15);
    group.add(this.view);
    return group;
  }

  // The view, the sign over the way out and the kind of car all follow the series.
  // The series' name in the light box. Painted again when its font arrives late (js/preview/setup.js).
  printName() {
    const series = SERIES.find(s => s.id === this.series);
    if (!series) return;
    this.print('lightbox', 1840, 132, (c, i, w, h) => {
      c.fillStyle = '#0c0e10'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c91f39'; c.fillRect(0, 0, 34, h); c.fillRect(w - 34, 0, 34, h);
      c.fillStyle = '#f5f5f2'; c.font = '800 78px "Archivo Wide"'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(series.name.toUpperCase(), w / 2, h / 2 + 5);
    });
  }

  async setSeries(id, photo = null) {
    if (this.series === id && this.photo === photo) return;
    const series = SERIES.find(s => s.id === id), token = this.turnTo = {};
    this.series = id;
    this.photo = photo;
    const picture = photo ? new THREE.CanvasTexture(photo) : await shopTexture(`assets/preview/track-${id}.webp`);
    if (this.turnTo !== token) return;
    picture.encoding = THREE.sRGBEncoding;
    const was = this.view.material.map;
    this.view.material.map = picture;
    this.view.material.needsUpdate = true;
    this.printName();
    // The floor and the paint reflect the track, so the picture they use is taken again.
    const cars = this.fleet.visible;
    this.fleet.visible = this.boxes.visible = this.smoke.visible = false;
    this.here.capture();
    Object.assign(this.fleet, {visible: cars});
    this.boxes.visible = true;
    was?.dispose();
    for (const car of this.cars) car.solid.material.envMap = this.here.shine.texture;
    if (this.tires) this.tires.material.envMap = this.here.shine.texture;
    this.draw();
  }

  // ── Cars ─────────────────────────────────────────────────
  // list: [{id, look, spot: [x, z, turn], light}]. New cars drop in, gone cars leave, the rest roll to their place.
  // A car that changes manufacturer drops in again as the new one.
  // A car keeps its one record from arriving to leaving, so a new paint job or series never breaks off a move halfway.
  park(list, {instant = this.still} = {}) {
    if (!list.length && !this.engine) return;
    const classId = list[0]?.look.classId || this.engine.classId, other = this.engine?.classId !== classId, before = this.cars;
    if (other) {
      for (const car of [...this.leaving || []]) this.dropCar(car);
      for (const car of before) this.strip(car);
      this.engineFor(classId);
      this.runningGear();
    }
    for (const car of before) if (!list.some(p => p.id === car.id)) this.popOut(car, instant || other);
    let late = 0;
    this.cars = list.map(place => {
      const key = JSON.stringify(place.look), [x, z, turn] = place.spot;
      let car = before.find(c => c.id === place.id);
      const isNew = !car, was = !other && car?.maker;
      if (isNew) car = {id: place.id, x, z, turn, goal: place.spot, lift: 0, size: 1, roll: 0, squat: 0, pitch: 0, straight: 0};
      if (car.key !== key || !car.rig) {
        const shine = car.flash?.value || 0;
        this.strip(car);
        // A car that cannot be built leaves its place empty rather than taking the whole stage down.
        try { Object.assign(car, this.makeCar(this.engine, place.look), {key}); } catch (error) { console.warn(error); this.popOut(car, true); return null; }
        car.flash.value = shine;
      }
      car.light = place.light || 'on';
      this.fleet.add(car.rig);
      if (instant) this.settle(car, place.spot); else if (isNew) this.popIn(car, 130 * late++); else if (was && was !== car.maker) { this.settle(car, place.spot); this.popIn(car); } else this.rollTo(car, place.spot);
      this.pose3(car);
      return car;
    }).filter(Boolean);
    if (this.held) this.poseHeld(this.held);
    this.mirrorsOn();
    this.setGear();
    this.draw();
  }

  // Stands a car in its place with nothing left to finish.
  settle(car, [x, z, turn]) {
    for (const name of ['pop', 'roll']) this.stop(`${name} ${car.id}`);
    Object.assign(car, {x, z, turn, goal: [x, z, turn], lift: 0, size: 1, squat: 0, pitch: 0, straight: 0});
    car.flash.value = 0;
  }

  makeCar(engine, look) {
    const {mesh: body, wheels, rims, maker} = engine._makeCar(0, 0, {color: look.color, number: look.number, power: .75, isPlayer: true, isTeammate: false, appearance: {...look}});
    engine.scene.remove(body);
    body.updateMatrixWorld(true);
    const own = m => !Object.values(engine.M).includes(m.material), tone = new Map(), drop = [];
    body.traverse(m => {
      if (!m.isMesh) return;
      if (m.material.map) m.material.map.encoding = THREE.sRGBEncoding;
      if (own(m) && !m.material.map && !tone.has(m.material)) { tone.set(m.material, m.material.color.clone().convertSRGBToLinear()); drop.push(m.material); }
    });
    const solid = this.weld(body, m => !wheels.includes(m), tone, true), mirror = this.weld(body, m => ['paint', 'accent', 'Racing stripes', 'glass'].includes(m.name) || wheels.includes(m), tone, false);
    const glow = {value: 0}, skin = new THREE.MeshPhongMaterial({vertexColors: true, shininess: 70, specular: 0x30343a, side: THREE.DoubleSide, envMap: this.here.shine.texture});
    skin.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.around, {flash: glow});
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec4 finish;\nvarying vec4 vFinish;\nvoid main() {\n  vFinish = finish;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 shopMin;\nuniform vec3 shopMax;\nuniform vec3 shopAt;\nuniform float flash;\nvarying vec4 vFinish;\nvoid main() {')
        .replace('#include <specularmap_fragment>', 'float specularStrength = vFinish.z;')
        .replace('#include <envmap_fragment>', SHOW_POLISH + '\n  outgoingLight = mix( outgoingLight, diffuseColor.rgb * 1.6, vFinish.w );\n  outgoingLight += vec3( 0.80, 0.90, 1.0 ) * flash;');
    };
    skin.customProgramCacheKey = () => 'show car';
    const rig = new THREE.Group(), shell = new THREE.Group();
    shell.add(new THREE.Mesh(solid, skin));
    // Numbers and the hood logo keep their own pictures, so they stay separate.
    const marks = [];
    body.traverse(m => { if (m.isMesh && m.material.map && m.visible) marks.push(m); });
    for (const m of marks) {
      m.matrix.copy(m.matrixWorld);
      m.matrixAutoUpdate = false;
      m.receiveShadow = m.castShadow = false;
      m.renderOrder = 4;
      shell.add(m);
    }
    for (const m of drop) m.dispose();
    const below = new THREE.Mesh(mirror, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide}));
    below.name = 'mirror';
    rig.add(shell, below);
    return {rig, shell, solid: shell.children[0], mirror: below, flash: glow, body: shell, look, rims, maker};
  }

  // Joins parts into one mesh with their color on every point. The reflection is the same car upside down, already shaded.
  weld(body, want, tone, full) {
    const position = [], normal = [], color = [], finish = [], index = [], v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3(), steer = new THREE.Matrix4().makeRotationY(STEER);
    body.traverse(m => {
      if (!m.isMesh || !m.visible || m.material.map || !want(m)) return;
      const g = m.geometry, p = g.attributes.position, d = g.attributes.normal, own = m.material.vertexColors && g.attributes.color, wheel = m.name.includes('wheel');
      const at = wheel && m.position.z > 0 ? m.matrixWorld.clone().multiply(steer) : m.matrixWorld, c = m.name === 'taillight' ? TAIL_OFF : tone.get(m.material) || m.material.color, shine = FINISHES[m.name] || FINISHES.trim, base = position.length / 3, away = [];
      turn.getNormalMatrix(at);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(at);
        n.fromBufferAttribute(d, i).applyMatrix3(turn).normalize();
        const k = full ? 1 : .16 + .18 * Math.max(0, 1 - Math.abs(n.y));
        position.push(v.x, full ? v.y : -v.y, v.z);
        color.push(c.r * k * (own ? own.getX(i) : 1), c.g * k * (own ? own.getY(i) : 1), c.b * k * (own ? own.getZ(i) : 1));
        if (full) { normal.push(n.x, n.y, n.z); finish.push(...shine); } else away.push(n.y > .45);
      }
      const list = g.index.array;
      for (let i = 0; i < list.length; i += 3) if (full || !(away[list[i]] && away[list[i + 1]] && away[list[i + 2]])) index.push(base + list[i], base + list[i + 1], base + list[i + 2]);
    });
    const out = new THREE.BufferGeometry(), put = (key, list, size) => out.setAttribute(key, new THREE.Float32BufferAttribute(list, size));
    put('position', position, 3);
    put('color', color, 3);
    if (full) { put('normal', normal, 3); put('finish', finish, 4); }
    out.setIndex(index);
    return out;
  }

  // All the wheels and all the shadows on the floor take one draw each.
  runningGear() {
    for (const m of [this.tires, this.shades]) if (m) { m.parent.remove(m); m.geometry.dispose(); this.later(m.material); }
    const stock = this.engine.isGrassroots, rubber = rimMaterial(true);
    this.polish(rubber, 0, 1);
    rubber.userData.dress();
    this.tires = new THREE.InstancedMesh(this.engine.G.wheel.clone(), rubber, GRID_SIZE * 8);
    rimSlots(this.tires);
    this.shades = new THREE.InstancedMesh(new THREE.PlaneGeometry(SC_SHOP_KIT.shadows.w, SC_SHOP_KIT.shadows.l).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({color: 0x000000, alphaMap: this.kit[stock ? 'stock' : 'gen7'], transparent: true, depthWrite: false, opacity: .92, toneMapped: false}), GRID_SIZE * 2);
    this.shades.renderOrder = 2;
    this.shrink = stock && !this.engine.carModel.preview ? new THREE.Vector3(.91, 1, .9) : new THREE.Vector3(1, 1, 1);
    for (const m of [this.tires, this.shades]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.here.scene.add(m); }
  }

  // Puts one car where its numbers say, with its reflection as far below the floor as it is above.
  pose3(car) {
    if (!car.rig) return;
    const held = this.held && this.cars[this.held.i] === car ? this.held.angle : 0;
    car.rig.position.set(car.x, 0, car.z);
    car.rig.rotation.y = car.turn + held;
    car.rig.scale.setScalar(Math.max(.001, car.size));
    car.shell.position.y = car.lift + (car.squat || 0);
    car.shell.rotation.x = car.pitch || 0;
    car.mirror.position.y = -car.lift;
    car.rig.updateMatrixWorld(true);
  }

  poseHeld({kind, i, angle}) {
    if (kind === 'booth' && this.boothCar) { this.boothCar.rig.rotation.y = Math.PI + angle; return; }
    const car = kind === 'car' && this.cars[i];
    if (car) { this.pose3(car); this.setGear(); }
  }

  setGear() {
    const {tires, shades, boxes, shrink} = this, m = this.hand ||= new THREE.Matrix4(), part = this.hand2 ||= new THREE.Matrix4(), all = [...this.cars, ...this.leaving || []].filter(car => car.rig).slice(0, GRID_SIZE * 2);
    if (!tires) return;
    all.forEach((car, i) => {
      this.engine.carModel.wheelPositions.forEach(([x, y, z], k) => {
        m.makeTranslation(x * shrink.x, y + car.lift, z * shrink.z).premultiply(car.rig.matrixWorld);
        m.multiply(part.makeRotationY(z > 0 ? STEER * (1 - (car.straight || 0)) : 0)).multiply(part.makeRotationX(car.roll || 0)).scale(shrink);
        if (x < 0) m.multiply(part.makeRotationY(Math.PI)); // the wheel's face looks out on both sides
        tires.setMatrixAt(i * 4 + k, m);
        tires.setRim(i * 4 + k, car.rims);
      });
      const wide = 1 + car.lift * .25;
      shades.setMatrixAt(i, m.makeTranslation(0, .006, 0).premultiply(car.rig.matrixWorld).scale(new THREE.Vector3(wide, 1, wide)));
    });
    tires.count = all.length * 4;
    tires.rimsDone();
    shades.count = all.length;
    tires.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
  }

  // The back row stands behind other cars, so its reflections would never be seen.
  mirrorsOn() { this.cars.forEach((car, i) => { car.mirror.visible = this.quality === 'high' && i < 5; }); }

  // Takes the model off a car but keeps its place and whatever it is in the middle of.
  strip(car) {
    if (!car.rig) return;
    car.rig.parent?.remove(car.rig);
    for (const m of [car.solid, car.mirror]) { m.geometry.dispose(); this.later(m.material); }
    for (const m of car.shell.children) if (m !== car.solid) this.later(m.material);
    car.rig = null;
  }

  dropCar(car) {
    for (const name of ['pop', 'roll']) if (this.cars.includes(car)) this.stop(`${name} ${car.id}`);
    if (car.exit) this.stop(car.exit);
    this.leaving = (this.leaving || []).filter(c => c !== car);
    this.strip(car);
  }

  // ── Coming and going ─────────────────────────────────────
  // Moves only count the time you could see. Loading something holds up the picture, and the move picks up where it was.
  draw() {
    if (this.frame || this.lost) return;
    requestAnimationFrame(now => {
      const held = now - (this.tick ?? now) - 17;
      this.tick = now;
      if (held > 100) for (const motion of this.motions.values()) motion.start += clamp(now - motion.start, 0, held);
    });
    super.draw();
  }

  // A new car falls the last bit to the floor in a flash of light, and its tires smoke.
  popIn(car, wait = 0, show = () => { this.pose3(car); this.setGear(); }) {
    const time = 1150 + wait, hit = .34;
    let landed = false;
    Object.assign(car, {size: .001, lift: 1.7, squat: 0});
    if (car !== this.boothCar) this.shop.scene.add(this.smoke);
    this.run(`pop ${car.id}`, time, t => {
      const s = (t * time - wait) / 1150;
      if (s < 0) return;
      const fall = clamp(s / hit, 0, 1), rest = clamp((s - hit) / (1 - hit), 0, 1);
      car.size = .55 + .45 * shopSmooth(Math.min(1, fall * 1.5));
      car.lift = 1.7 * (1 - fall * fall);
      car.squat = rest ? -.075 * Math.exp(-5.5 * rest) * Math.cos(rest * 15) : 0;
      car.flash.value = fall < 1 ? 1.5 * (1 - fall * .45) : .82 * (1 - shopSmooth(Math.min(1, rest * 2.6)));
      if (t === 1) { Object.assign(car, {size: 1, lift: 0, squat: 0}); car.flash.value = 0; }
      show();
      if (fall === 1 && !landed) { landed = true; if (t < 1) this.puff(car); }
    });
  }

  popOut(car, instant) {
    for (const name of ['pop', 'roll']) this.stop(`${name} ${car.id}`);
    if (instant || !car.rig) return this.dropCar(car);
    (this.leaving ||= []).push(car);
    const {size, lift} = car;
    car.squat = 0;
    // Its own name, so someone who comes back and leaves again never holds up the car before it.
    car.exit = `leave ${this.gone = (this.gone || 0) + 1}`;
    this.run(car.exit, 420, t => {
      const k = shopSmooth(t);
      car.size = t > .9 ? .001 : size * (1 - k * .5);
      car.lift = lift + k * 1.5;
      if (car.flash) car.flash.value = k * 1.6;
      this.pose3(car);
      this.setGear();
    }, () => { this.dropCar(car); this.setGear(); });
  }

  // Rolls to a new place on its own wheels. Being told the same place again changes nothing.
  rollTo(car, spot) {
    if (car.goal.every((v, i) => v === spot[i])) return;
    const [x, z, turn] = car.goal = spot, from = {x: car.x, z: car.z, turn: car.turn, roll: car.roll}, far = (z - from.z) * Math.cos(turn) + (x - from.x) * Math.sin(turn);
    this.run(`roll ${car.id}`, 620 + Math.min(500, Math.abs(far) * 110), t => {
      const k = shopSmooth(t);
      Object.assign(car, {x: from.x + (x - from.x) * k, z: from.z + (z - from.z) * k, turn: from.turn + (turn - from.turn) * k, roll: from.roll + far * k / .4});
      this.pose3(car);
      this.setGear();
    });
  }

  // Everyone drives past you and out to the race.
  launch(onDark, done) {
    const from = {eye: this.pose.eye.clone(), at: this.pose.at.clone(), fov: this.pose.fov}, start = this.cars.map(car => ({x: car.x, z: car.z, turn: car.turn, roll: car.roll})), first = Math.max(...start.map(s => s.z));
    this.rest();
    let dark = false;
    this.run('launch', 1900, t => {
      const s = t * 1.9;
      this.cars.forEach((car, i) => {
        const own = start[i], go = Math.max(0, s - .22 - (first - own.z) * .045 - i * .02), gone = 8.6 * go * go;
        car.straight = shopSmooth(go * 3);
        car.turn = own.turn * (1 - car.straight);
        car.x = own.x + Math.sin(own.turn) * Math.min(gone, 2) * .5;
        car.z = own.z + gone;
        car.roll = own.roll + gone / .4;
        car.pitch = -.028 * shopSmooth(go * 4);
        this.pose3(car);
      });
      const push = shopSmooth(s / 1.5);
      this.pose.eye.copy(from.eye).add(new THREE.Vector3(0, (.62 - from.eye.y) * push * .8, 0));
      this.pose.at.copy(from.at).add(new THREE.Vector3(0, -.1 * push, 0));
      this.pose.fov = from.fov + 9 * push;
      this.setGear();
      if (s > 1.15 && !dark) { dark = true; onDark?.(); }
    }, done);
  }

  // ── Light on the floor, and smoke ────────────────────────
  // Every place has a box of light: faint when it is open, white when taken, green when that driver is ready.
  gridBoxes() {
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mesh = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 lit; varying vec4 vLit; varying vec2 vAt;
        void main() { vLit = lit; vAt = position.xz * vec2( 4.2, 7.4 ); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( vAt.x, 0.0, vAt.y, 1.0 ); }`,
      fragmentShader: `varying vec4 vLit; varying vec2 vAt;
        void main() {
          vec2 d = abs( vAt ) - vec2( 1.34, 2.82 );
          float edge = abs( length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ) );
          float line = 1.0 - smoothstep( 0.025, 0.045, edge ), halo = exp( - edge * 5.5 ) * 0.22;
          vec2 rim = smoothstep( vec2( 2.1, 3.7 ), vec2( 1.5, 3.0 ), abs( vAt ) );
          gl_FragColor = vec4( vLit.rgb * ( line + halo * rim.x * rim.y ) * vLit.a, 1.0 );
        }`}), GRID_SIZE);
    mesh.geometry.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(GRID_SIZE * 4), 4).setUsage(THREE.DynamicDrawUsage));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.count = 0;
    return mesh;
  }

  // places: [{spot, light}] where light is 'open', 'on' or 'ready'.
  setBoxes(places) {
    const {boxes} = this, lit = boxes.geometry.attributes.lit, m = new THREE.Matrix4(), tones = {open: [1, 1, 1, .10], on: [.95, .97, 1, .42], ready: [.30, 1, .55, .95]};
    places.forEach(({spot: [x, z, turn], light}, i) => {
      boxes.setMatrixAt(i, m.makeRotationY(turn).setPosition(x, .012, z));
      lit.setXYZW(i, ...tones[light]);
    });
    boxes.count = places.length;
    boxes.instanceMatrix.needsUpdate = lit.needsUpdate = true;
    this.draw();
  }

  tireSmoke() {
    const at = new Float32Array(PUFFS * 12), corner = [], born = new Float32Array(PUFFS * 12), index = [];
    for (let i = 0; i < PUFFS; i++) { corner.push(-1, -1, 1, -1, 1, 1, -1, 1); index.push(...[0, 1, 2, 0, 2, 3].map(k => k + i * 4)); }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    geometry.setAttribute('born', new THREE.BufferAttribute(born, 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 corner; attribute vec3 born; varying vec2 vAt; varying float vAge;
        void main() { vAt = corner; vAge = born.x; float s = sin( born.z ), c = cos( born.z ); vec4 p = viewMatrix * vec4( position, 1.0 ); p.xy += mat2( c, s, -s, c ) * corner * vec2( 1.0, 0.82 ) * born.y; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vAt; varying float vAge;
        void main() { float d = clamp( 1.0 - length( vAt ), 0.0, 1.0 ); gl_FragColor = vec4( vec3( 0.72, 0.76, 0.80 ), d * d * ( 1.0 - vAge ) * ( 1.0 - vAge ) * 0.42 ); }`}));
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    mesh.visible = false;
    this.puffs = [];
    return mesh;
  }

  puff(car) {
    const now = performance.now(), {shrink} = this;
    for (const [x, , z] of this.engine.carModel.wheelPositions) for (let k = 0; k < 4; k++) {
      const p = new THREE.Vector3(x * shrink.x * 1.1, .12, z * shrink.z + (Math.random() - .5) * .5).applyMatrix4(car.rig.matrixWorld), out = Math.atan2(p.z - car.z, p.x - car.x) + (Math.random() - .5) * 1.3, fast = .9 + Math.random() * 1.5;
      this.puffs.push({p, v: [Math.cos(out) * fast, .25 + Math.random() * .5, Math.sin(out) * fast], size: .35 + Math.random() * .35, spin: Math.random() * 6, start: now, life: 700 + Math.random() * 600});
    }
    this.puffs.splice(0, Math.max(0, this.puffs.length - PUFFS));
    this.run('smoke', 1400, () => this.drift());
  }

  drift() {
    const now = performance.now(), {position, born} = this.smoke.geometry.attributes;
    this.puffs = this.puffs.filter(p => now - p.start < p.life);
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[i], age = p ? (now - p.start) / p.life : 1, s = p ? (now - p.start) / 1000 : 0, slow = p ? (1 - Math.exp(-2.6 * s)) / 2.6 : 0;
      for (let k = 0; k < 4; k++) {
        position.setXYZ(i * 4 + k, p ? p.p.x + p.v[0] * slow : 0, p ? p.p.y + p.v[1] * s : -5, p ? p.p.z + p.v[2] * slow : 0);
        born.setXYZ(i * 4 + k, age, p ? p.size * (1 + age * 2.6) : 0, p ? p.spin + s * .5 : 0);
      }
    }
    position.needsUpdate = born.needsUpdate = true;
    this.smoke.visible = this.puffs.length > 0;
  }

  // ── Camera ───────────────────────────────────────────────
  go(view, options = {}) {
    // The lobby asks for the same view every time someone changes something.
    const aim = JSON.stringify(view);
    if (aim === this.goal && this.motions.has('camera') && !options.instant) return;
    this.goal = aim;
    this.data.look.open = this.pose.eye.clone().lerp(new THREE.Vector3(...view.eye), .5).toArray();
    super.go(view, options);
  }

  // ── The paint booth ──────────────────────────────────────
  // Customize Car takes one car into the race shop's paint booth, on its own, to turn and paint. The booth is a room of
  // its own: the cars in the tunnel wait where they are. Its car is built like the race shop's, wheels and all.
  async toBooth(look, view) {
    const going = this.here !== this.rooms.paintbooth, dark = going ? this.fade(0, 260) : null;
    await this.annex('paintbooth');
    const room = this.rooms.paintbooth, key = JSON.stringify(look);
    if (this.boothCar?.key !== key) {
      if (this.boothCar) this.dropBoothCar();
      const was = !going && this.boothMaker, car = this.boothCar = {...ShopScene.prototype.makeCar.call(this, this.engine, look), key};
      for (const m of [this.engine.M.glass, this.engine.M.metal, ...car.paint]) m.envMap = room.shine.texture;
      this.wholeMirror(car);
      this.mirrorFor(car);
      room.scene.add(car.rig);
      if (this.held?.kind === 'booth') this.poseHeld(this.held);
      if (was && was !== car.maker && !this.still) this.dropBooth(car);
      this.boothMaker = car.maker;
    }
    if (going) await this.passTo(room, view, dark); else this.go(view);
  }

  // The booth's car drops in like the tunnel's. Its wheels are part of it, so they stay on the floor while it settles.
  dropBooth(car) {
    const {rig, body, wheels, mirror, paint} = car, high = wheels.map(w => w.position.y);
    Object.assign(car, {id: 'booth', x: 0, z: 0, flash: {value: 0}});
    this.here.scene.add(this.smoke);
    const show = () => {
      rig.scale.setScalar(car.size);
      body.position.y = car.lift + car.squat;
      wheels.forEach((w, i) => { w.position.y = high[i] - car.squat; });
      if (mirror) mirror.position.y = -car.lift;
      for (const m of paint) if (!m.userData.dress) m.emissive.setRGB(.8, .9, 1).multiplyScalar(car.flash.value);
      rig.updateMatrixWorld(true);
    };
    this.popIn(car, 0, show);
    show();
  }

  leaveBooth(view) { if (this.here !== this.shop) this.passTo(this.shop, view, this.fade(0, 260)); }

  dropBoothCar() {
    const car = this.boothCar;
    this.boothCar = null;
    this.stop('pop booth');
    if (car) ShopScene.prototype.dropCar.call(this, car);
  }

  // Between the tunnel and the booth the picture fades to black, waits there for anything still loading, then fades back.
  fade(to, time) {
    this.stop('dip', true);
    const from = +(this.canvas.style.opacity || 1);
    if (this.still || from === to) { this.canvas.style.opacity = to === 1 ? '' : to; return Promise.resolve(); }
    return new Promise(done => this.run('dip', time, t => { this.canvas.style.opacity = from + (to - from) * t; }, () => { if (to === 1) this.canvas.style.opacity = ''; done(); }));
  }

  async passTo(room, view, dark) {
    await dark;
    this.enter(room);
    this.stop('camera');
    this.place(view);
    this.draw();
    await this.fade(1, 320);
  }

  // Each room keeps its own reflections; the cars in the tunnel stay where they were parked.
  dress() {
    for (const [key, from] of [['shopMin', 'boxMin'], ['shopMax', 'boxMax'], ['shopAt', 'envAt']]) this.around[key].value.copy(this.here.shared[from].value);
    if (this.engine) for (const m of [this.engine.M.glass, this.engine.M.metal, ...this.boothCar?.paint || []]) m.envMap = this.here.shine.texture;
  }

  // Where a point over a car sits on screen.
  over(car, high = 1.52) {
    const p = new THREE.Vector3(0, high + car.lift, 0).applyMatrix4(car.rig.matrixWorld).project(this.camera);
    return {x: (p.x + 1) / 2 * this.width, y: (1 - p.y) / 2 * this.height, shown: p.z < 1};
  }

  // A car's paint is let go a moment after it leaves, once the cars that replace it have been drawn. The new paint then
  // shares the graphics programs already built; let go at once, every series change built them all again, which is
  // slow on a Chromebook.
  later(material) {
    (this.parting ||= []).push(material);
    clearTimeout(this.partTimer);
    this.partTimer = setTimeout(() => { const list = this.parting; this.parting = []; for (const m of list) m.dispose(); }, 3000);
  }

  dropEngine() {
    const own = THREE.Material.prototype.dispose, kept = [];
    THREE.Material.prototype.dispose = function () { kept.push(this); };
    try { super.dropEngine(); } finally { THREE.Material.prototype.dispose = own; }
    for (const m of kept) this.later(m);
  }

  dispose() {
    clearTimeout(this.partTimer);
    for (const m of this.parting || []) m.dispose();
    this.parting = [];
    this.dropBoothCar();
    for (const m of [this.tires, this.shades, this.boxes, this.smoke, this.view]) if (m) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    super.dispose();
  }
}
