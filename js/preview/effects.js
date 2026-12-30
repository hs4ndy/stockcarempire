// Smoke, sparks and spoiler trails for Max graphics. Loaded with js/preview/max.js and nowhere else.
// They only watch the race: where each car is, how fast, and whether it is spinning, touching or on a blown tire. Nothing
// here is read back by the race, and the random numbers are their own, so a race runs the same with them or without.
(() => {
  const P = Race3DEngine.prototype;
  const SPARKS = 1400, PUFFS = 1000, TRAILS = 8, REACH = 260;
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
  // A square for every piece, with the figures each one brings.
  function pieces(count, slots, base) {
    const g = new THREE.InstancedBufferGeometry();
    if (base) { g.setIndex(base.index); g.setAttribute('position', base.attributes.position); }
    else { g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); }
    for (const name of slots) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    return g;
  }
  const send = (g, count) => {
    g.instanceCount = count;
    for (const a of Object.values(g.attributes)) if (a.isInstancedBufferAttribute) { a.updateRange.count = count * 4; a.needsUpdate = count > 0; }
  };
  const ADD = {transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide};
  // Smoke colors come out already multiplied by how thick they are.
  const OVER = {transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, fog: true};
  const fogged = more => THREE.UniformsUtils.merge([THREE.UniformsLib.fog, more]);

  function make(engine) {
    const light = LIGHT[engine.config.timeOfDay] || LIGHT.midday, tone = ([hex, much]) => lin(hex).multiplyScalar(much);
    const from = light.above ? new THREE.Vector3(.12, 1, .1).normalize() : new THREE.Vector3(...engine.air.sun.dir).normalize();
    const lit = {key: {value: tone(light.key)}, sky: {value: tone(light.sky)}, from: {value: from}};
    const E = {sparks: [], puffs: [], next: 0, nextPuff: 0, shake: 0, near: new Map(), last: performance.now()};
    for (let i = 0; i < SPARKS; i++) E.sparks.push({life: 0});
    for (let i = 0; i < PUFFS; i++) E.puffs.push({life: 0});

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
          for(int i=0;i<2;i++){ vec3 g=glows[i].xyz-here; c+=vec3(1.0,.42,.12)*glows[i].w*exp(-dot(g,g)*.05); }
          gl_FragColor=vec4(c*.82,1.0);
          #include <fog_fragment>
          gl_FragColor=vec4(gl_FragColor.rgb*a,a);
        }`.replace('uniform vec3 key;', 'uniform vec3 key; uniform vec3 from;')}));
    E.smokeMesh.name = 'max:smoke';
    E.smokeMesh.onBeforeRender = () => { const {x, z} = engine.player.mesh.position; E.smokeMesh.material.uniforms.own.value.set(x, .7, z); E.smokeMesh.material.uniformsNeedUpdate = true; };

    // One thin straight line from each end of the spoiler back.
    const strip = new THREE.BufferGeometry(), points = [], index = [], LONG = 10;
    for (let i = 0; i <= LONG; i++) {
      const n = points.length / 3;
      points.push(-1, i / LONG, 0, 1, i / LONG, 0);
      if (i < LONG) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    strip.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    strip.setIndex(index);
    E.time = {value: 0};
    E.trailMesh = new THREE.Mesh(pieces(TRAILS, ['spot', 'kind', 'behind'], strip), new THREE.ShaderMaterial({...OVER, uniforms: {...fogged({}), ...lit},
      // spot: the spoiler's end, and which side. kind: how strong, how long, sideways drift. behind: the car that follows.
      vertexShader: `attribute vec4 spot; attribute vec4 kind; attribute vec4 behind; varying float across; varying float along; varying float much;
        #include <fog_pars_vertex>
        vec3 path(float t){
          // Straight back, close to the body, and a touch to the outside round a car right behind.
          float back=t*kind.y, nose=smoothstep(-1.5,1.0,back-behind.x)*behind.z;
          return vec3(spot.x+kind.z*t+spot.w*.12*nose,spot.y+.05*t+.05*nose,spot.z-back);
        }
        void main(){
          float t=position.y; vec3 p=path(t), q=path(t+.02);
          vec4 mvPosition=viewMatrix*vec4(p,1.0), ahead=viewMatrix*vec4(q,1.0);
          vec2 way=ahead.xy/-ahead.z-mvPosition.xy/-mvPosition.z; way=length(way)>1e-6?normalize(way):vec2(1.0,0.0);
          float wide=max(.012+.02*t,-mvPosition.z*.0011);
          mvPosition.xy+=vec2(-way.y,way.x)*position.x*wide;
          across=position.x; along=t; much=kind.x*(1.0-smoothstep(-1.0,1.5,t*kind.y-behind.x)*behind.z);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 key; uniform vec3 sky; varying float across; varying float along; varying float much;
        #include <fog_pars_fragment>
        void main(){
          float a=(1.0-across*across)*smoothstep(0.0,.05,along)*pow(clamp(1.0-along,0.0,1.0),1.2)*much;
          if(a<.004) discard;
          gl_FragColor=vec4(sky*1.3+key*.75,1.0);
          #include <fog_fragment>
          gl_FragColor=vec4(gl_FragColor.rgb*a,a);
        }`}));
    E.trailMesh.name = 'max:trails';

    // What a shower of sparks lights up around it.
    E.lamps = [0, 1].map(() => { const lamp = new THREE.PointLight(new THREE.Color(1, .42, .12), 0, 16, 2); engine.scene.add(lamp); return {lamp, heat: 0, at: new THREE.Vector3()}; });
    [E.smokeMesh, E.trailMesh, E.sparkMesh].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 8 + i; m.material.userData.linear = true; engine.scene.add(m); });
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
  // FEW: the share of every shower that is kept.
  const FEW = .42;
  P._sparks = function (count, x, y, z, speed, {side = 0, up = 3, wide = 3, room = .3, hot = 1, long = 1} = {}) {
    const E = this._fx;
    if (!E || !this.player || Math.min(Math.abs(z - this.player.z), this.player2 ? Math.abs(z - this.player2.z) : 1e9) > REACH) return;
    count = Math.floor(count * FEW + rnd());
    if (!count) return;
    for (let i = 0; i < count; i++) {
      const s = E.sparks[E.next++ % SPARKS], quick = rnd();
      s.x = x + around(room * .5); s.y = Math.max(.05, y + around(room * .5)); s.z = z + around(room * 1.6);
      s.vx = -side * (1 + quick * quick * 13) + around(wide); s.vy = rnd() * up + quick * quick * up * .8; s.vz = speed * (.93 - .5 * rnd() * rnd()) + around(4);
      s.life = s.whole = (.28 + rnd() * rnd() * 1.1) * long; s.hot = hot; s.fork = rnd() < .12;
    }
    // The nearest shower takes the lamp.
    const lamp = E.lamps.reduce((a, b) => a.at.distanceToSquared(new THREE.Vector3(x, y, z)) < 25 ? a : a.heat < b.heat ? a : b);
    lamp.at.set(x - side * .5, y + .35, z);
    lamp.speed = speed;
    lamp.heat = Math.min(1, lamp.heat + count * .02);
  };
  const emit = P._emitWallSparks;
  P._emitWallSparks = function (x, z, speed, side, count, underbody) {
    if (!this._fx) return emit.call(this, x, z, speed, side, count, underbody);
    if (underbody) return this._sparks(4, x, .2, z - 1.4, speed, {up: 2.2, wide: 2.2, room: .8, hot: .85, long: .8});
    const hard = count > 20;
    this._sparks(hard ? 110 : 16, x - side * .08, .32 + rnd() * .5, z, speed, {side, up: hard ? 7 : 4.4, wide: 1.8, room: hard ? .9 : .35});
    if (hard) this._puff(3, x - side * .7, .7, z, speed * .5, {size: 1.1, grow: 2.6, much: .34, long: .9});
  };

  // ── Smoke ──────────────────────────────────────────────
  P._puff = function (count, x, y, z, speed, {size = .7, grow = 3, much = .5, long = 2, side = 0, room = .3} = {}) {
    const E = this._fx;
    if (!E || Math.min(Math.abs(z - this.player.z), this.player2 ? Math.abs(z - this.player2.z) : 1e9) > REACH) return;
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
    const cars = engine.cars.filter(c => c.mesh.visible && !c.dnf && near(c) < REACH).sort((a, b) => b.z - a.z), top = 226 * (engine.speedScale ?? 1);
    for (const car of cars) {
      const sideways = Math.abs(Math.sin(car.mesh.rotation.y)), speed = car.speed, f = car._fx ||= {smoke: 0, scrape: 3 + rnd() * 14, slide: 0};
      car.mesh.updateMatrixWorld();
      if (car.spinning && speed > 12) {
        // Every tire smokes, the more the further round the car is.
        f.smoke += dt * (45 + 95 * Math.min(1, sideways * 1.4)) * Math.min(1, speed / 110);
        while (f.smoke > 1) {
          f.smoke--;
          const w = car.wheels[rnd() * car.wheels.length | 0];
          spot.setFromMatrixPosition(w.matrixWorld);
          tirePuff(engine, spot, speed, sideways);
        }
        f.slide -= dt;
        if (f.slide < 0) { f.slide = .05 + rnd() * .16; spot.set(around(.8), .1, around(2)).applyMatrix4(car.mesh.matrixWorld); engine._sparks(8 + (rnd() * 16 | 0), spot.x, .08, spot.z, speed, {up: 3, wide: 4, room: .5}); }
      }
      // A blown tire drags its rim.
      if (car.wheels[0]?.scale.y < .9 && speed > 25 && !car.finished) {
        f.rim = (f.rim || 0) + dt * 240;
        spot.setFromMatrixPosition(car.wheels[0].matrixWorld);
        const n = f.rim | 0;
        f.rim -= n;
        if (n) engine._sparks(n, spot.x, .06, spot.z, speed, {up: 3.4, wide: 2.4, room: .16});
        f.smoke += dt * 14;
        while (f.smoke > 1) { f.smoke--; engine._puff(1, spot.x, .25, spot.z, speed * .72, {size: .4, grow: 2, much: .3, long: 1}); }
      }
      // Flat out, the floor finds a bump now and then.
      if (!car.spinning && speed > top && engine.racing) {
        f.scrape -= dt;
        if (f.scrape < 0) {
          if (f.scrape < -.1) f.scrape = 6 + rnd() * 14;
          spot.set(f.at ?? (f.at = around(.6)), .07, -1.9).applyMatrix4(car.mesh.matrixWorld);
          engine._sparks(6, spot.x, .06, spot.z, speed, {up: 1.7, wide: 1.6, room: .3, long: .85});
        } else f.at = null;
      }
    }
    // Two cars that touch: a shower and a puff when they meet, then a few sparks as long as they rub.
    if (!engine.racing) return cars;
    const SX = R3D.CAR_SEP_X + .07, SZ = R3D.CAR_SEP_Z + .12;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length && cars[i].z - cars[j].z < SZ + 1; j++) {
      const a = cars[i], b = cars[j], dx = b.x - a.x, dz = a.z - b.z, key = a.entrantId + '|' + b.entrantId, was = E.near.get(key), touch = Math.abs(dx) < SX && dz < SZ;
      const now = E.near.get(key) || {};
      if (was && touch) {
        const nudge = dz > SZ - .5 && Math.abs(dx) < 1.5, closing = Math.abs(nudge ? (was.dz - dz) / Math.max(dt, .004) : (Math.abs(was.dx) - Math.abs(dx)) / Math.max(dt, .004));
        const x = (a.x + b.x) / 2, z = nudge ? a.z - SZ / 2 : (a.z + b.z) / 2 + around(1.4), hit = !was.touch && closing > (nudge ? 2.5 : 1.2);
        if (hit && !(was.wait > 0)) {
          const hard = Math.min(1, closing / 14);
          engine._sparks(14 + 60 * hard | 0, x, nudge ? .45 : .55, z, Math.min(a.speed, b.speed), {up: 3 + 3 * hard, wide: 2.5 + 3 * hard, room: .5});
          engine._puff(1 + Math.round(hard * 2), x, .6, z, a.speed * .82, {size: .55, grow: 1.9, much: .16 + .2 * hard, long: .7});
          now.wait = .35;
        } else if (!nudge && rnd() < dt * 22 && Math.abs(a.speed - b.speed) + closing > 1.5) engine._sparks(4, x, .5, z, a.speed, {up: 2.4, wide: 2, room: .3, long: .7});
      }
      E.near.set(key, Object.assign(now, {dx, dz, touch, wait: (now.wait || 0) - dt, seen: E.time.value}));
    }
    if (E.near.size > 400) for (const [key, n] of E.near) if (n.seen < E.time.value - 1) E.near.delete(key);
    return cars;
  }
  const tirePuff = (engine, at, speed, sideways) => engine._puff(1, at.x, .3, at.z, speed * (.58 + .34 * rnd()), {size: 1, grow: 4 + sideways * 1.6, much: .55 + .4 * sideways, long: 2.6});

  function trails(engine, E, cars, dt) {
    const g = E.trailMesh.geometry, {spot: at, kind, behind} = g.attributes, night = !!LIGHT[engine.config.timeOfDay]?.above;
    let n = 0;
    const by = cars.map(c => [Math.min(Math.abs(c.z - engine.player.z - 8), engine.player2 ? Math.abs(c.z - engine.player2.z - 8) : 1e9), c]).sort((a, b) => a[0] - b[0]);
    for (const [, car] of by) {
      const f = car._fx, scale = engine.speedScale ?? 1, tow = Math.min(1, (car.draftMomentum || 0) / 26);
      // They need both, close to top speed and a good draft, and even then they only show for a moment now and then.
      f.gust = (f.gust ?? rnd() * 12) - dt;
      if (f.gust < -1.4) f.gust = 7 + rnd() * 11;
      const want = car.spinning || !engine.racing || f.gust > 0 ? 0 : clamp((car.speed / scale - 217) / 9, 0, 1) * clamp((tow - .35) / .5, 0, 1);
      f.trail = (f.trail || 0) + (want - (f.trail || 0)) * (1 - Math.exp(-3 * dt));
      if (f.trail < .03 || n + 2 > TRAILS) continue;
      let after = null;
      for (const c of cars) if (c !== car && c.z < car.z && Math.abs(c.x - car.x) < 2.6 && car.z - c.z < 26 && (!after || c.z > after.z)) after = c;
      const tip = car._tip ||= spoilerTip(car);
      for (const side of [-1, 1]) {
        spot.set(side * tip.x, tip.y, tip.z).applyMatrix4(car.mesh.matrixWorld);
        at.setXYZW(n, spot.x, spot.y, spot.z, side);
        kind.setXYZW(n, f.trail * (night ? .85 : .75), 4 + 2 * tow, -(car.lv || car.lvx || 0) * .012, 0);
        // How far back the follower's nose is, where across the track, and whether there is one.
        behind.setXYZW(n++, after ? car.z - after.z - R3D.CAR_SEP_Z + .3 : 99, after ? after.x : 0, after ? 1 : 0, 0);
      }
    }
    send(g, n);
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
      l.heat *= Math.exp(-9 * dt);
      l.at.z += (l.speed || 0) * dt;
      l.lamp.position.copy(l.at);
      l.lamp.intensity = l.heat * (4.2 + rnd() * 1.6);
      E.glows.value[i].set(l.at.x, l.at.y, l.at.z, l.heat * .9);
    });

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
