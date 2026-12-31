// The stage: cars, camera and the moves between rooms. A frame is drawn only when something changes.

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

class ShopScene {
  constructor(container, {onFrame} = {}) {
    this.container = container;
    this.onFrame = onFrame;
    this.renderer = new THREE.WebGLRenderer({antialias: true, alpha: false, powerPreference: 'low-power'});
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.setClearColor(0x050608, 1);
    this.renderer.info.autoReset = false;
    // Asking each shader whether it worked makes a slow computer wait for it.
    this.renderer.debug.checkShaderErrors = false;
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('aria-hidden', 'true');
    container.append(this.canvas);
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, .08, 80);
    this.quality = 'high';
    this.still = false;
    this.parallax = {x: 0, y: 0, tx: 0, ty: 0};
    this.motions = new Map();
    this.frames = 0;
    this.cars = [];
    this.rooms = {};
    this.team = new THREE.Color();
    this.pose = {eye: new THREE.Vector3(0, 1.6, 5), at: new THREE.Vector3(), fov: 40, shift: 0, rise: 0};
    this.around = {shopMin: {value: new THREE.Vector3()}, shopMax: {value: new THREE.Vector3()}, shopAt: {value: new THREE.Vector3()}};
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(container);
    this.draw = this.draw.bind(this);
    // Settles once this stage is put away or its 3D is lost, so nothing goes on waiting for a move it will never finish.
    this.gone = new Promise(done => { this.leave = done; });
  }

  // ── Rooms ────────────────────────────────────────────────
  get shop() { return this.rooms.shop; }
  get data() { return this.shop?.data; }

  async loadKit() {
    const kit = SC_SHOP_KIT, repeat = {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4};
    this.kit ||= await Promise.all([shopTexture(kit.textures.concrete, repeat), shopTexture(kit.textures.block, repeat), shopTexture(kit.textures.wood, repeat),
      shopTexture(kit.shadows.stock), shopTexture(kit.shadows.gen7)]).then(([concrete, block, wood, stock, gen7]) => ({concrete, block, wood, stock, gen7}));
  }

  // The shop changes with your series. The trophy room and the paint booth stay the same.
  async load(name) {
    await this.loadKit();
    const room = await BakedRoom.load(this, name), old = this.shop;
    this.clearShop();
    this.rooms.shop = room;
    room.shared.team.value.copy(this.team);
    room.beyond = this.outside();
    this.doorLamp = new THREE.DirectionalLight(0xdcebff, 0);
    this.doorLamp.position.set(-1.2, 2.4, -5);
    room.group.add(room.beyond);
    room.scene.add(this.doorLamp);
    // The preview changes the room first, then takes the picture itself.
    if (!window.onShopLoaded) room.capture();
    if (!this.here || this.here === old) this.here = room;
  }

  // Asked for twice, it is still built once.
  annex(name) {
    const coming = this.coming ||= {};
    return coming[name] ||= this.build(name).catch(error => { coming[name] = null; throw error; });
  }

  async build(name) {
    await this.loadKit();
    const room = await (name === 'trophyroom' ? TrophyRoom : BakedRoom).load(this, name);
    room.shared.team.value.copy(this.team);
    if (!room.shine) room.capture();
    this.rooms[name] = room;
  }

  // The room for one trophy is made from the trophy room, so it needs no file.
  showTrophy(i) {
    const home = this.rooms.trophyroom;
    this.rooms.showroom ||= new ShowRoom(this, home);
    this.rooms.showroom.fill(home.keys[i]);
  }

  tint(color) {
    this.team.copy(shopLinear(color));
    for (const room of Object.values(this.rooms)) room.shared.team.value.copy(this.team);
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
    return group;
  }

  // ── Cars ─────────────────────────────────────────────────
  engineFor(classId) {
    if (this.engine?.classId === classId) return this.engine;
    this.dropGuest();
    this.dropEngine();
    return this.engine = this.makeEngine(classId);
  }

  makeEngine(classId) {
    const engine = Object.create(Race3DEngine.prototype);
    Object.assign(engine, {classId, preview: true, isGrassroots: classId === 'stock', isPremier: classId === 'premier', scene: new THREE.Group(), previewOnAssetReady: () => this.draw()});
    engine.carModel = engine.isGrassroots ? SC_LEGACY_STOCK_CAR_MODEL : SC_STOCK_CAR_MODEL;
    engine._initGeometries();
    for (const material of Object.values(engine.M)) material.color?.convertSRGBToLinear();
    for (const [key, shine, blur] of [['glass', .16, .6], ['metal', .22, 1.5]]) this.polish(engine.M[key], shine, blur);
    return engine;
  }

  polish(material, shine, blur) {
    material.envMap = this.here?.shine?.texture || this.shop.shine.texture;
    material.reflectivity = shine;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.around, {polishBlur: {value: blur}});
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 shopMin;\nuniform vec3 shopMax;\nuniform vec3 shopAt;\nuniform float polishBlur;\nvoid main() {')
        .replace('#include <envmap_fragment>', CAR_POLISH);
    };
    material.customProgramCacheKey = () => 'shop polish ' + blur;
    material.needsUpdate = true;
  }

  // Paint and glass reflect whichever room you are in, and the car on show stands in the paint booth.
  dress() {
    const {shared, shine} = this.here, booth = this.here === this.rooms.paintbooth;
    for (const [key, from] of [['shopMin', 'boxMin'], ['shopMax', 'boxMax'], ['shopAt', 'envAt']]) this.around[key].value.copy(shared[from].value);
    if (this.guest && this.onShow !== 'guest') this.dropGuest();
    if (!this.engine) return;
    for (const material of [this.engine.M.glass, this.engine.M.metal, ...this.cars.flatMap(car => car.paint)]) material.envMap = shine.texture;
    if (this.guest) {
      const {engine: {M}, paint, rig} = this.guest;
      for (const material of [M.glass, M.metal, ...paint]) material.envMap = shine.texture;
      if (booth) this.here.scene.add(rig);
    }
    this.cars.forEach((car, i) => {
      const away = booth && i === this.onShow;
      (away ? this.here.scene : this.fleet).add(car.rig);
      car.rig.position.set(away ? 0 : this.data.bays[i], 0, away ? 0 : this.data.carZ);
      if (away) this.wholeMirror(car);
    });
  }

  // cars: [{color, number, stripes, stripeColor, numberColor, classId, hoodSponsorId}] with the player's car first.
  // Only cars that look different are built again.
  setCars(cars) {
    const engine = this.engineFor(cars[0]?.classId || this.engine?.classId || 'stock');
    if (!this.fleet) this.shop.scene.add(this.fleet = new THREE.Group());
    const made = cars.map((look, i) => {
      const key = JSON.stringify(look), was = this.cars[i];
      if (was?.key === key) return was;
      const car = this.makeCar(engine, look);
      return {...car, key, look};
    });
    for (const car of this.cars) if (!made.includes(car)) this.dropCar(car);
    this.cars = made;
    this.dress();
    if (this.held?.kind === 'car') this.poseHeld(this.held);
    this.mirrorsOn();
    this.draw();
  }

  // A car with no bay of its own, on show in the paint booth until you leave: one that has retired. It may come from
  // another series than the cars in the shop, and then it brings that series' body with it.
  showGuest(look) {
    const key = JSON.stringify(look), engine = this.engine?.classId === look.classId ? this.engine : this.guest?.engine.classId === look.classId ? this.guest.engine : null;
    if (this.guest?.key === key) return;
    this.dropGuest(engine);
    const own = engine || this.makeEngine(look.classId);
    this.guest = {...this.makeCar(own, look), key, engine: own};
    this.wholeMirror(this.guest);
    this.mirrorFor(this.guest);
    this.dress();
    if (this.held?.kind === 'guest') this.poseHeld(this.held);
    this.draw();
  }

  // keep: an engine the next car will use.
  dropGuest(keep) {
    const {guest} = this;
    if (!guest) return;
    this.guest = null;
    this.dropCar(guest, guest.engine);
    if (guest.engine !== this.engine && guest.engine !== keep) this.dropEngine(guest.engine);
  }

  makeCar(engine, look) {
    const {mesh: body, wheels, maker} = engine._makeCar(0, 0, {color: look.color, number: look.number, power: .75, isPlayer: true, isTeammate: false, appearance: {...look}}), paint = [];
    body.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = false;
      if (m.material.map) m.material.map.encoding = THREE.sRGBEncoding;
      else if (!Object.values(engine.M).includes(m.material) && !m.material.userData.linear) {
        m.material.color.convertSRGBToLinear();
        m.material.userData.linear = true;
      }
      if (m.name === 'paint') { this.polish(m.material, .055, this.data.look?.car?.blur ?? 2.4); paint.push(m.material); }
      // The preview's rims have a shine of their own (js/preview/cars.js). All four wheels share one.
      if (m.material.userData.dress && !paint.includes(m.material)) { this.polish(m.material, m.material.reflectivity, 1); m.material.userData.dress(); paint.push(m.material); }
      if (m.name === 'taillight') m.material = new THREE.MeshBasicMaterial({color: TAIL_OFF, side: THREE.DoubleSide});
    });
    const rig = new THREE.Group(), shade = new THREE.Mesh(new THREE.PlaneGeometry(SC_SHOP_KIT.shadows.w, SC_SHOP_KIT.shadows.l),
      new THREE.MeshBasicMaterial({color: 0x000000, alphaMap: this.kit[engine.isGrassroots ? 'stock' : 'gen7'], transparent: true, depthWrite: false, opacity: .94, toneMapped: false}));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = .006;
    shade.renderOrder = 2;
    rig.add(body, shade);
    rig.rotation.y = Math.PI;
    return {rig, body, shade, mirror: null, whole: null, wheels, paint, maker};
  }

  // The floor reflection is one merged, pre-shaded copy, so it costs a single draw call.
  // Every camera stands left of the cars and above the floor, so roofs and right sides are left out
  // until the car is turned.
  mirrorOf(body) {
    const tone = [], away = [], geometry = this.mergeBody(body, (n, m, k) => {
      away.push(n.y > .45 || n.x < -.4);
      const c = m.material.color, shade = .16 + .50 * Math.max(0, n.y) + .18 * Math.max(0, 1 - Math.abs(n.y));
      tone.push(c.r * k[0] * shade, c.g * k[1] * shade, c.b * k[2] * shade);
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
        each?.(n, m, own ? [own.getX(i), own.getY(i), own.getZ(i)] : [1, 1, 1]);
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
      const {mesh} = this.engineFor(classId)._makeCar(0, 0, {color: '#ffffff', number: '', power: .75, isPlayer: true, isTeammate: false, appearance: {stripes: false, maker: typeof game === 'undefined' ? null : game?.maker}});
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
      this.shop.scene.add(this.ghost);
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
    this.shop.scene.remove(this.ghost);
    this.ghost.children[0].geometry.dispose();
    for (const m of this.ghost.children) m.material.dispose();
    this.ghost = null;
  }

  // ── Trophies ─────────────────────────────────────────────
  // Every trophy has its own place, so one you won early never moves.
  setTrophies(keys, picked) {
    const room = this.rooms.trophyroom;
    if (!room) return;
    room.fill(keys);
    room.pick(picked);
    const {dim} = room.cupMaterial.uniforms, from = dim.value, to = picked >= 0 ? .34 : 1;
    if (this.still) dim.value = to; else if (from !== to) this.run('dim', 500, t => { dim.value = from + (to - from) * shopSmooth(t); });
    this.draw();
  }

  // Where a point on screen lands on a flat sign, from its top left corner, as shares of its width and height.
  signAt(sign, x, y) {
    if (!this.data || this.here !== this.shop || this.motions.has('camera') || !this.width) return null;
    const ray = this.ray ||= new THREE.Raycaster(), n = new THREE.Vector3(...sign.n), mid = new THREE.Vector3(...sign.p);
    ray.setFromCamera({x: x / this.width * 2 - 1, y: 1 - y / this.height * 2}, this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, mid), new THREE.Vector3());
    if (!hit) return null;
    hit.sub(mid);
    const at = {x: hit.dot(new THREE.Vector3(0, 1, 0).cross(n)) / sign.w + .5, y: .5 - hit.y / sign.h};
    return at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1 ? at : null;
  }

  // Pointing at the trophies on this floor.
  cupAt(x, y, floor) {
    const room = this.rooms.trophyroom;
    if (!room || this.here !== room || this.motions.has('camera') || !this.width) return -1;
    const ray = this.ray ||= new THREE.Raycaster();
    ray.setFromCamera({x: x / this.width * 2 - 1, y: 1 - y / this.height * 2}, this.camera);
    return room.hit(ray.ray, floor);
  }

  // Lights the trophy under the pointer and says where its name goes.
  lightCup(i) {
    const room = this.rooms.trophyroom;
    if (!room || !(i >= 0)) { if (room?.over >= 0) { room.light(-1); this.draw(); } return null; }
    if (room.over !== i) { room.light(i); this.draw(); }
    const {p, h} = room.spotOf(i), at = new THREE.Vector3(p[0], p[1] + h, p[2]).project(this.camera);
    return {x: (at.x + 1) / 2 * this.width, y: (1 - at.y) / 2 * this.height};
  }

  // The trophy you pick turns once to face you.
  showCup() {
    const {star, rest} = this.rooms.trophyroom || {};
    if (!star || this.still) return;
    this.run('cup', 1100, t => { star.rotation.y = rest - (1 - t) ** 3 * 2.6; });
  }

  // ── Turning what you picked ──────────────────────────────
  // kind is 'car' with a bay, 'guest' for the retired car on show, or 'show' with a trophy in its own room. Nothing is held without one.
  hold(kind, i) {
    if (kind === (this.held?.kind || null) && i === this.held?.i) return;
    this.rest();
    this.held = kind && i >= 0 ? {kind, i, angle: 0, tilt: 0} : null;
    if (this.held) this.poseHeld(this.held);
  }

  poseHeld({kind, i, angle}) {
    if (kind === 'show') return this.rooms.showroom?.face(angle);
    const car = kind === 'guest' ? this.guest : this.cars[i];
    if (!car) return;
    car.rig.rotation.y = Math.PI + angle;
    if (angle) this.wholeMirror(car);
  }

  turn(by, tilt = 0) {
    if (!this.held) return;
    this.stop('rest');
    this.held.angle += by;
    // In its own room you can also look from above or below.
    if (this.held.kind === 'show') this.held.tilt = clamp(this.held.tilt + tilt, -.22, 1.15);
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
    const {held, near = 0} = this, angle = held ? Math.atan2(Math.sin(held.angle), Math.cos(held.angle)) : 0, tilt = held?.tilt || 0;
    if (!near && !angle && !tilt) return;
    const step = t => { const k = 1 - shopSmooth(t); this.near = near * k; if (held) { held.angle = angle * k; held.tilt = tilt * k; this.poseHeld(held); } };
    if (this.still) { step(1); this.draw(); } else this.run('rest', 420, step);
  }

  // Only High shows a car's reflection in the floor, so only High makes one.
  mirrorsOn() { for (const car of [...this.cars, ...this.guest ? [this.guest] : []]) this.mirrorFor(car); }

  mirrorFor(car) {
    const on = this.quality === 'high';
    if (on && !car.mirror) {
      car.rig.updateMatrixWorld(true);
      car.rig.add(car.mirror = this.mirrorOf(car.body));
      car.whole = car.mirror.geometry.userData.whole;
      if (car.turned) this.wholeMirror(car);
    }
    if (car.mirror) car.mirror.visible = on;
  }

  wholeMirror(car) {
    car.turned = true;
    if (car.whole) { car.mirror.geometry.setIndex(car.whole); car.whole = null; }
  }

  dropCar(car, engine = this.engine) {
    car.rig.parent?.remove(car.rig);
    car.body.traverse(m => { if (m.isMesh && !Object.values(engine.M).includes(m.material)) { m.material.dispose(); if (m.material.userData.dress) m.geometry.dispose(); } });
    for (const m of [car.shade, car.mirror]) if (m) { m.geometry.dispose(); m.material.dispose(); }
  }

  dropEngine(engine = this.engine) {
    if (!engine) return;
    for (const {G} of Object.values(engine.bodies || {main: engine})) for (const g of [...Object.values(G.parts), ...Object.values(G.playoff || {}), ...Object.values(G).flat()]) g?.dispose?.();
    for (const m of Object.values(engine.M)) m.dispose();
    if (engine === this.engine) this.engine = null;
  }

  clearShop() {
    if (!this.shop) return;
    this.dropGuest();
    for (const car of this.cars) this.dropCar(car);
    this.cars = [];
    this.fleet = null;
    this.dropGhost();
    this.dropEngine();
    this.shop.dispose();
    this.rooms.shop = null;
  }

  // Paint one kind of sign. draw(context, cell, width, height) runs once per cell.
  print(kind, width, height, draw) {
    const sheet = this.shop.prints[kind];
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
    if (this.here === this.shop) mid.lerp(open, clamp((span - 2.5) / 6, 0, .8));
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

  // Moves to a view in any room. You walk into the trophy room through its door;
  // every other change of room is a short dip to black.
  travel(where, view, {instant = false} = {}) {
    const room = this.rooms[where];
    this.stop('dip', true);
    if (instant || this.still) { this.enter(room); this.stop('camera'); this.place(view); return this.draw(); }
    if (room === this.here) return room.parted ? this.stroll(view) : this.go(view);
    if (this.here === this.shop && where === 'trophyroom') return this.walkIn(view);
    const left = this.here === this.rooms.trophyroom, {p} = this.data.anchors.arch[0], back = view.eye.map((v, i) => v + (v - view.at[i]) * .16);
    this.run('dip', 340, t => {
      this.canvas.style.opacity = Math.abs(1 - 2 * t);
      if (t < .5 || this.here === room) return;
      this.enter(room);
      // Out of the trophy room means out of its door. The booth opens a step further back.
      this.place(left && where === 'shop' ? {...view, eye: [p[0] + .4, 1.62, p[2]], at: [p[0] + 5, 1.4, p[2] - 1.5]} : {...view, eye: back});
      this.go(view);
    }, () => { this.canvas.style.opacity = ''; });
  }

  enter(room) {
    this.portal = false;
    if (this.here === room) return;
    this.here = room;
    this.dress();
  }

  // The shop and the trophy room share one doorway: its sill is the trophy room's zero point.
  walkIn(view) {
    const {p} = this.data.anchors.arch[0], {eye, at} = this.pose, over = v => v.set(p[2] - v.z, v.y, v.x - p[0]);
    over(eye);
    over(at);
    this.enter(this.rooms.trophyroom);
    this.portal = true;
    const path = [eye.clone(), new THREE.Vector3(0, 1.62, 2.1), new THREE.Vector3(0, 1.62, .1)];
    const heads = [{i: 0, ...this.heading(this.pose)}, {i: 1, yaw: 0, pitch: -.02}, {i: 2, yaw: 0, pitch: -.05}];
    if (view.floor) path.push(...this.stairwell(0, view));
    path.push(new THREE.Vector3(...view.eye));
    this.follow(path, heads, view, 1700 + view.floor * 320);
  }

  // Around the trophy room. Another floor is reached down the middle of the stairs.
  stroll(view) {
    const {floor: deep, center: [, cz]} = this.here.data.plan, eye = this.pose.eye.clone(), to = new THREE.Vector3(...view.eye), path = [eye];
    const floor = Math.max(0, Math.ceil(-eye.y / deep)), polar = p => ({a: Math.atan2(p.x, cz - p.z), r: Math.hypot(p.x, p.z - cz)}), from = polar(eye), end = polar(to);
    if (eye.distanceTo(to) < .01 && this.pose.at.distanceTo(new THREE.Vector3(...view.at)) < .01) { this.stop('camera'); this.place(view); return this.draw(); }
    if (floor !== view.floor) path.push(...this.stairwell(floor, view, from));
    else if (floor && from.r > 1) {
      // Below the top floor the stairs fill the middle, so the camera keeps to the shelves.
      const steps = Math.round(Math.abs(end.a - from.a) / .5);
      for (let i = 1; i < steps; i++) {
        const k = i / steps, a = from.a + (end.a - from.a) * k, r = Math.max(2.2, from.r + (end.r - from.r) * k);
        path.push(new THREE.Vector3(r * Math.sin(a), eye.y + (to.y - eye.y) * k, cz - r * Math.cos(a)));
      }
    } else path.push(eye.clone().lerp(to, .5).setY(Math.max(eye.y, to.y, 1.65 - floor * deep)));
    path.push(to);
    const long = path.slice(1).reduce((sum, p, i) => sum + p.distanceTo(path[i]), 0);
    this.follow(path, [{i: 0, ...this.heading(this.pose)}], view, Math.min(2600, 620 + long * 130));
  }

  // Points down the open middle, stepping on and off where the treads are above your head.
  stairwell(floor, view, from) {
    const {floor: deep, center: [, cz]} = this.here.data.plan, angle = p => Math.atan2(p[0], cz - p[2]);
    const step = (level, a) => { const at = level ? clamp(a, .1, 3.1) : a; return new THREE.Vector3(2.1 * Math.sin(at), 1.65 - level * deep, cz - 2.1 * Math.cos(at)); };
    const down = [new THREE.Vector3(0, 1.5 - floor * deep, cz), new THREE.Vector3(0, 1.7 - view.floor * deep, cz), step(view.floor, angle(view.eye))];
    return from ? from.r < 1 ? down.slice(1) : [step(floor, from.a), ...down] : down;
  }

  heading({eye, at}) {
    const v = at.clone().sub(eye).normalize();
    return {yaw: Math.atan2(v.x, -v.z), pitch: Math.asin(clamp(v.y, -1, 1))};
  }

  // Glides along a path. heads says which way to look at some of its points; the view decides the last.
  follow(path, heads, view, time) {
    const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal'), marks = path.map((p, i) => i ? p.distanceTo(path[i - 1]) : 0);
    marks.forEach((d, i) => { if (i) marks[i] += marks[i - 1]; });
    const from = {...this.pose}, to = {fov: view.fov || 40, shift: view.shift ?? .16, rise: view.rise || 0};
    heads.push({i: path.length - 1, ...this.heading({eye: new THREE.Vector3(...view.eye), at: new THREE.Vector3(...view.at)})});
    heads.forEach((head, i) => { head.k = marks[head.i] / marks.at(-1); if (i) head.yaw = heads[i - 1].yaw + Math.atan2(Math.sin(head.yaw - heads[i - 1].yaw), Math.cos(head.yaw - heads[i - 1].yaw)); });
    this.run('camera', time, t => {
      const k = shopSmooth(t), i = Math.max(1, heads.findIndex(head => head.k >= k)), a = heads[i - 1], b = heads[i], part = shopSmooth((k - a.k) / Math.max(.001, b.k - a.k));
      const yaw = a.yaw + (b.yaw - a.yaw) * part, pitch = a.pitch + (b.pitch - a.pitch) * part, {eye, at} = this.pose;
      curve.getPointAt(k, eye);
      at.set(eye.x + Math.sin(yaw) * Math.cos(pitch), eye.y + Math.sin(pitch), eye.z - Math.cos(yaw) * Math.cos(pitch));
      for (const key of ['fov', 'shift', 'rise']) this.pose[key] = from[key] + (to[key] - from[key]) * k;
    }, () => this.place(view));
  }

  // A move runs on the frames it is shown in, not on the clock. A computer that stops for a moment (new graphics to get
  // ready, another app) carries on from where it was, rather than jumping ahead to wherever the move would be by now.
  run(name, time, step, done) {
    this.motions.set(name, {spent: 0, last: 0, time, step, done});
    this.draw();
  }

  stop(name, finish = false) {
    const motion = this.motions.get(name);
    if (!motion) return;
    this.motions.delete(name);
    if (finish) { try { motion.step(1); } catch (error) { console.warn(error); } motion.done?.(); }
  }

  finish() { for (const name of [...this.motions.keys()]) this.stop(name, true); this.draw(); }

  draw() {
    if (this.frame || this.lost) return;
    this.frame = requestAnimationFrame(now => {
      this.frame = 0;
      for (const [name, motion] of [...this.motions]) {
        if (motion.last) motion.spent += clamp(now - motion.last, 0, 100);
        motion.last = now;
        const t = clamp(motion.spent / motion.time, 0, 1);
        // A move that fails is over, so it can neither stop the picture nor hold up what comes after it.
        let failed = false;
        try { motion.step(t); } catch (error) { failed = true; console.warn(error); }
        if ((failed || t === 1) && this.motions.get(name) === motion) { this.motions.delete(name); motion.done?.(); }
      }
      if (this.lost) return;
      const P = this.parallax;
      P.x += (P.tx - P.x) * .12;
      P.y += (P.ty - P.y) * .12;
      const drifting = Math.abs(P.tx - P.x) + Math.abs(P.ty - P.y) > .004;
      try { this.paint(); } finally {
        if (this.motions.size) this.measure(now); else this.lastFrame = 0;
        if (this.motions.size || drifting) this.draw();
      }
    });
  }

  // Settles after the next picture is really on the screen. A page nobody is looking at is not waited for.
  async painted(count = 2, wait = 4000) {
    const from = this.frames, until = performance.now() + wait;
    for (this.draw(); this.frames < from + count && !this.lost && !document.hidden && performance.now() < until;) { await new Promise(done => setTimeout(done, 16)); this.draw(); }
  }

  // Lets a camera move that is under way arrive.
  async settle(wait = 2500) {
    const until = performance.now() + wait;
    while (!this.lost && !document.hidden && ['dip', 'camera', 'rest'].some(name => this.motions.has(name)) && performance.now() < until) await new Promise(done => setTimeout(done, 16));
    for (const name of ['dip', 'camera', 'rest']) this.stop(name, true);
  }

  paint() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h || !this.here) return;
    const ratio = Math.min(devicePixelRatio || 1, this.quality === 'high' ? 1.25 : 1) * (this.quality === 'low' && w * h > 700000 ? .85 : 1);
    if (this.width !== w || this.height !== h || this.ratio !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
      Object.assign(this, {width: w, height: h, ratio});
    }
    const {camera, pose, here, shop, renderer} = this;
    renderer.info.reset();
    this.stand(camera, this.held?.tilt && here === this.rooms.showroom ? this.tilted(pose, this.held.tilt) : pose);
    if (here !== shop) here.paint(camera);
    // On the way in, the shop is drawn over the trophy room, which shows through the open door.
    if (here === shop || (this.portal && pose.eye.z > -.02)) {
      if (this.portal) {
        const {p} = this.data.anchors.arch[0], back = v => new THREE.Vector3(v.z + p[0], v.y, p[2] - v.x);
        this.stand(camera, {...pose, eye: back(pose.eye), at: back(pose.at)});
        renderer.autoClear = false;
        renderer.clearDepth();
      }
      shop.beyond.visible = shop.lift.value > .01;
      shop.paint(camera);
      renderer.autoClear = true;
    } else this.portal = false;
    this.frames++;
    this.onFrame?.();
  }

  tilted(pose, tilt) {
    const v = pose.eye.clone().sub(pose.at), flat = Math.hypot(v.x, v.z), up = Math.atan2(v.y, flat) + tilt, r = v.length();
    v.set(v.x / flat * Math.cos(up) * r, Math.sin(up) * r, v.z / flat * Math.cos(up) * r);
    return {...pose, eye: v.add(pose.at)};
  }

  stand(camera, pose) {
    const P = this.parallax;
    this.aim(camera, pose, this.near);
    if (P.x || P.y) {
      camera.translateX(P.x * .16);
      camera.translateY(P.y * .07);
      camera.lookAt(pose.at);
    }
    camera.updateMatrixWorld();
  }

  aim(camera, pose, near = 0) {
    const w = this.container.clientWidth, h = this.container.clientHeight, aspect = w / h, wide = 16 / 9;
    // Narrow screens keep the same width of shop in view instead of cropping the subject.
    const tall = Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)) * (aspect < wide ? Math.min(1.5, (wide / aspect) ** .62) : 1);
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(tall) * 2);
    camera.aspect = aspect;
    camera.setViewOffset(w, h, this.centered ? 0 : -pose.shift * w, -pose.rise * h, w, h);
    camera.position.copy(pose.eye);
    if (near) camera.position.lerp(pose.at, near);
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

  // ── Moments ──────────────────────────────────────────────
  openDoor(amount) {
    const k = shopSmooth(amount);
    this.shop.lift.value = k * (this.data.door.h - .12);
    this.shop.shared.spill.value = k ** .8;
    this.doorLamp.intensity = k * 1.5;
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
    this.shop.shared.front.value.set(front, flicker);
    const share = clamp((front - this.data.size[0]) / (this.data.size[1] - this.data.size[0] + 1.5), 0, 1);
    for (const [lamp, power] of this.shop.lampPower) lamp.intensity = power * share;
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
    this.motions.clear();
    this.leave();
    this.resize.disconnect();
    this.clearShop();
    for (const room of Object.values(this.rooms)) room?.dispose();
    for (const texture of Object.values(this.kit || {})) texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
