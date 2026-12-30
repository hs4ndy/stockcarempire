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
  // mirror: how much brighter the mirror is. With a low sun ahead, all it sees is the side in the shade.
  const LOOKS = {
    midday: {sky: [[0, '#dce9f0'], [.1, '#b9d4e8'], [.38, '#73a6d8'], [1, '#3b78c0']], fog: '#cfe0ea', haze: .00055,
      sun: {dir: [.32, .78, .5], color: '#fff2de', power: 2.6, disc: .9}, fill: ['#d8e8ff', '#5d6650', 1.0], exposure: .6, floods: 0, lamps: 0},
    sunset: {sky: [[0, '#ffb36b'], [.05, '#f59a6a'], [.14, '#c98a8e'], [.34, '#6d7fae'], [1, '#2b4a7e']], fog: '#e8a77f', haze: .0007,
      sun: {dir: [-.62, .12, .78], color: '#ffad66', power: 2.9, disc: 1.4}, fill: ['#9db0d6', '#5a4334', .7], exposure: .64, mirror: 2.6, floods: 0, lamps: 0},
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
  // Light towers stand behind the stands on each side and rise clear of their roofs.
  // gap: how far behind the back of the stand; clear: how far above its top; bank: the lamp head's size; every: bays between towers.
  const POLES = {grassroots: {gap: 3, clear: 9, bank: .72, every: 1}, challenger: {gap: 4, clear: 15, bank: 1.15, every: 1}, premier: {gap: 6, clear: 22, bank: 1.7, every: 2}};
  // How deep and tall a stand is, and where the front edge of its roof is, read from the stand itself.
  function standSize(model) {
    if (model.size) return model.size;
    let deep = 0, tall = 0;
    for (const part of Object.values(model.parts)) for (let i = 0; i < part.position.length; i += 3) { deep = Math.max(deep, part.position[i]); tall = Math.max(tall, part.position[i + 1]); }
    const steel = model.parts.steel?.position || [], roof = [];
    for (let i = 0; i < steel.length; i += 3) if (steel[i + 1] > tall - 6) roof.push([steel[i], steel[i + 1]]);
    const front = roof.length ? Math.min(...roof.map(v => v[0])) : 0;
    const under = roof.length ? Math.min(...roof.filter(v => v[0] < front + .5).map(v => v[1])) : 0;
    // Each deck ends in a row of suites; lamps hang from the lip above them and light the seats in front.
    const trim = model.parts.trim?.position || [], lips = [], rows = [];
    for (let i = 0; i < trim.length; i += 3) if (trim[i] > 2) lips.push([trim[i], trim[i + 1]]);
    lips.sort((a, b) => a[1] - b[1]);
    let group = [];
    for (const v of [...lips, [0, 1e9]]) {
      if (group.length && v[1] - group[group.length - 1][1] > 2.5) {
        const top = group[group.length - 1][1];
        if (top < tall - 4) rows.push({front: Math.min(...group.filter(g => g[1] > top - 1.5).map(g => g[0])) - .3, under: top - .5});
        group = [];
      }
      group.push(v);
    }
    if (front > 2) rows.push({front: front + 1.1, under: under - .45});
    return model.size = {deep, tall, roof: front > 2 ? {front, under} : null, rows};
  }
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
    const model = this._grandstandModel, kind = POLES[model.id] || POLES.grassroots, size = standSize(model), span = model.pitch * kind.every;
    // Tall enough that a driver sees the lamps over the roof, not just their glow.
    const x = model.frontX + size.deep + kind.gap, edge = size.roof ? model.frontX + size.roof.front : model.frontX + size.deep;
    const top = Math.max(size.tall + kind.clear, 3 + (size.tall - 3) / (edge - 5) * (x - 5) + 6 * kind.bank), tilt = Math.atan2(top, x) * .9;
    // A head faces the track (-x from the +x side) and leans down toward it.
    const bank = kind.bank, head = new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationZ(tilt))
      .scale(new THREE.Vector3(bank, bank, bank)).setPosition(0, top + 1.6 * bank, 0);
    const frame = new THREE.BoxGeometry(7.6, 3.6, .35).applyMatrix4(head);
    // A lattice tower: thicker for the taller ones.
    const thick = .45 + top / 110;
    const pole = new THREE.BoxGeometry(thick, top + 1, thick).translate(.5, (top + 1) / 2, 0);
    const faces = [];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) faces.push(new THREE.PlaneGeometry(1.0, .86).translate(-3.2 + k * 1.28, -1.1 + r * 1.1, .2).applyMatrix4(head));
    // Halfway along a stand, where its back wall is plain.
    const reach = Math.ceil(1500 / span), count = (2 * reach + 1) * 2, place = [], middle = SC_GRANDSTANDS.moduleLength / 2;
    for (let i = -reach; i <= reach; i++) for (const side of [1, -1]) place.push([side, i * span + middle]);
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
    if (size.roof) this._buildCanopyLights(look, group, size);
    this._lightPitch = span;
    this.floodGroup = group;
    this.scene.add(group);
  };

  // ── Grandstand lights ──────────────────────────────────
  // Rows of lamps under the roof's front edge and under each deck's suites light the seats below them, at Challenger
  // and Premier tracks. They light the stands only: the stands' own material adds their light, so the track and cars
  // are untouched. A row is x: out from the front of the stand, y: height, z: reach.
  const CANOPY = `
#include <lights_lambert_vertex>
{
  vec4 canopyAt = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  canopyAt = instanceMatrix * canopyAt;
  #endif
  canopyAt = modelMatrix * canopyAt;
  vec3 canopySide = normalize( inverseTransformDirection( transformedNormal, viewMatrix ) );
  float canopyDepth = abs( canopyAt.x ) - canopyFront, canopyFace = 0.0, canopyBack = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    vec3 row = canopyRows[ i ];
    if ( row.z <= 0.0 ) continue;
    vec2 to = vec2( row.x - canopyDepth, row.y - canopyAt.y );
    float far = length( to ) + .001;
    vec3 toward = vec3( sign( canopyAt.x ) * to.x, to.y, 0.0 ) / far;
    float gets = smoothstep( -.15, .45, to.y / far ) / ( 1.0 + far * far / ( row.z * row.z ) );
    canopyFace += max( dot( canopySide, toward ), 0.0 ) * gets;
    canopyBack += max( - dot( canopySide, toward ), 0.0 ) * gets;
  }
  vIndirectFront += canopyTone * canopyFace;
  #ifdef DOUBLE_SIDED
  vIndirectBack += canopyTone * canopyBack;
  #endif
}`;
  P._buildCanopyLights = function (look, group, size) {
    const model = this._grandstandModel, rows = size.rows.slice(-4), lit = look.lamps > 0;
    // Each bay holds a lamp every five meters along each row.
    const lamps = [], housings = [];
    for (const at of rows) for (let z = 3; z < SC_GRANDSTANDS.moduleLength; z += 5) {
      housings.push(new THREE.BoxGeometry(1.1, .35, 1.4).translate(at.front, at.under + .18, z));
      lamps.push(new THREE.PlaneGeometry(.8, 1.1).rotateX(Math.PI / 2).translate(at.front, at.under - .01, z));
    }
    const reach = Math.ceil(900 / model.pitch), count = (2 * reach + 1) * 2, m = new THREE.Matrix4();
    for (const [geometry, material] of [[joined(housings), new THREE.MeshLambertMaterial({color: 0x23272b})],
      [joined(lamps), new THREE.MeshBasicMaterial({color: lit ? new THREE.Color(1, .96, .88).multiplyScalar(look.lamps * .8) : new THREE.Color(.5, .52, .55)})]]) {
      material.userData.linear = true;
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      let i = 0;
      // The same places as the stands: both sides of every bay.
      for (let k = -reach; k <= reach; k++) for (const side of [1, -1]) {
        m.makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * model.frontX, 0, k * model.pitch + (side < 0 ? SC_GRANDSTANDS.moduleLength : 0));
        mesh.setMatrixAt(i++, m);
      }
      mesh.frustumCulled = false;
      mesh.name = 'grandstand lights';
      group.add(mesh);
    }
    if (!lit) return;
    const tone = this._standLight = new THREE.Color(1, .94, .84).multiplyScalar(look.lamps * .7);
    // A row lights the deck below it, down to the row under it.
    const lines = rows.map((row, i) => new THREE.Vector3(row.front, row.under, Math.max(8, (row.under - (rows[i - 1]?.under ?? 0)) * 1.1)));
    while (lines.length < 4) lines.push(new THREE.Vector3());
    const done = new Set();
    this.grandstandGroup.traverse(o => {
      const material = o.material;
      if (!o.isMesh || !material || done.has(material)) return;
      done.add(material);
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, {canopyRows: {value: lines}, canopyTone: {value: tone}, canopyFront: {value: model.frontX}});
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform vec3 canopyRows[ 4 ];\nuniform vec3 canopyTone;\nuniform float canopyFront;\nvoid main() {')
          .replace('#include <lights_lambert_vertex>', CANOPY);
      };
      material.customProgramCacheKey = () => 'grandstand lights';
      material.needsUpdate = true;
    });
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
  // One stretch of stands fades into the next, and what is far off, the sky and the sun, never slides: with a jump from
  // stretch to stretch, a low sun flashed on the paint each time.
  const POLISH = `
#ifdef USE_ENVMAP
  vec3 polishLook = normalize( vWorldPosition - cameraPosition );
  vec3 polishSide = inverseTransformDirection( normal, viewMatrix );
  vec3 polishBounce = reflect( polishLook, polishSide ) + 0.00001;
  vec3 polishFrom = vec3( vWorldPosition.xy, 0.0 );
  vec3 polishReach = max( ( trackMax - polishFrom ) / polishBounce, ( trackMin - polishFrom ) / polishBounce );
  float polishFar = min( min( polishReach.x, polishReach.y ), polishReach.z );
  float polishPast = fract( ( vWorldPosition.z - trackAt.z ) / trackPitch ), polishNear = trackPitch * ( 1.0 - smoothstep( 40.0, 160.0, polishFar ) );
  vec3 polishToward = polishFrom + polishBounce * polishFar - vec3( trackAt.xy, 0.0 );
  float polishEdge = pow( 1.0 - clamp( dot( - polishLook, polishSide ), 0.0, 1.0 ), 4.0 );
  vec3 polishSeen = mix( min( envMapTexelToLinear( textureCube( envMap, polishToward + vec3( 0.0, 0.0, polishPast * polishNear ), polishBlur ) ).rgb, vec3( 6.0 ) ),
    min( envMapTexelToLinear( textureCube( envMap, polishToward + vec3( 0.0, 0.0, ( polishPast - 1.0 ) * polishNear ), polishBlur ) ).rgb, vec3( 6.0 ) ), polishPast );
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
    this.around = {trackMin: {value: new THREE.Vector3()}, trackMax: {value: new THREE.Vector3()}, trackAt: {value: new THREE.Vector3()}, trackPitch: {value: 60},
      lampRow: {value: new THREE.Vector2(.72, .004)}, lampTone: {value: new THREE.Color(1, .96, .88).multiplyScalar(look.lamps * .35)}};
    return this.shineTarget;
  };
  P._polish = function (material, shine, blur, fresnel = .65) {
    material.envMap = this._shine().texture;
    material.reflectivity = shine;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.around, {polishBlur: {value: blur}, polishFresnel: {value: fresnel}});
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 trackMin;\nuniform vec3 trackMax;\nuniform vec3 trackAt;\nuniform float trackPitch;\nuniform vec2 lampRow;\nuniform vec3 lampTone;\nuniform float polishBlur;\nuniform float polishFresnel;\nvoid main() {')
        .replace('#include <envmap_fragment>', POLISH);
    };
    material.customProgramCacheKey = () => `track polish ${blur} ${fresnel}`;
    material.needsUpdate = true;
  };

  // Where the key light's shadow and the light poles sit, for the camera about to draw.
  P._previewFollow = function (camera) {
    const z = camera.position.z, pitch = this._lightPitch || 60;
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
    // Low graphics reflects the plain stands and leaves the fence posts and lamps out, where they would be a dot wide.
    const small = this.lowPower ? [this.floodGroup, ...this.trackGroup.children.filter(m => /steel|absorber|paint|fence/.test(m.name)), this.finishGroup].filter(o => o?.visible) : [];
    for (const o of small) o.visible = false;
    this._shineZ = this.player?.z || 0;
    this._shineY = 2.4;
    this.shineCamera.position.set(0, this._shineY, this._shineZ);
    this.shineCamera.updateMatrixWorld();
    this._previewFollow(this.shineCamera);
    const {trackAt, trackMin, trackMax, trackPitch} = this.around, half = this._grandstandModel?.frontX || 24;
    trackAt.value.set(0, this._shineY, this._shineZ);
    trackMin.value.set(-half, -.02, -300);
    trackMax.value.set(half, 260, 300);
    trackPitch.value = this._grandstandModel?.pitch || 60;
    const mapping = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    this.shineCamera.update(r, this.scene);
    r.toneMapping = mapping;
    for (const [mesh, shown] of hidden) mesh.visible = shown;
    if (field) field.visible = true;
    for (const o of small) o.visible = true;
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
    if (made.body.carModel.hull) made.wallHull = made.body.hull ||= made.body.carModel.hull.map(v => v * SIZE);
    for (const part of group.children) if (part.name === 'paint') {
      part.material.specular.setHex(0x6c7178);
      part.material.shininess = 90;
      this._polish(part.material, .08, 1, .6);
    }
    return made;
  };

  const batch = P._batchRunningGear;
  P._batchRunningGear = function () {
    batch.call(this);
    if (!isRace(this)) return;
    const look = this.look || LOOKS.midday;
    this._polish(this.M.glass, .2, .4, .7);
    this._polish(this.M.metal, .18, 1.4, .4);
    if (this.M.rims) { this._polish(this.M.rims, 0, 1, .6); this.M.rims.userData.dress(); }
    // Lamps glow in the dark; by day the taillights are just red.
    const night = look.floods > 0;
    this.M.headlight.color.setRGB(...(night ? [3.2, 3.2, 3] : [1.15, 1.18, 1.12]));
    this.M.taillight.color.setRGB(...(night ? [1.8, .04, .06] : [.34, .012, .02]));
    for (const m of [this.M.headlight, this.M.taillight]) m.userData.linear = true;
    // The asphalt stays matte, like the real thing; only the cars shine.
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
    // Kept in the screen's own colors, so the mirror and the main view share one set of shaders. Without alpha, or
    // the graphics chip would turn the colors over once more by itself.
    if (isRace(this) && this.graphicsMode !== 'high') Object.assign(this.mirrorRT.texture, {format: THREE.RGBFormat, encoding: THREE.sRGBEncoding});
    if (isRace(this) && this.mirrorQuadMat) { this.mirrorQuadMat.toneMapped = false; this.mirrorQuadMat.needsUpdate = true; }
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
    // Split Screen: each half mirrors the other, with its own leaderboard on its outer side.
    // Both players' progress shares one meter in the middle, Player 1 on top.
    if (this.config.dualPlayer) {
      const second = document.getElementById('dual-view-2');
      if (second && !document.getElementById('dual-order-2')) second.querySelector('.dual-mirror')?.insertAdjacentHTML('afterend', '<div class="r3d-order dual-order" id="dual-order-2"></div>');
    }
    if (hint) hint.innerHTML = this.config.dualPlayer
      ? `<b>Player 1</b>${keys(['A', 'S', 'D'], 'Drive')}${keys(['C'], 'Camera')}<i></i><b>Player 2</b>${keys(['J', 'K', 'L'], 'Drive')}${keys(['N'], 'Camera')}<i></i>${keys(['Esc'], 'Pause')}`
      : `${keys(['A'], 'Steer left')}${keys(['D'], 'Steer right')}${keys(['S'], 'Brake')}${keys(['C'], 'Camera')}`;
  };
  // Drivers still in the Premier playoffs are green on the leaderboard (js/preview/playoffs.js).
  const order = P._updateOrder;
  P._updateOrder = function (...args) {
    order.apply(this, args);
    if (!this.config?.playoffs?.size) return;
    const green = new Set(this.cars.filter(c => c.inPlayoffs).map(c => `#${c.number}`));
    for (const row of document.querySelectorAll('#r3d-order .r3d-order-row')) if (green.has(row.querySelector('.r3d-order-num')?.textContent)) row.classList.add('is-playoff');
  };
  // Half a screen has no room for the long words.
  const dualHud = P._updateDualHUD;
  P._updateDualHUD = function (...args) {
    const done = dualHud.apply(this, args);
    if (isRace(this)) for (const n of [1, 2]) { const el = document.getElementById(`dual-health-${n}`); if (el?.textContent.startsWith('Vehicle')) el.textContent = el.textContent.replace('Vehicle condition', 'Condition'); }
    return done;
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

  // ── The finish ─────────────────────────────────────────
  // Crossing the line clears your screen and a plate wipes in with where you finished. Nothing stops dead: every car
  // rolls on and slows, still bumping off the others. A winner pulls away from the field, the camera turns round the car
  // and ticker tape falls in its colors. Quick Race and Career have one plate; Split Screen gives each player their own,
  // with Continue between them once both are home; Party shows yours while the others finish.
  const placeOf = n => `${n}${ordinal(n)}`;
  const MEDALS = ['', 'is-silver', 'is-bronze'];

  // What one driver's plate says. The facts are separate pieces so a narrow plate can put them on two lines.
  P._finishPlate = function (car, pos, end = '') {
    const practice = !!this.config.practiceTips, win = pos === 1 && !practice, field = this.cars.length;
    const start = (car === this.player && this._startingPos) || this._newsGrid?.[car.entrantId] || null, moved = start ? start - pos : 0;
    const title = practice ? 'Practice complete' : win ? 'Winner' : 'Finished';
    const change = !start ? '' : moved > 0 ? `<em class="up">Up ${moved} ${moved === 1 ? 'place' : 'places'}</em>` : moved < 0 ? `<em class="down">Down ${-moved} ${moved === -1 ? 'place' : 'places'}</em>` : '<span>Held position</span>';
    const facts = [`<span>${placeOf(pos)} of ${field}</span>`, start && `<span>Started ${placeOf(start)}</span>`, change].filter(Boolean).join('<i></i>');
    const who = this.player2 ? `<b class="fin-who">Player ${car === this.player2 ? 2 : 1}</b>` : '';
    return `<section class="fin${win ? ' is-win' : practice ? '' : ' ' + (MEDALS[pos - 1] || '')}" aria-label="${title}">
      <div class="fin-flag" aria-hidden="true"></div>
      <div class="fin-body">
        ${win ? '' : `<p class="fin-place" aria-hidden="true"><b>${pos}</b><span>${ordinal(pos)}</span></p>`}
        <div class="fin-words">${who}<h2 class="fin-title">${title}</h2><p class="fin-line">${facts}</p></div>
        ${end}
      </div>
    </section>`;
  };

  // A driver has taken the flag: from here their car coasts, and a winner's gets its celebration in every mode. It plays
  // even where the computer asks for less motion (school computers often have that on), since it is the race's big moment.
  P._tookFlag = function (car, pos) {
    car._after = {at: performance.now(), win: pos === 1 && !this.config.practiceTips};
    if (car._after.win) { car._after.party = true; this._tickerTape(car); }
  };
  const goButton = (pos, word) => `<button type="button" class="fin-go" onclick="window._r3dFinish(${pos})">${word}</button>`;
  const container = () => document.getElementById('race-3d-container');

  const showFinish = P._showFinish;
  P._showFinish = function (pos) {
    const el = document.getElementById('r3d-finish');
    if (!isRace(this) || !el || this.lan || this.player2) return showFinish.call(this, pos);
    el.innerHTML = this._finishPlate(this.player, pos, goButton(pos, this.config.qualifyAI ? 'Next' : 'Continue'));
    el.classList.add('is-plate');
    el.style.display = 'flex';
    container()?.classList.add('is-done');
    el.querySelector('.fin-go').focus({preventScroll: true});
    this._afterFinish = {t: 0};
    this._tookFlag(this.player, pos);
  };

  // Split Screen: each player's plate goes up in their own half as they finish; Continue comes once both are home.
  const checkFinish = P._checkFinish;
  P._checkFinish = function () {
    if (!isRace(this) || !this.player2) return checkFinish.call(this);
    const was = [this.player.finished, this.player2.finished];
    checkFinish.call(this);
    [this.player, this.player2].forEach((car, i) => {
      if (was[i] || !car.finished) return;
      const pos = this.finishOrder.indexOf(car) + 1, view = document.getElementById(`dual-view-${i + 1}`);
      this._tookFlag(car, pos);
      view?.classList.add('is-done');
      view?.insertAdjacentHTML('beforeend', `<div class="fin-spot">${this._finishPlate(car, pos)}</div>`);
    });
    if (this.done && !this._afterFinish) {
      const el = document.getElementById('r3d-finish');
      el.innerHTML = goButton(this.finishOrder.indexOf(this.player) + 1, 'Continue');
      el.classList.add('is-plate', 'is-pair');
      container()?.classList.add('is-done');
      el.querySelector('.fin-go').focus({preventScroll: true});
      this._afterFinish = {t: 0};
    }
  };

  // Party: your plate with Next, which takes you back to the lobby whenever you like. The race runs on, so a winner
  // celebrates for as long as they like; the results go out as soon as every driver is home.
  const WAIT = '<p class="fin-wait" id="r3d-lan-wait" role="status">Waiting for everyone</p>';
  const lanPanel = P._lanFinishPanel;
  P._lanFinishPanel = function (pos) {
    const el = document.getElementById('r3d-finish');
    if (!isRace(this) || !el) return lanPanel.call(this, pos);
    el.innerHTML = this._finishPlate(this.player, pos, this.lan?.onNext ? '<button type="button" class="fin-go" data-next>Next</button>' : WAIT);
    el.classList.add('is-plate');
    el.style.display = 'flex';
    container()?.classList.add('is-done');
    const next = el.querySelector('[data-next]');
    next?.addEventListener('click', () => { next.disabled = true; this.lan.onNext(); }, {once: true});
    next?.focus({preventScroll: true});
    this._tookFlag(this.player, pos);
  };
  // The finish photo, in the colors of the race. It is drawn the way a mirror is, so no new shaders are made for it at
  // the line. Party's is for the wall in the lobby: as wide as that wall, and closer to the winner.
  P._captureFinishPhoto = function (leader) {
    const r = this.renderer;
    if (!r || !this.scene || this._finishPhotoAttempted || r.getContext().isContextLost()) return;
    this._finishPhotoAttempted = true;
    const wall = !!this.config?.onPhoto, width = wall && this.graphicsMode !== 'high' ? 768 : 1024, height = Math.round(width * (wall ? 448 / 1024 : 9 / 16)), line = this.raceLength || R3D.TRACK_LEN, side = (this.trackHalfWidth ?? R3D.HALF_W) - 1;
    const target = new THREE.WebGLRenderTarget(width, height, {format: THREE.RGBFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false});
    target.texture.encoding = THREE.sRGBEncoding;
    const camera = new THREE.PerspectiveCamera(wall ? 30 : 48, width / height, .5, 2200);
    camera.position.set(side, wall ? 4.6 : 7, line + (wall ? 21 : 24));
    camera.lookAt(wall ? leader.x * .7 : 0, wall ? -.4 : .9, line - (wall ? 3 : 7));
    const player = this.player, was = {target: r.getRenderTarget(), viewport: r.getViewport(new THREE.Vector4()), scissor: r.getScissor(new THREE.Vector4()), test: r.getScissorTest(), clear: r.autoClear, shadows: r.shadowMap.autoUpdate};
    const places = this.cars.map(c => c.mesh.position.clone());
    try {
      this.player = {z: line};
      this._positionTrack();
      this._positionGrandstands();
      this.cars.forEach(c => c.mesh.position.set(c.x, 0, c.z));
      r.setScissorTest(false);
      r.setRenderTarget(target);
      r.autoClear = true;
      r.shadowMap.autoUpdate = false;
      r.clear(true, true, true);
      r.render(this.scene, camera);
      const gl = r.getContext(), pixels = new Uint8Array(width * height * 4), canvas = Object.assign(document.createElement('canvas'), {width, height}), ctx = canvas.getContext('2d'), frame = ctx.createImageData(width, height);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let seen = false;
      for (let i = 0; i < pixels.length && !seen; i += 400) seen = !!(pixels[i] || pixels[i + 1] || pixels[i + 2]);
      if (!seen) throw new Error('The graphics driver returned an empty finish frame.');
      for (let y = 0; y < height; y++) frame.data.set(pixels.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
      ctx.putImageData(frame, 0, 0);
      this.finishPhoto = {canvas, get dataUrl() { return canvas.toDataURL('image/jpeg', .88); }, leaderName: leader.label || 'The race winner', leaderId: leader.entrantId, grid: this._newsGrid, width, height};
    } catch (error) {
      // Without a photo the race goes on as usual.
      this.finishPhoto = null;
      console.warn('Finish photograph unavailable:', error.message);
    } finally {
      this.player = player;
      this.cars.forEach((c, i) => c.mesh.position.copy(places[i]));
      this._positionTrack();
      this._positionGrandstands();
      r.shadowMap.autoUpdate = was.shadows;
      r.setRenderTarget(was.target);
      r.setViewport(was.viewport);
      r.setScissor(was.scissor);
      r.setScissorTest(was.test);
      r.autoClear = was.clear;
      target.dispose();
    }
    if (this.finishPhoto) this.config?.onPhoto?.(this.finishPhoto);
  };
  // A Party guest takes their own as the winner crosses. One who was looking away at that moment gets the host's later.
  const replica = P._lanApplyReplica;
  P._lanApplyReplica = function (time) {
    replica.call(this, time);
    const winner = this.finishOrder[0];
    if (!winner || this._finishPhotoAttempted) return;
    if (winner.z - (this.raceLength || R3D.TRACK_LEN) < 18) this._captureFinishPhoto(winner); else this._finishPhotoAttempted = true;
  };
  const lanWaitText = P._lanWaitingText;
  P._lanWaitingText = function (left) { if (!this.lan?.onNext) return lanWaitText.call(this, left); };
  // Once every driver is home the results go out; the host's race itself ends only when every driver has pressed Next.
  const lanComplete = P._lanCheckComplete;
  P._lanCheckComplete = function () {
    const held = this.lan?.allNext && !this.done && this.racing;
    if (held && !this._lanHumansRacing() && !this._lanHome) { this._lanHome = true; this.lan.onHome?.(this.finalOrder()); }
    if (held && (this._lanHumansRacing() || !this.lan.allNext())) return;
    return lanComplete.call(this);
  };

  // Quick Race and Split Screen: a starting place chosen in Race Settings. Each player swaps grid spots with the car there.
  const buildCars = P._buildCars;
  P._buildCars = function () {
    buildCars.call(this);
    const slots = this.config?.startSlots;
    if (!slots || this.config.lanField) return;
    const grid = [...this.cars].sort((a, b) => b.z - a.z).map(car => ({x: car.x, z: car.z, car}));
    [this.player, this.player2].forEach((car, i) => {
      const to = grid[slots[i]], from = grid.find(g => g.car === car);
      if (!car || !to || !from || to.car === car) return;
      const other = to.car;
      [from.car, to.car] = [other, car];
      for (const g of [from, to]) Object.assign(g.car, {x: g.x, z: g.z, targetX: g.x}).mesh.position.set(g.x, 0, g.z);
    });
    this._startingPos = grid.findIndex(g => g.car === this.player) + 1;
    this._newsGrid = Object.fromEntries(grid.map((g, i) => [g.car.entrantId, i + 1]));
  };

  // Paper falls round a winner's car: two bits in three are its paint, the third its stripes, or all paint without stripes.
  // Each bit keeps its place beside the car as it rolls on.
  P._tickerTape = function (car) {
    const entry = this.config.lanField ? this.config.lanField.find(e => e.e === car.entrantId)?.a : car === this.player ? this.config.playerAppearance : (this.config.aiEntries || []).find(e => e.entrantId === car.entrantId)?.appearance;
    const look = typeof carAppearance === 'function' ? carAppearance(entry) : null;
    const body = new THREE.Color(car.hex ?? 0xc91f39), trim = look?.stripes ? new THREE.Color(look.stripeColor) : body;
    const count = this.lowPower ? 260 : 620, at = new Float32Array(count * 3), tone = new Float32Array(count * 3), drift = [];
    for (let i = 0; i < count; i++) {
      at.set([car.x + (Math.random() - .5) * 22, 2 + Math.random() * 16, car.z + (Math.random() - .35) * 30], i * 3);
      (i % 3 === 2 ? trim : body).toArray(tone, i * 3);
      drift.push({fall: 1.2 + Math.random() * 1.6, sway: Math.random() * 6.3, wide: .4 + Math.random() * .9});
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3));
    const paper = new THREE.Points(geometry, new THREE.PointsMaterial({size: .15, vertexColors: true, toneMapped: false, transparent: true, opacity: .95}));
    paper.material.userData.linear = true;
    paper.frustumCulled = false;
    paper.name = 'ticker tape';
    this.scene.add(paper);
    (this._papers ||= []).push(car._paper = {mesh: paper, drift, base: {x: car.x, z: car.z}, last: performance.now(), car});
  };
  P._fallPaper = function (car) {
    const paper = car._paper, now = performance.now(), dt = Math.min(.1, (now - paper.last) / 1000);
    if (dt <= 0) return;
    paper.last = now;
    const at = paper.mesh.geometry.attributes.position, shift = {x: car.x - paper.base.x, z: car.z - paper.base.z};
    paper.base = {x: car.x, z: car.z};
    for (let i = 0; i < paper.drift.length; i++) {
      const d = paper.drift[i];
      d.sway += dt * 2.2;
      let y = at.getY(i) - d.fall * dt;
      if (y < .05) y += 16;
      at.setXYZ(i, at.getX(i) + shift.x + Math.sin(d.sway) * d.wide * dt, y, at.getZ(i) + shift.z + Math.cos(d.sway * .7) * d.wide * .6 * dt);
    }
    at.needsUpdate = true;
  };

  // The camera: a winner's eases from the chase view into a slow turn round the car, staying inside the walls so the
  // fence never comes between. In Split Screen each half is narrow and tall, so it looks in closer to keep cars their shape.
  const updateCamera = P._updateCamera;
  P._updateCamera = function (dt) {
    if (!isRace(this)) return updateCamera.call(this, dt);
    const camera = this.camera, p = this.player, after = p?._after, kept = camera.userData.chase;
    if (after?.party && kept) camera.position.copy(kept);
    const done = updateCamera.call(this, dt);
    if (this.player2) {
      const zoom = 1 / Math.sqrt(clamp(camera.aspect / (16 / 9), .45, 1));
      if (Math.abs(camera.zoom - zoom) > .001) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
    }
    if (p?._paper) this._fallPaper(p);
    // Each player sees only their own ticker tape. Far off, someone else's is just a box of dots.
    for (const paper of this._papers || []) paper.mesh.visible = paper.car === p;
    if (!after?.party) return done;
    (camera.userData.chase ||= new THREE.Vector3()).copy(camera.position);
    const t = (performance.now() - after.at) / 1000, blend = r3dSmooth(clamp(t / 1.8, 0, 1)), turn = -Math.PI * .15 + t * .32;
    const wall = (this.trackHalfWidth ?? R3D.HALF_W) - 1.6;
    camera.position.lerp(new THREE.Vector3(clamp(p.x + Math.sin(turn) * 10.5, -wall, wall), 3.4, p.z + Math.cos(turn) * -10.5), blend);
    camera.lookAt(p.x, .9, p.z + 1.2 * (1 - blend));
    return done;
  };

  // Cars past the line still touch. A car behind is held back by the one in front; one still racing shoves a finished
  // car on ahead of it; side by side, they part.
  P._keepApart = function (cars) {
    const sepZ = R3D.CAR_SEP_Z, sepX = R3D.CAR_SEP_X, hw = (this.trackHalfWidth ?? R3D.HALF_W) - 1.2;
    const field = cars.filter(c => !c.dnf && c.mesh).sort((a, b) => b.z - a.z);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < field.length; i++) for (let j = i + 1; j < field.length; j++) {
      const A = field[i], B = field[j], dz = A.z - B.z;
      if (dz >= sepZ) break;
      const dx = B.x - A.x;
      if (Math.abs(dx) >= sepX || !(A._after || B._after || this.done)) continue;
      if (Math.abs(dx) > sepX * .7) {
        const part = (sepX - Math.abs(dx)) / 2 * Math.sign(dx || 1);
        A.x = clamp(A.x - part, -hw, hw); B.x = clamp(B.x + part, -hw, hw);
      } else if (!B.finished && !this.done) { A.z = B.z + sepZ; A.speed = Math.max(A.speed, B.speed); }
      else { B.z = A.z - sepZ; B.speed = Math.min(B.speed, A.speed); }
      A.mesh.position.set(A.x, A.mesh.position.y, A.z);
      B.mesh.position.set(B.x, B.mesh.position.y, B.z);
    }
  };

  // How fast a finished car lets go: a winner's slowly, so it pulls away; the rest sooner once someone has won.
  P._coastRate = function (car) {
    if (car._after?.win) return .1;
    return [this.player, this.player2].some(h => h?._after?.win) ? .75 : .32;
  };
  P._coast = function (dt, car) {
    car.speed = (car.speed || 0) * Math.exp(-dt * this._coastRate(car));
    car.z += car.speed * dt;
    car.mesh.position.z = car.z;
  };

  // Once the race is over for everyone here, the whole field coasts; the cameras keep following.
  P._coolDown = function (dt) {
    this._afterFinish.t += dt;
    for (const car of this.cars) if (!car.dnf && car.mesh) this._coast(dt, car);
    this._keepApart(this.cars);
    this._animateCars(dt);
    if (!this.player2) this._updateCamera(dt);
  };
  const update = P._update;
  P._update = function (dt) {
    if (!isRace(this) || this.paused || this._disposed) return update.call(this, dt);
    const racing = this.racing && !this.done;
    const done = update.call(this, dt);
    if (this._afterFinish && this.done) this._coolDown(dt);
    else if (racing && !this.lan) {
      // Split Screen goes on while one player is still out: cars that have finished coast on, and stay solid.
      for (const car of this.cars) if (car.finished && !car.dnf && car.mesh) {
        car._after ||= {at: performance.now()};
        this._coast(dt, car);
        car.speed = Math.max(car.speed, 60 * (this.speedScale ?? 1));
      }
      this._keepApart(this.cars);
    } else if (racing && this.lan?.role === 'host') this._keepApart(this.cars);
    return done;
  };

  const destroy = P.destroy;
  P.destroy = function () {
    this._later = null;
    this._afterFinish = null;
    for (const paper of this._papers || []) { paper.mesh.geometry.dispose(); paper.mesh.material.dispose(); }
    this._papers = null;
    document.getElementById('race-3d-container')?.classList.remove('is-done');
    this.shineTarget?.dispose();
    this.shineTarget = null;
    return destroy.call(this);
  };
})();
