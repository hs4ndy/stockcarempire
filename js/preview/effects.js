// Smoke, sparks and spoiler trails for Max graphics. Loaded with js/preview/max.js and nowhere else.
// They only watch the race: where each car is, how fast, and whether it is spinning, touching or on a blown tire. Nothing
// here is read back by the race, and the random numbers are their own, so a race runs the same with them or without.
(() => {
  const P = Race3DEngine.prototype;
  const SPARKS = 3600, PUFFS = 1400, FIRES = 90, TRAILS = 8, LONG = 48, REACH = 260;
  let seed = 90210;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const around = n => (rnd() - .5) * 2 * n;
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  // How each time of day lights the smoke: the sun (or the track lights, from above), and the sky all round.
  const LIGHT = {
    midday: {key: ['#fff3e0', .95], sky: ['#cddcec', .42]},
    sunset: {key: ['#ffa25c', .7], sky: ['#a88fa6', .24]},
    dusk: {key: ['#fff1dd', .42], sky: ['#7f86a4', .14], above: true},
    night: {key: ['#fff1dd', .42], sky: ['#4a556c', .07], above: true},
  };

  // ── Shapes ─────────────────────────────────────────────
  // Four puffs of smoke in one picture: how thick each spot is.
  let puffs = null;
  function puffPicture() {
    if (puffs) return puffs;
    const S = 128, N = S * 2, data = new Uint8Array(N * N * 4), grid = Array.from({length: 4096}, rnd);
    const at = (x, y) => grid[((x & 63) * 64 + (y & 63)) & 4095], ease = t => t * t * (3 - 2 * t);
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
    const cloud = (x, y) => { let sum = 0, much = .5, size = 1; for (let k = 0; k < 5; k++) { sum += noise(x * size + k * 7, y * size + k * 13) * much; much *= .5; size *= 2.03; } return sum; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x % S) / S * 2 - 1, v = (y % S) / S * 2 - 1, own = (x >= S ? 17 : 0) + (y >= S ? 31 : 0);
      const wave = cloud(u * 2.2 + own, v * 2.2 + own * 1.7), edge = Math.hypot(u, v) + (wave - .48) * .9;
      const thick = Math.max(0, Math.min(1, (1 - edge) * 1.25)) * (.45 + wave * 1.1) * Math.max(0, Math.min(1, (1 - Math.hypot(u, v)) * 6));
      data.fill(Math.round(Math.min(1, thick) * 255), (y * N + x) * 4, (y * N + x) * 4 + 4);
    }
    puffs = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    Object.assign(puffs, {minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true});
    return puffs;
  }
  // A square for every piece, with the figures each one brings. Three draws a see-through thing with two sides twice and looks
  // its shader up again each time; with its own back it needs neither.
  function pieces(count, slots, base) {
    const g = new THREE.InstancedBufferGeometry();
    if (base) { g.setIndex(base.index); g.setAttribute('position', base.attributes.position); }
    else { g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]); }
    for (const name of slots) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    return g;
  }
  const send = (g, count) => {
    g.instanceCount = count;
    for (const a of Object.values(g.attributes)) if (a.isInstancedBufferAttribute) { a.updateRange.count = count * 4; a.needsUpdate = count > 0; }
  };
  const ADD = {transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor};
  // Smoke colors come out already multiplied by how thick they are.
  const OVER = {transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: true};
  const fogged = more => THREE.UniformsUtils.merge([THREE.UniformsLib.fog, more]);

  function make(engine) {
    const light = LIGHT[engine.config.timeOfDay] || LIGHT.midday, tone = ([hex, much]) => lin(hex).multiplyScalar(much);
    const from = light.above ? new THREE.Vector3(.12, 1, .1).normalize() : new THREE.Vector3(...engine.air.sun.dir).normalize();
    const lit = {key: {value: tone(light.key)}, sky: {value: tone(light.sky)}, from: {value: from}};
    const E = {sparks: [], puffs: [], fires: [], next: 0, nextPuff: 0, nextFire: 0, shake: 0, near: new Map(), last: performance.now()};
    for (let i = 0; i < SPARKS; i++) E.sparks.push({life: 0});
    for (let i = 0; i < PUFFS; i++) E.puffs.push({life: 0});
    for (let i = 0; i < FIRES; i++) E.fires.push({life: 0});

    // A spark is a streak as long as it moves, against the camera, while a shutter is open.
    E.sparkMesh = new THREE.Mesh(pieces(SPARKS, ['spot', 'move']), new THREE.ShaderMaterial({...ADD,
      vertexShader: `attribute vec4 spot; attribute vec4 move; varying vec2 at; varying float heat; varying float dim;
        void main(){
          vec4 a=viewMatrix*vec4(spot.xyz,1.0), b=viewMatrix*vec4(spot.xyz-move.xyz,1.0);
          vec2 way=a.xy/max(-a.z,.1)-b.xy/max(-b.z,.1); float far=length(way); way=far>1e-5?way/far:vec2(0.0,1.0);
          vec4 p=mix(b,a,position.y*.5+.5);
          // Never thinner than about a pixel; a far spark dims instead.
          float wide=max(.016,-p.z*.0011); dim=min(1.0,.016/wide*1.7)*smoothstep(1.5,9.0,-p.z);
          p.xy+=(vec2(-way.y,way.x)*position.x+way*position.y)*wide;
          at=position.xy; heat=spot.w; dim*=move.w; gl_Position=-a.z<.6||-b.z<.6?vec4(2.0,2.0,2.0,1.0):projectionMatrix*p; }`,
      fragmentShader: `varying vec2 at; varying float heat; varying float dim;
        void main(){
          float core=(1.0-at.x*at.x)*smoothstep(-1.0,.7,at.y); core*=core;
          // Cooling steel: white, yellow, orange, then a dull red.
          vec3 c=mix(vec3(2.2,.22,.02),vec3(13.0,4.2,.7),smoothstep(0.0,.45,heat)); c=mix(c,vec3(30.0,19.0,8.5),smoothstep(.4,1.0,heat));
          gl_FragColor=vec4(c*core*dim*smoothstep(0.0,.12,heat),0.0); }`}));
    E.sparkMesh.name = 'max:sparks';

    E.glows = {value: [new THREE.Vector4(), new THREE.Vector4()]};
    E.smokeMesh = new THREE.Mesh(pieces(PUFFS, ['spot', 'kind']), new THREE.ShaderMaterial({...OVER, uniforms: {...fogged({}), ...lit, puffs: {value: puffPicture()}, glows: E.glows, own: {value: new THREE.Vector3()}},
      vertexShader: `attribute vec4 spot; attribute vec4 kind; varying vec2 at; varying vec2 cell; varying vec3 here; varying vec4 vKind; varying vec3 sunIn; uniform vec3 from;
        #include <fog_pars_vertex>
        void main(){
          float s=sin(kind.x), c=cos(kind.x); at=position.xy; vKind=kind;
          cell=vec2(step(.5,fract(kind.w*2.0)),step(.5,kind.w));
          vec4 mvPosition=viewMatrix*vec4(spot.xyz,1.0);
          mvPosition.xy+=mat2(c,s,-s,c)*position.xy*spot.w;
          // The light as this turned puff sees it.
          vec3 v=mat3(viewMatrix)*from; sunIn=vec3(c*v.x+s*v.y,-s*v.x+c*v.y,v.z);
          here=(inverse(viewMatrix)*mvPosition).xyz;
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D puffs; uniform vec3 key; uniform vec3 sky; uniform vec4 glows[2]; varying vec2 at; varying vec2 cell; varying vec3 here; varying vec4 vKind; varying vec3 sunIn;
        #include <fog_pars_fragment>
        uniform vec3 own;
        // The driver's own car always shows: the smoke between it and the camera is thin.
        float open(){
          vec3 way=own-cameraPosition, to=here-cameraPosition; float far=length(way); way/=far;
          float along=dot(to,way), off=length(to-way*along)*far/max(along,1.0);
          return 1.0-.9*(1.0-smoothstep(1.8,5.2,off))*(1.0-smoothstep(far-.5,far+3.0,along));
        }
        float thick(vec2 p){ return texture2D(puffs,(clamp(p,-.98,.98)*.5+.5+cell)*.5).r; }
        void main(){
          float d=thick(at), age=vKind.z;
          // It wears thin from the edges as it ages, and is never a wall right in front of the camera or a line on the ground.
          float a=smoothstep(age*.42,age*.42+.55,d)*vKind.y*smoothstep(3.0,15.0,distance(here,cameraPosition))*mix(.5,1.0,smoothstep(18.0,60.0,distance(here,cameraPosition)))*open()*smoothstep(-.1,.7,here.y);
          if(a<.004) discard;
          // What stands between this spot and the light shades it, and thin edges let light through.
          float block=thick(at+sunIn.xy*.16)+thick(at+sunIn.xy*.34)*.7;
          float through=exp(-block*1.5)*(.62+.38*clamp(sunIn.z*.5+.5+d*.3,0.0,1.0));
          float edge=pow(max(dot(normalize(here-cameraPosition),normalize(from)),0.0),6.0)*(1.0-d*.7);
          vec3 c=sky*(.72+.28*at.y*d)+key*(through+edge*1.4);
          for(int i=0;i<2;i++){ vec3 g=glows[i].xyz-here; c+=vec3(1.0,.42,.12)*glows[i].w*exp(-dot(g,g)*.05/(1.0+glows[i].w*glows[i].w*1.8)); }
          gl_FragColor=vec4(c*.82,1.0);
          #include <fog_fragment>
          gl_FragColor=vec4(gl_FragColor.rgb*a,a);
        }`.replace('uniform vec3 key;', 'uniform vec3 key; uniform vec3 from;')}));
    E.smokeMesh.name = 'max:smoke';
    // The finish photo has no driver, only a place on the track.
    E.smokeMesh.onBeforeRender = () => { const {x, z} = engine.player.mesh?.position || {x: 0, z: -1e5}; E.smokeMesh.material.uniforms.own.value.set(x, .7, z); E.smokeMesh.material.uniformsNeedUpdate = true; };

    // The flash of a big hit: a ball of burning sparks for a moment, never right in front of the camera.
    E.fireMesh = new THREE.Mesh(pieces(FIRES, ['spot', 'kind']), new THREE.ShaderMaterial({...ADD, uniforms: {puffs: {value: puffPicture()}, own: E.smokeMesh.material.uniforms.own},
      vertexShader: `attribute vec4 spot; attribute vec4 kind; varying vec2 at; varying vec2 cell; varying vec4 vKind; varying float near;
        void main(){
          float s=sin(kind.x), c=cos(kind.x); at=position.xy; vKind=kind;
          cell=vec2(step(.5,fract(kind.w*2.0)),step(.5,kind.w));
          vec4 p=viewMatrix*vec4(spot.xyz,1.0); near=smoothstep(4.0,20.0,-p.z);
          p.xy+=mat2(c,s,-s,c)*position.xy*spot.w; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform sampler2D puffs; varying vec2 at; varying vec2 cell; varying vec4 vKind; varying float near;
        void main(){
          float d=texture2D(puffs,(clamp(at,-.98,.98)*.5+.5+cell)*.5).r, age=vKind.z;
          float a=smoothstep(age*.5,age*.5+.6,d)*vKind.y*near, heat=d*(1.0-age);
          vec3 c=mix(vec3(.9,.13,.012),vec3(2.6,.85,.14),smoothstep(.1,.5,heat)); c=mix(c,vec3(4.2,2.0,.6),smoothstep(.5,.95,heat));
          gl_FragColor=vec4(c*a,0.0); }`}));
    E.fireMesh.name = 'max:fire';

    // One thin line from each end of the spoiler back, laid out afresh for every picture.
    const lines = new THREE.BufferGeometry(), index = [];
    for (const name of ['position', 'way', 'kind']) lines.setAttribute(name, new THREE.BufferAttribute(new Float32Array(TRAILS * (LONG + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage));
    for (let k = 0; k < TRAILS; k++) for (let i = 0; i < LONG; i++) { const n = (k * (LONG + 1) + i) * 2; index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    lines.setIndex(index);
    lines.setDrawRange(0, 0);
    E.time = {value: 0};
    E.trailMesh = new THREE.Mesh(lines, new THREE.ShaderMaterial({...OVER, uniforms: {...fogged({}), ...lit, near: {value: 1.2}},
      // way: where the line goes next. kind: which edge, how far along, how strong.
      vertexShader: `attribute vec3 way; attribute vec3 kind; varying vec3 vKind; uniform float near;
        #include <fog_pars_vertex>
        void main(){
          vec4 mvPosition=viewMatrix*vec4(position,1.0), ahead=viewMatrix*vec4(position+way,1.0);
          vec2 to=ahead.xy/max(-ahead.z,.1)-mvPosition.xy/max(-mvPosition.z,.1); to=length(to)>1e-6?normalize(to):vec2(1.0,0.0);
          vKind=vec3(kind.xy,kind.z*smoothstep(near,near+3.3,-mvPosition.z));
          mvPosition.xy+=vec2(-to.y,to.x)*kind.x*max(.016+.018*kind.y,-mvPosition.z*.0012);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 key; uniform vec3 sky; varying vec3 vKind;
        #include <fog_pars_fragment>
        void main(){
          float a=(1.0-vKind.x*vKind.x)*smoothstep(0.0,.03,vKind.y)*pow(clamp(1.0-vKind.y,0.0,1.0),.75)*vKind.z;
          if(a<.004) discard;
          gl_FragColor=vec4(sky*1.35+key*.8,1.0);
          #include <fog_fragment>
          gl_FragColor=vec4(gl_FragColor.rgb*a,a);
        }`}));
    E.trailMesh.name = 'max:trails';
    // The mirror hangs over your own hood, where a line would run right across it.
    E.trailMesh.onBeforeRender = (_r, _s, eye) => { const {near} = E.trailMesh.material.uniforms, to = eye === engine.camera || eye === engine.camera2 ? 1.2 : 5; if (near.value !== to) near.value = to; E.trailMesh.material.uniformsNeedUpdate = true; };

    // What a shower of sparks lights up around it.
    E.lamps = [0, 1].map(() => { const lamp = new THREE.PointLight(new THREE.Color(1, .42, .12), 0, 16, 2); engine.scene.add(lamp); return {lamp, heat: 0, at: new THREE.Vector3()}; });
    [E.smokeMesh, E.fireMesh, E.trailMesh, E.sparkMesh].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 8 + i; m.material.userData.linear = true; engine.scene.add(m); });
    return E;
  }

  // The lamps must be there before the first picture, or every material would be made again.
  const init = P._init;
  P._init = function () {
    init.call(this);
    if (this.max) this._fx = make(this);
  };

  // ── Sparks ─────────────────────────────────────────────
  // way: where they fly, against the car; speed: the car's own.
  // Only steel that is really hit or dragged makes them. A clean car never does, however fast it goes or turns.
  const seen = (engine, z) => Math.min(Math.abs(z - engine.player.z), engine.player2 ? Math.abs(z - engine.player2.z) : 1e9) <= REACH;
  P._sparks = function (count, x, y, z, speed, {side = 0, up = 3, wide = 3, room = .3, hot = 1, long = 1} = {}) {
    const E = this._fx;
    if (!E || !this.player || !seen(this, z)) return;
    count = Math.floor(count + rnd());
    if (!count) return;
    for (let i = 0; i < count; i++) {
      const s = E.sparks[E.next++ % SPARKS], quick = rnd();
      s.x = x + around(room * .5); s.y = Math.max(.05, y + around(room * .5)); s.z = z + around(room * 1.6);
      s.vx = -side * (1 + quick * quick * 13) + around(wide); s.vy = rnd() * up + quick * quick * up * .8; s.vz = speed * (.93 - .5 * rnd() * rnd()) + around(4);
      s.life = s.whole = (.28 + rnd() * rnd() * 1.1) * long; s.hot = hot; s.fork = rnd() < .12;
    }
    light(E, x - side * .5, y + .35, z, speed, Math.min(1, count * .012));
  };
  // The nearest shower takes the lamp.
  const spotted = new THREE.Vector3();
  function light(E, x, y, z, speed, heat, most = 1) {
    spotted.set(x, y, z);
    const lamp = E.lamps.reduce((a, b) => a.at.distanceToSquared(spotted) < 25 ? a : a.heat < b.heat ? a : b);
    lamp.at.copy(spotted);
    lamp.speed = speed;
    lamp.heat = Math.max(lamp.heat, Math.min(most, lamp.heat + heat));
  }
  // A big hit: a ball of fire, a wide fan of sparks and a wall of smoke. much: 0 to 1, the biggest pile-ups 1.
  P._blast = function (x, z, speed, much, side = 0) {
    const E = this._fx;
    if (!E || !seen(this, z)) return;
    this._sparks(130 + 420 * much, x, .5, z, speed, {side: side * .8, up: 5 + 6 * much, wide: 5 + 7 * much, room: .8 + 1.6 * much, long: 1.1 + .4 * much});
    for (let i = 0, n = Math.round(4 + 14 * much); i < n; i++) {
      const p = E.fires[E.nextFire++ % FIRES];
      p.x = x - side * .4 + around(.5 + 1.3 * much); p.y = .3 + rnd() * .7; p.z = z + around(1 + 2.4 * much);
      p.vx = -side * rnd() * 5 + around(2.5); p.vy = 1 + rnd() * 3.2 * much; p.vz = speed * (.8 + .16 * rnd()) + around(4);
      p.life = p.whole = (.26 + rnd() * .34) * (.8 + .7 * much); p.size = (.5 + rnd() * .5) * (.7 + .6 * much); p.grow = (1.2 + rnd() * 1.4) * (.6 + much);
      p.much = .5 + rnd() * .4; p.turn = rnd() * 6.3; p.spin = around(1.6); p.look = rnd() * .999;
    }
    this._puff(5 + 13 * much | 0, x - side * .8, .7, z, speed * .62, {size: 1.3 + .5 * much, grow: 4 + 3 * much, much: .5 + .2 * much, long: 2.4 + 1.6 * much, side: -side * 2, room: .7 + .8 * much});
    light(E, x - side * .8, 1, z, speed * .92, .8 + 1.2 * much, 2);
  };
  // The wall asks for sparks while a car is on it. How hard the car came in decides how many.
  const emit = P._emitWallSparks;
  P._emitWallSparks = function (x, z, speed, side, count, underbody) {
    if (!this._fx) return emit.call(this, x, z, speed, side, count, underbody);
    // A worn car would drip sparks all race; here they are kept for the hits.
    if (underbody) return;
    let car = null;
    for (const c of this.cars) if (Math.abs(c.z - z) < 4 && Math.sign(c.x) === side && (!car || Math.abs(c.x) > Math.abs(car.x))) car = c;
    const f = car?._fx || {}, came = f.lat || 0, spin = !!car?.spinning, y = .32 + rnd() * .5;
    if (count > 20 && came > 2 && !(f.wall > 0)) {
      f.wall = .5;
      const hard = clamp((came - 2) / 11, 0, 1);
      if (spin && speed > 95) this._blast(x - side * .2, z, speed, .32 + .45 * hard * clamp((speed - 95) / 90, 0, 1), side);
      else {
        this._sparks(12 + 150 * hard, x - side * .08, y, z, speed, {side, up: 3 + 4.5 * hard, wide: 1.8, room: .3 + .6 * hard});
        if (hard > .25) this._puff(1 + 3 * hard, x - side * .7, .7, z, speed * .5, {size: 1.1, grow: 2.6, much: .34, long: .9});
      }
    } else this._sparks(spin ? 10 : 4.5, x - side * .08, y, z, speed, {side, up: spin ? 5 : 3.4, wide: 1.8, room: .35, long: spin ? 1.1 : .8});
  };

  // ── Smoke ──────────────────────────────────────────────
  P._puff = function (count, x, y, z, speed, {size = .7, grow = 3, much = .5, long = 2, side = 0, room = .3} = {}) {
    const E = this._fx;
    if (!E || !seen(this, z)) return;
    for (let i = 0; i < count; i++) {
      const p = E.puffs[E.nextPuff++ % PUFFS];
      p.x = x + around(room); p.y = y + rnd() * room; p.z = z + around(room * 3);
      p.vx = side + around(1.6); p.vy = .7 + rnd() * 1.5; p.vz = speed + around(5);
      p.life = p.whole = long * (.7 + rnd() * .6); p.size = size * (.8 + rnd() * .5); p.grow = grow * (.7 + rnd() * .6);
      p.much = much * (.7 + rnd() * .5); p.turn = rnd() * 6.3; p.spin = around(.9); p.look = rnd() * .999;
    }
  };

  // ── What the cars do ───────────────────────────────────
  const spot = new THREE.Vector3();
  function watch(engine, E, dt) {
    const {player, player2} = engine, near = car => Math.min(Math.abs(car.z - player.z), player2 ? Math.abs(car.z - player2.z) : 1e9);
    const cars = engine.cars.filter(c => c.mesh.visible && !c.dnf && near(c) < REACH).sort((a, b) => b.z - a.z), full = 226 * (engine.speedScale ?? 1);
    for (const car of cars) {
      const sideways = Math.abs(Math.sin(car.mesh.rotation.y)), speed = car.speed, f = car._fx ||= {smoke: 0, slide: 0, lat: 0, x: car.x};
      // How fast it has just been going sideways.
      f.lat = Math.max(f.lat * Math.exp(-7 * dt), Math.min(20, Math.abs(car.x - f.x) / Math.max(dt, .008)));
      f.x = car.x;
      f.wall = (f.wall || 0) - dt;
      if (car.spinning && !f.gone) crashed(engine, car, cars, speed / full);
      f.gone = car.spinning;
      car.mesh.updateMatrixWorld();
      if (car.spinning && speed > 12) {
        // Every tire smokes, the more the further round the car is.
        f.smoke += dt * (55 + 105 * Math.min(1, sideways * 1.4)) * Math.min(1, speed / 110);
        while (f.smoke > 1) {
          f.smoke--;
          const w = car.wheels[rnd() * car.wheels.length | 0];
          spot.copy(w.position).applyMatrix4(car.mesh.matrixWorld);
          tirePuff(engine, spot, speed, sideways);
        }
        f.slide -= dt;
        if (f.slide < 0) { f.slide = .04 + rnd() * .1; spot.set(around(.8), .1, around(2)).applyMatrix4(car.mesh.matrixWorld); engine._sparks((10 + rnd() * 26) * Math.min(1, speed / 130), spot.x, .08, spot.z, speed, {up: 3.6, wide: 5, room: .5, long: 1.15}); }
      }
      // A blown tire drags its rim.
      if (car.wheels[0]?.scale.y < .9 && speed > 25 && !car.finished) {
        f.rim = (f.rim || 0) + dt * 170;
        spot.copy(car.wheels[0].position).applyMatrix4(car.mesh.matrixWorld);
        const n = f.rim | 0;
        f.rim -= n;
        if (n) engine._sparks(n, spot.x, .06, spot.z, speed, {up: 3.4, wide: 2.4, room: .16});
        f.smoke += dt * 14;
        while (f.smoke > 1) { f.smoke--; engine._puff(1, spot.x, .25, spot.z, speed * .72, {size: .4, grow: 2, much: .3, long: 1}); }
      }
    }
    // Two cars that touch. Leaning on each other or a push in the draft is clean; a slam into the side throws sparks
    // and a puff, and running into a car that is already crashing is a crash itself.
    if (!engine.racing) return cars;
    const SX = R3D.CAR_SEP_X + .07, SZ = R3D.CAR_SEP_Z + .12;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length && cars[i].z - cars[j].z < SZ + 1; j++) {
      const a = cars[i], b = cars[j], dx = b.x - a.x, dz = a.z - b.z, key = a.entrantId + '|' + b.entrantId, was = E.near.get(key), touch = Math.abs(dx) < SX && dz < SZ;
      const now = E.near.get(key) || {};
      if (was && touch) {
        const nudge = dz > SZ - .5 && Math.abs(dx) < 1.5, closing = Math.abs(nudge ? (was.dz - dz) / Math.max(dt, .004) : (Math.abs(was.dx) - Math.abs(dx)) / Math.max(dt, .004));
        const x = (a.x + b.x) / 2, z = nudge ? a.z - SZ / 2 : (a.z + b.z) / 2 + around(1.4), wild = a.spinning || b.spinning;
        if (!was.touch && (wild ? closing > 2 : !nudge && closing > 6) && !(was.wait > 0)) {
          const hard = clamp((closing - 2) / (nudge ? 26 : 12), 0, 1), slow = Math.min(a.speed, b.speed);
          if (wild && slow > 95) engine._blast(x, z, slow, .12 + .3 * hard);
          else {
            engine._sparks((wild ? 40 : 5) + 75 * hard, x, .55, z, slow, {up: 3 + 3.5 * hard, wide: 2.5 + 3.5 * hard, room: .5});
            engine._puff(1 + Math.round(hard * 2), x, .6, z, a.speed * .82, {size: .55, grow: 1.9, much: .16 + .2 * hard, long: .7});
          }
          now.wait = .6;
        }
      }
      E.near.set(key, Object.assign(now, {dx, dz, touch, wait: (now.wait || 0) - dt, seen: E.time.value}));
    }
    if (E.near.size > 400) for (const [key, n] of E.near) if (n.seen < E.time.value - 1) E.near.delete(key);
    return cars;
  }
  // A car is out of control: how big the burst is depends on its speed and on how many are already crashing around it.
  function crashed(engine, car, cars, fast) {
    const others = cars.filter(c => c !== car && c.spinning && Math.abs(c.z - car.z) < 45).length;
    if (fast < .3 || !engine.racing) return;
    if (others) engine._blast(car.x, car.z, car.speed, Math.min(1, (.25 + .25 * others) * Math.min(1, fast * 1.15)));
    else engine._sparks(150 * fast, car.x, .35, car.z, car.speed, {up: 4.5, wide: 5, room: 1});
  }
  const tirePuff = (engine, at, speed, sideways) => engine._puff(1, at.x, .3, at.z, speed * (.58 + .34 * rnd()), {size: 1, grow: 4.4 + sideways * 2, much: .55 + .4 * sideways, long: 3.1});

  // How high the body is, all over, seen from above: ACROSS spots side to side and DOWN from tail to nose.
  const ACROSS = 13, DOWN = 60, roofs = new WeakMap();
  function roofOf(car) {
    const {parts} = car.body?.G || {};
    if (!parts) return null;
    if (roofs.has(car.body)) return roofs.get(car.body);
    const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), raw = new Float32Array(ACROSS * DOWN), tops = new Float32Array(ACROSS * DOWN);
    const shapes = ['paint', 'glass', 'trim'].map(name => parts[name]).filter(Boolean);
    for (const g of shapes) box.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position));
    const {min, max} = box, wide = (max.x - min.x) / ACROSS, long = (max.z - min.z) / DOWN;
    for (const g of shapes) for (let i = 0, p = g.attributes.position, n = g.index.count; i < n; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, g.index.getX(i + k)));
      const steps = Math.min(80, Math.ceil(Math.max(Math.abs(a.x - b.x), Math.abs(b.x - c.x), Math.abs(a.x - c.x)) / wide + Math.max(Math.abs(a.z - b.z), Math.abs(b.z - c.z), Math.abs(a.z - c.z)) / long) + 1);
      for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
        const s = u / steps, t = v / steps, r = 1 - s - t, x = a.x * r + b.x * s + c.x * t, z = a.z * r + b.z * s + c.z * t;
        const at = clamp((z - min.z) / long | 0, 0, DOWN - 1) * ACROSS + clamp((x - min.x) / wide | 0, 0, ACROSS - 1);
        raw[at] = Math.max(raw[at], a.y * r + b.y * s + c.y * t);
      }
    }
    // Each spot also knows its neighbors, so a line clears the edge of the roof and the thin blade of the spoiler.
    for (let j = 0; j < DOWN; j++) for (let i = 0; i < ACROSS; i++) for (let n = Math.max(0, j - 2); n <= Math.min(DOWN - 1, j + 2); n++) for (let m = Math.max(0, i - 1); m <= Math.min(ACROSS - 1, i + 1); m++) tops[j * ACROSS + i] = Math.max(tops[j * ACROSS + i], raw[n * ACROSS + m]);
    const height = (x, z) => {
      const u = clamp((x - min.x) / wide - .5, 0, ACROSS - 1.001), v = clamp((z - min.z) / long - .5, 0, DOWN - 1.001), i = u | 0, j = v | 0, at = (m, n) => tops[n * ACROSS + m];
      return (at(i, j) * (1 - u + i) + at(i + 1, j) * (u - i)) * (1 - v + j) + (at(i, j + 1) * (1 - u + i) + at(i + 1, j + 1) * (u - i)) * (v - j);
    };
    const roof = {height, half: max.x, nose: max.z, tail: min.z};
    roofs.set(car.body, roof);
    return roof;
  }
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // Over a car the lines lie this far from its middle.
  const LANE = .55;
  const lineX = new Float32Array(LONG + 1), lineY = new Float32Array(LONG + 1);
  function trails(engine, E, cars, dt) {
    const g = E.trailMesh.geometry, {position, way, kind} = g.attributes;
    let n = 0;
    const by = cars.map(c => [Math.min(Math.abs(c.z - engine.player.z - 8), engine.player2 ? Math.abs(c.z - engine.player2.z - 8) : 1e9), c]).sort((a, b) => a[0] - b[0]);
    for (const [, car] of by) {
      const f = car._fx, scale = engine.speedScale ?? 1, tow = Math.min(1, (car.draftMomentum || 0) / 26);
      // They need both, close to top speed and a good draft, and even then they only show for a moment now and then.
      f.gust = (f.gust ?? rnd() * 12) - dt;
      if (f.gust < -1.8) f.gust = 9 + rnd() * 11;
      const want = car.spinning || !engine.racing || f.gust > 0 ? 0 : clamp((car.speed / scale - 217) / 9, 0, 1) * clamp((tow - .35) / .5, 0, 1);
      f.trail = (f.trail || 0) + (want - (f.trail || 0)) * (1 - Math.exp(-3 * dt));
      if (f.trail < .03 || n + 2 > TRAILS) continue;
      // The car that follows, and how far back its nose is.
      let after = null;
      for (const c of cars) if (c !== car && !c.spinning && c.z < car.z - 3 && Math.abs(c.x - car.x) < 2.4 && car.z - c.z < 15 && (!after || c.z > after.z)) after = c;
      const tip = car._tip ||= spoilerTip(car), shape = after && roofOf(after), home = car.mesh.position, there = after?.mesh.position;
      // A race draws its cars a little larger than they are built.
      const big = after?.mesh.scale, roof = shape && {half: shape.half * big.x, nose: shape.nose * big.z, tail: shape.tail * big.z, height: (x, z) => shape.height(x / big.x, z / big.z) * big.y};
      // Long enough to clear the follower's tail.
      const reach = roof ? Math.min(19, home.z + tip.z - there.z - roof.tail + 1.5) : 11;
      f.long = (f.long || reach) + (reach - (f.long || reach)) * (1 - Math.exp(-4 * dt));
      const gap = f.long / LONG, drift = -(car.lv || car.lvx || 0) * .012;
      for (const side of [-1, 1]) {
        spot.set(side * tip.x, tip.y, tip.z).applyMatrix4(car.mesh.matrixWorld);
        const nose = roof ? spot.z - there.z - roof.nose : 0;
        for (let i = 0; i <= LONG; i++) {
          const back = i * gap;
          let x = spot.x + drift * back / f.long, y = spot.y - .012 * back;
          if (roof) {
            // It runs straight to the car behind, then lies on it: over the hood, up the glass, along the roof and off the tail.
            const own = x - there.x, over = 1 - smooth(roof.half + .3, roof.half + .7, Math.abs(own)), on = smooth(nose - 2.6, nose + 1.6, back) * over;
            x = there.x + own + (clamp(own, -LANE, LANE) - own) * on;
            const z = spot.z - back - there.z, body = z < roof.nose && z > roof.tail && Math.abs(x - there.x) < roof.half ? roof.height(x - there.x, z) + .045 : 0;
            const low = roof.height(clamp(x - there.x, -LANE, LANE), roof.nose - .5) + .045;
            // Wherever it is over the car it is on it, never in it.
            y = body || y + ((z > 0 ? y + (low - y) * smooth(0, Math.max(nose, .5), back) : low) - y) * over;
          }
          lineX[i] = x; lineY[i] = y;
        }
        // Air bends gently: it is already rising before a slope, and leaves an edge without dropping.
        if (roof) {
          const most = .38 * gap;
          for (let i = 1; i <= LONG; i++) lineY[i] = Math.max(lineY[i], lineY[i - 1] - most);
          for (let i = LONG - 1; i > 0; i--) lineY[i] = Math.max(lineY[i], lineY[i + 1] - most);
          for (let i = 1, was = lineY[0]; i < LONG; i++) { const mid = (was + lineY[i] * 2 + lineY[i + 1]) / 4; was = lineY[i]; lineY[i] = Math.max(mid, lineY[i] - .01); }
        }
        for (let i = 0; i <= LONG; i++) for (const edge of [-1, 1]) {
          const at = (n * (LONG + 1) + i) * 2 + (edge > 0), a = Math.min(i, LONG - 1);
          position.setXYZ(at, lineX[i], lineY[i], spot.z - i * gap);
          way.setXYZ(at, lineX[a + 1] - lineX[a], lineY[a + 1] - lineY[a], -gap);
          kind.setXYZ(at, edge, i / LONG, f.trail);
        }
        n++;
      }
    }
    g.setDrawRange(0, n * LONG * 12);
    for (const a of [position, way, kind]) { a.updateRange.count = n * (LONG + 1) * 6; a.needsUpdate = n > 0; }
    E.lines = n;
  }
  // The ends of this body's spoiler blade.
  function spoilerTip(car) {
    const blade = car.body?.G.playoff?.spoiler, box = new THREE.Box3(), v = new THREE.Vector3();
    if (blade) for (const i of blade.index.array) box.expandByPoint(v.fromBufferAttribute(blade.attributes.position, i));
    else { const b = car.wallBounds; return {x: b.maxX * .8, y: 1.05, z: b.minZ + .25}; }
    return {x: box.max.x - .03, y: box.max.y - .03, z: box.min.z + .05};
  }

  // ── Every picture ──────────────────────────────────────
  P._stepEffects = function () {
    const E = this._fx, now = performance.now(), dt = this.paused ? 0 : Math.min(.05, (now - E.last) / 1000);
    E.last = now;
    if (!dt || !this.player) return;
    E.time.value += dt;
    const cars = watch(this, E, dt), wall = (this.wallInnerX ?? R3D.HALF_W + .2) - .04, eye = this.player.speed * .0095;
    trails(this, E, cars, dt);

    // Sparks fall, bounce, split and cool.
    let n = 0;
    const {spot: at, move} = E.sparkMesh.geometry.attributes, drag = Math.exp(-1.1 * dt);
    for (const s of E.sparks) {
      if (!(s.life > 0) || (s.life -= dt) <= 0) continue;
      s.vy -= 11 * dt; s.vx *= drag; s.vz *= drag;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < .03) {
        s.y = .03; s.vy = Math.abs(s.vy) * (.3 + rnd() * .3); s.vx = s.vx * .8 + around(1.2); s.vz *= .9;
        if (s.fork) { s.fork = false; this._fork(s); }
      }
      if (Math.abs(s.x) > wall) { s.x = Math.sign(s.x) * wall; s.vx *= -.4; }
      const heat = s.life / s.whole;
      at.setXYZW(n, s.x, s.y, s.z, heat * s.hot);
      move.setXYZW(n++, s.vx * .0095, s.vy * .0095, s.vz * .0095 - eye, .55 + .45 * heat);
    }
    send(E.sparkMesh.geometry, n);
    E.lamps.forEach((l, i) => {
      l.heat *= Math.exp(-(l.heat > 1 ? 4 : 7) * dt);
      l.at.z += (l.speed || 0) * dt;
      l.lamp.position.copy(l.at);
      l.lamp.intensity = l.heat * (4.2 + rnd() * 1.6);
      l.lamp.distance = 16 + 13 * Math.max(0, l.heat - .6);
      E.glows.value[i].set(l.at.x, l.at.y, l.at.z, l.heat * .9);
    });

    // Fire swells, cools and is gone.
    n = 0;
    const {spot: burns, kind: how} = E.fireMesh.geometry.attributes;
    for (const p of E.fires) {
      if (!(p.life > 0) || (p.life -= dt) <= 0) continue;
      p.vx *= drag; p.vy *= drag; p.vz *= Math.exp(-.8 * dt);
      const age = 1 - p.life / p.whole, size = p.size + p.grow * Math.sqrt(age), room = wall - size * .6;
      p.x = clamp(p.x + p.vx * dt, -room, room); p.y += p.vy * dt; p.z += p.vz * dt; p.turn += p.spin * dt;
      burns.setXYZW(n, p.x, Math.max(size * .62, p.y), p.z, size);
      how.setXYZW(n++, p.turn, p.much * Math.min(1, age * 14) * (1 - age), age, p.look);
    }
    send(E.fireMesh.geometry, n);

    // Smoke slows to a stop in the air, swells, and is shoved aside by whatever drives through it.
    const alive = E.alive ||= [];
    alive.length = 0;
    const slow = Math.exp(-1.5 * dt);
    for (const p of E.puffs) {
      if (!(p.life > 0) || (p.life -= dt) <= 0) continue;
      p.vx *= slow; p.vz *= slow; p.vy *= Math.exp(-.8 * dt);
      const age = 1 - p.life / p.whole, size = p.size + p.grow * Math.sqrt(age);
      for (const car of cars) {
        const dz = p.z - car.z;
        if (dz > 4.5 || dz < -9) continue;
        const dx = p.x - car.x;
        if (Math.abs(dx) > 1.6 + size * .5 || car.spinning) continue;
        const push = Math.min(1, dt * 7);
        p.vx += (Math.sign(dx || 1) * 9 - p.vx) * push; p.vz += (car.speed * .3 - p.vz) * push * .6; p.vy += 2.4 * push; p.spin += Math.sign(dx) * push * 1.5;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.turn += p.spin * dt;
      const inside = wall - size * .25;
      if (Math.abs(p.x) > inside && p.y < 1.4) { p.x = Math.sign(p.x) * inside; p.vx *= -.2; }
      p.now = size; p.age = age;
      alive.push(p);
    }
    alive.sort((a, b) => b.z - a.z);
    const {spot: here, kind} = E.smokeMesh.geometry.attributes;
    alive.forEach((p, i) => {
      here.setXYZW(i, p.x, Math.max(p.now * .42, p.y + p.now * .3), p.z, p.now);
      kind.setXYZW(i, p.turn, p.much * Math.min(1, p.age * 9) * Math.pow(1 - p.age, .8), p.age, p.look);
    });
    send(E.smokeMesh.geometry, alive.length);
  };
  // Hot steel bursts into smaller pieces when it lands.
  P._fork = function (s) {
    const E = this._fx;
    for (let i = 0; i < 2; i++) Object.assign(E.sparks[E.next++ % SPARKS], {x: s.x, y: s.y, z: s.z, vx: s.vx + around(3.5), vy: 1 + rnd() * 3, vz: s.vz + around(7), life: s.life * .6, whole: s.whole, hot: s.hot, fork: false});
  };
})();
