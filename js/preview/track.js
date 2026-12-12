// The preview's race look: the time of day and its light, a shine on the cars like the lobby's, floodlights that
// work at dusk and night, cars a little bigger against the track, and five start lights that stop when you pause.
// Only preview pages load this, after the game's race engine; the real game's races are untouched.
(() => {
  const P = Race3DEngine.prototype;
  const SIZE = 1.1;
  // The cars stay this far apart in a pack, so the gaps grow with them.
  R3D.CAR_SEP_X *= SIZE;
  R3D.CAR_SEP_Z *= SIZE;
  R3D.PUSH_Z = R3D.CAR_SEP_Z + 1.9;
  R3D.START_LIGHTS = 5;

  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  // sky: color stops from the horizon up; sun: where it is, its color and strength; fill: sky and ground light;
  // floods: the track lights from each side (0 = off); lamps: how bright the lamp faces glow; exposure is the tone map's.
  const LOOKS = {
    midday: {sky: [[0, '#dce9f0'], [.1, '#b9d4e8'], [.38, '#73a6d8'], [1, '#3b78c0']], fog: '#cfe0ea', haze: .00055,
      sun: {dir: [.32, .78, .5], color: '#fff2de', power: 2.6, disc: .9}, fill: ['#d8e8ff', '#5d6650', 1.0], exposure: .6, floods: 0, lamps: 0},
    sunset: {sky: [[0, '#ffb36b'], [.05, '#f59a6a'], [.14, '#c98a8e'], [.34, '#6d7fae'], [1, '#2b4a7e']], fog: '#e8a77f', haze: .0007,
      sun: {dir: [-.62, .12, .78], color: '#ffad66', power: 2.9, disc: 1.4}, fill: ['#9db0d6', '#5a4334', .7], exposure: .64, floods: 0, lamps: 0},
    dusk: {sky: [[0, '#e9a98a'], [.05, '#c99aa0'], [.14, '#7f93b8'], [.32, '#33527d'], [.62, '#0e1c33'], [1, '#0a1428']], fog: '#8d93ad', haze: .0008,
      sun: {dir: [-.5, .22, .84], color: '#f0d2c0', power: .35, disc: 0}, fill: ['#7f93b8', '#2b2a30', .32], exposure: .62, floods: [.95, .75], lamps: 9},
    night: {sky: [[0, '#1b2333'], [.06, '#121a2a'], [.25, '#080d18'], [1, '#03060c']], fog: '#121826', haze: .0009, stars: 1,
      sun: {dir: [.3, .6, .4], color: '#9fb4dc', power: .12, disc: 0}, fill: ['#3b4a66', '#141416', .16], exposure: .66, floods: [1.05, .85], lamps: 11},
  };
  const lookOf = engine => LOOKS[engine.config?.timeOfDay] || LOOKS.midday;
  const isRace = engine => engine.config && !engine.preview;

  // ── Sky ────────────────────────────────────────────────
  function skyMaterial(look) {
    const stops = [...look.sky];
    while (stops.length < 6) stops.push(stops[stops.length - 1]);
    const sun = new THREE.Vector3(...look.sun.dir).normalize();
    return new THREE.ShaderMaterial({
      uniforms: {at: {value: stops.map(s => s[0])}, tone: {value: stops.map(s => lin(s[1]))}, sunDir: {value: sun}, sunTone: {value: lin(look.sun.color).multiplyScalar(look.sun.disc)}, stars: {value: look.stars || 0}},
      vertexShader: 'varying vec3 direction; void main(){ direction=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }',
      fragmentShader: `uniform float at[6]; uniform vec3 tone[6]; uniform vec3 sunDir; uniform vec3 sunTone; uniform float stars; varying vec3 direction;
        void main(){
          vec3 d=normalize(direction); float h=max(d.y,0.0); vec3 c=tone[0];
          for(int i=1;i<6;i++){ float span=max(at[i]-at[i-1],1e-4); c=mix(c,tone[i],clamp((h-at[i-1])/span,0.0,1.0)); }
          float s=max(dot(d,sunDir),0.0);
          c+=sunTone*(pow(s,900.0)*14.0+pow(s,40.0)*.5+pow(s,6.0)*.16);
          if(stars>0.0){ vec3 cell=floor(d*260.0); float n=fract(sin(dot(cell,vec3(12.9898,78.233,45.164)))*43758.5453); c+=vec3(.75,.8,1.0)*step(.9965,n)*smoothstep(.05,.35,d.y)*stars; }
          gl_FragColor=linearToOutputTexel(vec4(c,1.0));
        }`,
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
    });
  }

  // ── Floodlights ────────────────────────────────────────
  // One pole every grandstand bay on each side, behind the stands, like the menu pictures.
  const POLES = {grassroots: {top: 13, out: 2, bank: .62}, challenger: {top: 31, out: 5, bank: .85}, premier: {top: 46, out: 8, bank: 1}};
  function joined(parts) {
    const position = [], normal = [];
    for (const geometry of parts) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      position.push(...g.attributes.position.array);
      normal.push(...g.attributes.normal.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    return out;
  }
  function glowTexture() {
    const t = r3dTex(128, 128, (c, w) => {
      const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.12, 'rgba(255,250,240,.75)'); g.addColorStop(.4, 'rgba(220,230,255,.18)'); g.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, w);
    });
    return t;
  }

  P._buildFloodlights = function (look) {
    const model = this._grandstandModel, kind = POLES[model.id] || POLES.grassroots, pitch = model.pitch;
    const top = kind.top, x = model.frontX + kind.out, tilt = .55;
    // A head faces the track (-x from the +x side) and leans down toward it.
    const bank = kind.bank, head = new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationZ(tilt))
      .scale(new THREE.Vector3(bank, bank, bank)).setPosition(0, top + 1.6 * bank, 0);
    const frame = new THREE.BoxGeometry(7.6, 3.6, .35).applyMatrix4(head);
    const pole = new THREE.BoxGeometry(.5, top + 1, .5).translate(.5, (top + 1) / 2, 0);
    const faces = [];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) faces.push(new THREE.PlaneGeometry(1.0, .86).translate(-3.2 + k * 1.28, -1.1 + r * 1.1, .2).applyMatrix4(head));
    const reach = Math.ceil(1500 / pitch), count = (2 * reach + 1) * 2, place = [];
    for (let i = -reach; i <= reach; i++) for (const side of [1, -1]) place.push([side, i * pitch + (side < 0 ? pitch / 2 : 0)]);
    const group = new THREE.Group();
    group.name = 'track:floodlights';
    const lit = look.lamps > 0;
    const parts = [
      [joined([frame, pole]), new THREE.MeshLambertMaterial({color: 0x2c3238})],
      [joined(faces), new THREE.MeshBasicMaterial({color: lit ? new THREE.Color(1, .97, .9).multiplyScalar(look.lamps) : new THREE.Color(.55, .57, .6), side: THREE.DoubleSide})],
    ];
    const m = new THREE.Matrix4();
    for (const [geometry, material] of parts) {
      material.userData.linear = true;
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      place.forEach(([side, z], i) => mesh.setMatrixAt(i, m.makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * x, 0, z)));
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      group.add(mesh);
    }
    if (lit) {
      // A soft glow round every lamp bank, so the lights read from far down the track.
      const glow = [], at = new THREE.Vector3();
      for (const [side, z] of place) {
        at.set(0, -.2, .6).applyMatrix4(head);
        glow.push(side * (x + at.x), at.y, z + side * at.z);
      }
      const points = new THREE.BufferGeometry();
      points.setAttribute('position', new THREE.Float32BufferAttribute(glow, 3));
      const halo = new THREE.Points(points, new THREE.PointsMaterial({map: glowTexture(), size: (top * .9 + 10) * (.4 + .6 * bank), sizeAttenuation: true, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, color: new THREE.Color(1, .95, .86).multiplyScalar(look.lamps > 10 ? .9 : .7), toneMapped: false}));
      halo.material.userData.linear = true;
      halo.frustumCulled = false;
      halo.name = 'floodlight glow';
      this._glow = halo;
      group.add(halo);
    }
    this._lightPitch = pitch;
    this.floodGroup = group;
    this.scene.add(group);
  };

  // ── The scene's light ──────────────────────────────────
  const buildEnvironment = P._buildEnvironment;
  P._buildEnvironment = function () {
    buildEnvironment.call(this);
    if (!isRace(this)) return;
    const look = lookOf(this);
    this.look = look;
    const r = this.renderer;
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = look.exposure;
    // The game's sky gives way to one for this time of day.
    this.sky.material.dispose();
    this.sky.material = skyMaterial(look);
    this.sky.name = 'environment:' + (this.config.timeOfDay || 'midday');
    this.scene.background = lin(look.sky[0][1]);
    this.scene.fog.color = lin(look.fog);
    this.scene.fog.density = Math.max(this.scene.fog.density, look.haze);
    const lights = this.scene.children.filter(o => o.isLight);
    const ambient = lights.find(l => l.isAmbientLight), fill = lights.find(l => l.isHemisphereLight), sun = lights.find(l => l.isDirectionalLight);
    ambient.intensity = 0;
    fill.color = lin(look.fill[0]); fill.groundColor = lin(look.fill[1]); fill.intensity = look.fill[2];
    // At dusk and night the floodlights are the key light and cast the shadows; the sun is a faint glow.
    this.keyLight = sun;
    this.keyDir = new THREE.Vector3(...(look.floods ? [.5, .85, .1] : look.sun.dir)).normalize();
    sun.color = look.floods ? lin('#f4f1ea') : lin(look.sun.color);
    sun.intensity = look.floods ? look.floods[0] : look.sun.power;
    this.scene.add(sun.target);
    // The shadow follows the camera, so a car casts one all race, not only near the start.
    const s = sun.shadow;
    Object.assign(s.camera, {left: -70, right: 70, top: 70, bottom: -70, near: 20, far: 600});
    s.camera.updateProjectionMatrix();
    s.bias = -.0004;
    s.normalBias = .03;
    if (look.floods) {
      // The lights on the far side of the track.
      this.backLight = new THREE.DirectionalLight(lin('#dfe6f4'), look.floods[1]);
      this.backDir = new THREE.Vector3(-.5, .85, -.1).normalize();
      this.scene.add(this.backLight, this.backLight.target);
      this.dimSun = new THREE.DirectionalLight(lin(look.sun.color), look.sun.power);
      this.dimSun.position.set(...look.sun.dir);
      this.scene.add(this.dimSun);
    }
    this._buildFloodlights(look);
  };

  // ── Colors as the lobby draws them ────────────────────
  // The lobby works in linear light with sRGB output. Every color and picture in the race is turned over once.
  P._previewLinear = function () {
    const done = new Set();
    this.scene.traverse(o => {
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        if (done.has(m) || m.isShaderMaterial || m.userData.linear) continue;
        done.add(m);
        m.userData.linear = true;
        m.color?.convertSRGBToLinear();
        m.emissive?.convertSRGBToLinear();
        m.specular?.convertSRGBToLinear();
        if (m.map && m.map.encoding !== THREE.sRGBEncoding) { m.map.encoding = THREE.sRGBEncoding; m.map.needsUpdate = true; }
        m.needsUpdate = true;
      }
    });
  };

  // ── Shine ──────────────────────────────────────────────
  // The cars reflect the track around them, like they reflect the room in the lobby. The track is captured once at the
  // start; the reflection is laid on a box the size of the track between the stands, so it slides past as you drive.
  const POLISH = `
#ifdef USE_ENVMAP
  vec3 polishLook = normalize( vWorldPosition - cameraPosition );
  vec3 polishSide = inverseTransformDirection( normal, viewMatrix );
  vec3 polishBounce = reflect( polishLook, polishSide ) + 0.00001;
  vec3 polishReach = max( ( trackMax - vWorldPosition ) / polishBounce, ( trackMin - vWorldPosition ) / polishBounce );
  vec3 polishToward = vWorldPosition + polishBounce * min( min( polishReach.x, polishReach.y ), polishReach.z ) - trackAt;
  float polishEdge = pow( 1.0 - clamp( dot( - polishLook, polishSide ), 0.0, 1.0 ), 4.0 );
  vec3 polishSeen = min( envMapTexelToLinear( textureCube( envMap, polishToward, polishBlur ) ).rgb, vec3( 6.0 ) );
  // The rows of floodlights down both sides of the track, as long bright streaks.
  vec3 polishDir = normalize( polishBounce );
  float polishRise = atan( polishDir.y, abs( polishDir.x ) + 1e-4 ) - lampRow.x;
  polishSeen += lampTone * exp( - polishRise * polishRise / ( lampRow.y * ( 1.0 + polishBlur ) ) ) * smoothstep( .05, .3, abs( polishDir.x ) );
  outgoingLight += polishSeen * ( reflectivity + ( 1.0 - reflectivity ) * polishEdge * polishFresnel );
#endif`;
  P._shine = function () {
    if (this.shineTarget) return this.shineTarget;
    const r = this.renderer, size = this.graphicsMode === 'high' ? 512 : this.lowPower ? 128 : 256;
    const half = r.capabilities.isWebGL2 && r.extensions.has('EXT_color_buffer_float');
    this.shineTarget = new THREE.WebGLCubeRenderTarget(size, {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, encoding: half ? THREE.LinearEncoding : THREE.sRGBEncoding});
    this.shineCamera = new THREE.CubeCamera(1, 4000, this.shineTarget);
    const look = this.look || LOOKS.midday;
    this.around = {trackMin: {value: new THREE.Vector3()}, trackMax: {value: new THREE.Vector3()}, trackAt: {value: new THREE.Vector3()},
      lampRow: {value: new THREE.Vector2(.72, .004)}, lampTone: {value: new THREE.Color(1, .96, .88).multiplyScalar(look.lamps * .35)}};
    return this.shineTarget;
  };
  P._polish = function (material, shine, blur, fresnel = .65) {
    material.envMap = this._shine().texture;
    material.reflectivity = shine;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.around, {polishBlur: {value: blur}, polishFresnel: {value: fresnel}});
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 trackMin;\nuniform vec3 trackMax;\nuniform vec3 trackAt;\nuniform vec2 lampRow;\nuniform vec3 lampTone;\nuniform float polishBlur;\nuniform float polishFresnel;\nvoid main() {')
        .replace('#include <envmap_fragment>', POLISH);
    };
    material.customProgramCacheKey = () => `track polish ${blur} ${fresnel}`;
    material.needsUpdate = true;
  };

  // Where the reflection box, the key light's shadow and the light poles sit, for the camera about to draw.
  P._previewFollow = function (camera) {
    const z = camera.position.z, pitch = this._lightPitch || 60;
    if (this.around) {
      const at = this._shineZ + Math.round((z - this._shineZ) / pitch) * pitch, half = this._grandstandModel?.frontX || 24;
      this.around.trackAt.value.set(0, this._shineY, at);
      this.around.trackMin.value.set(-half, -.02, at - 300);
      this.around.trackMax.value.set(half, 260, at + 300);
    }
    if (this.floodGroup) { this.floodGroup.position.z = Math.floor(z / pitch) * pitch; this.floodGroup.updateMatrixWorld(true); }
    const key = this.keyLight;
    if (key && this.keyDir) {
      // Snap to the shadow map's texel so the shadows do not crawl as the camera moves.
      const step = 140 / key.shadow.mapSize.x, cx = Math.round(camera.position.x / step) * step, cz = Math.round((z + 40) / step) * step;
      key.target.position.set(cx, 0, cz);
      key.position.set(cx + this.keyDir.x * 300, this.keyDir.y * 300, cz + this.keyDir.z * 300);
      key.updateMatrixWorld(); key.target.updateMatrixWorld();
      if (this.backLight) {
        this.backLight.target.position.set(cx, 0, cz);
        this.backLight.position.set(cx + this.backDir.x * 300, this.backDir.y * 300, cz + this.backDir.z * 300);
        this.backLight.updateMatrixWorld(); this.backLight.target.updateMatrixWorld();
      }
    }
  };

  P._captureShine = function () {
    if (!this.shineCamera || !this.scene || this._shineZ != null) return;
    const r = this.renderer, hidden = this.cars.map(c => [c.mesh, c.mesh.visible]), field = this.scene.getObjectByName('field:wheels')?.parent;
    for (const [mesh] of hidden) mesh.visible = false;
    if (field) field.visible = false;
    const glow = this._glow;
    if (glow) glow.visible = false;
    this._shineZ = this.player?.z || 0;
    this._shineY = 2.4;
    this.shineCamera.position.set(0, this._shineY, this._shineZ);
    this.shineCamera.updateMatrixWorld();
    this._previewFollow(this.shineCamera);
    const mapping = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    this.shineCamera.update(r, this.scene);
    r.toneMapping = mapping;
    for (const [mesh, shown] of hidden) mesh.visible = shown;
    if (field) field.visible = true;
    if (glow) glow.visible = true;
  };

  // ── Cars ───────────────────────────────────────────────
  const makeCar = P._makeCar;
  P._makeCar = function (x, z, options) {
    const made = makeCar.call(this, x, z, options);
    if (!isRace(this) || !this.carModel?.preview) return made;
    const group = made.mesh;
    group.scale.setScalar(SIZE);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    made.wallHalfX = (box.max.x - box.min.x) / 2;
    made.wallHalfZ = (box.max.z - box.min.z) / 2;
    made.wallBounds = {minX: box.min.x - x, maxX: box.max.x - x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z - z, maxZ: box.max.z - z};
    if (this.carModel.hull) made.wallHull = this._bigHull ||= this.carModel.hull.map(v => v * SIZE);
    for (const part of group.children) if (part.name === 'paint') {
      part.material.specular.setHex(0x6c7178);
      part.material.shininess = 90;
      this._polish(part.material, .1, .9, 1);
    }
    return made;
  };

  const batch = P._batchRunningGear;
  P._batchRunningGear = function () {
    batch.call(this);
    if (!isRace(this)) return;
    const look = this.look || LOOKS.midday;
    this._polish(this.M.glass, .22, .4, .8);
    this._polish(this.M.metal, .3, 1.1);
    // Lamps glow in the dark; by day the taillights are just red.
    const night = look.floods > 0;
    this.M.headlight.color.setRGB(...(night ? [3.2, 3.2, 3] : [1.15, 1.18, 1.12]));
    this.M.taillight.color.setRGB(...(night ? [1.8, .04, .06] : [.34, .012, .02]));
    for (const m of [this.M.headlight, this.M.taillight]) m.userData.linear = true;
    // A soft sheen on the asphalt picks up the sky and the lights far down the track.
    const road = this.scene.getObjectByName('track:asphalt');
    if (road) {
      const old = road.material;
      road.material = new THREE.MeshPhongMaterial({map: old.map, color: old.color, vertexColors: old.vertexColors, side: old.side, shininess: 12, specular: 0x1a1a1a});
      old.dispose();
      this._polish(road.material, .012, 4, .3);
    }
    this._previewLinear();
    const before = this.scene.onBeforeRender;
    this.scene.onBeforeRender = (renderer, scene, camera, ...rest) => {
      before.call(scene, renderer, scene, camera, ...rest);
      this._previewFollow(camera);
    };
  };

  // The rear-view mirror is drawn already finished, so it is not toned twice.
  const mirrorTarget = P._initMirrorTarget;
  P._initMirrorTarget = function (w, h) {
    mirrorTarget.call(this, w, h);
    if (isRace(this) && this.mirrorQuadMat) { this.mirrorQuadMat.toneMapped = false; this.mirrorQuadMat.needsUpdate = true; }
  };
  // The lamp glow is sized for the full screen, so it would wash out the small mirror.
  const mirror = P._renderMirror;
  P._renderMirror = function (...args) {
    const glow = this._glow;
    if (glow) glow.visible = false;
    try { return mirror.apply(this, args); } finally { if (glow) glow.visible = true; }
  };

  // ── The start ──────────────────────────────────────────
  // The track is captured for the reflections just before the lights.
  for (const name of ['_countdown', '_lanEngineReady']) {
    const start = P[name];
    if (start) P[name] = function (...args) { if (isRace(this)) this._captureShine(); return start.apply(this, args); };
  }
  // The start lights and the green flag wait while the race is paused.
  P._startLater = function (delay, action) { (this._later ||= []).push({left: delay, action}); };
  const loop = P._loop;
  P._loop = function () {
    const now = performance.now(), dt = Math.min(now - (this._laterAt ?? now), 100);
    this._laterAt = now;
    if (this._later?.length && !this.paused) {
      for (const timer of [...this._later]) {
        if ((timer.left -= dt) > 0) continue;
        this._later.splice(this._later.indexOf(timer), 1);
        if (!this.done && !this._disposed) timer.action();
      }
    }
    return loop.call(this);
  };

  // ── The race screen ────────────────────────────────────
  // Plain words and drawn icons in place of the old capitals. The look itself is in preview-race.css.
  const ICONS = {
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>',
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const plain = text => text.charAt(0) + text.slice(1).toLowerCase().replace(/\bdnf\b/g, 'DNF');
  const keys = (list, name) => `<span class="hud-keys">${list.map(key => `<kbd>${key}</kbd>`).join('')}${name}</span>`;
  P._dressHud = function () {
    const hud = document.getElementById('r3d-hud');
    if (!hud) return;
    const hint = document.getElementById('r3d-hint');
    this._dressPause();
    hud.querySelectorAll('.r3d-tele-head, .r3d-map-head').forEach(el => el.remove());
    hud.querySelectorAll('.r3d-data-label').forEach(el => { el.className = 'hud-sr'; el.textContent = plain(el.textContent.trim()); });
    hud.querySelectorAll('.r3d-tele-unit').forEach(el => { el.textContent = 'mph'; });
    hud.querySelectorAll('.r3d-pause-title, .r3d-pause-resume').forEach(el => { el.textContent = plain(el.textContent.trim()); });
    hud.querySelectorAll('.dual-player-label').forEach(el => { el.textContent = el.textContent.split(' · ')[0]; });
    hud.querySelectorAll('.dual-data span').forEach(el => { for (const bit of el.childNodes) if (bit.nodeType === 3) bit.textContent = bit.textContent.replace('MPH', 'mph'); });
    if (hint) hint.innerHTML = this.config.dualPlayer
      ? `<b>Player 1</b>${keys(['A', 'S', 'D'], 'Drive')}${keys(['C'], 'Camera')}<i></i><b>Player 2</b>${keys(['J', 'K', 'L'], 'Drive')}${keys(['N'], 'Camera')}<i></i>${keys(['Esc'], 'Pause')}`
      : `${keys(['A'], 'Steer left')}${keys(['D'], 'Steer right')}${keys(['S'], 'Brake')}${keys(['C'], 'Camera')}`;
  };
  P._dressPause = function () {
    const button = document.getElementById('r3d-pause-btn');
    if (!button) return;
    const [icon, word] = this.lan ? (this._lanMenuOpen ? ['close', 'Close'] : ['menu', 'Menu']) : this.paused ? ['play', 'Resume'] : ['pause', 'Pause'];
    button.innerHTML = `${ICONS[icon]}<span>${word}</span>`;
  };
  const togglePause = P._togglePause;
  P._togglePause = function (...args) {
    const done = togglePause.apply(this, args);
    if (isRace(this)) this._dressPause();
    return done;
  };
  const init = P._init;
  P._init = function (...args) {
    const done = init.apply(this, args);
    if (isRace(this)) this._dressHud();
    return done;
  };

  const destroy = P.destroy;
  P.destroy = function () {
    this._later = null;
    this.shineTarget?.dispose();
    this.shineTarget = null;
    return destroy.call(this);
  };
})();
