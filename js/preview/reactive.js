// Race Experience: Reactive. Different crashes for different hits, motion blur and shake on contact, and a camera that
// leans more in the turns. Loaded only when Reactive is chosen; Standard never sees this file.
// The race itself never knows: cars are moved and turned only while the picture is drawn and put back right after, the
// time and speed a crash costs stay the game's, and the random numbers here are their own.
(() => {
  const P = Race3DEngine.prototype, TURN = Math.PI * 2;
  let seed = 7331;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const ease = t => r3dSmooth(clamp(t, 0, 1)), out = (t, n) => 1 - Math.pow(1 - clamp(t, 0, 1), n), wrap = a => a - Math.round(a / TURN) * TURN;
  const near = (a, b, dt, rate) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const VEER = .85, SPIN = 2.5;

  // ── The crashes ────────────────────────────────────────
  // before: the way the car points while it is thrown across the track, t seconds in. after: from the wall, or from
  // where the throw ends, to the end of the crash, as u goes from 0 to 1. d is the side it is thrown to, k the way the
  // nose turns. Every one ends pointing straight ahead.
  const CRASHES = {
    // Tapped in the rear corner: the back steps out into a long sideways slide.
    slide: {before: (t, s) => s.k * 1.25 * ease(t / .6), after: (u, s) => s.k * (u < .6 ? 1.25 + .2 * Math.sin(u * 8) : 1.05 * (1 - ease((u - .6) / .26)) - .24 * Math.sin(Math.PI * clamp((u - .74) / .26, 0, 1))), off: .5},
    // Turned into the wall: nose in, a hard hit, then it bounces off and comes around.
    hook: {before: (t, s) => s.d * .85 * ease(t / .5), after: (u, s) => s.d * (.85 + (TURN - .85) * out(u, 2.1)), off: 1.7, hit: 1.4},
    // Side against the wall: a slap, a long grind, then it comes loose.
    slap: {before: (t, s) => s.d * .17 * ease(t / .3), after: (u, s) => s.d * (u < .5 ? .02 + .012 * Math.sin(s.t * 47) : -.6 * Math.sin(Math.PI * clamp((u - .5) / .34, 0, 1)) + .2 * Math.sin(Math.PI * clamp((u - .8) / .2, 0, 1))), grind: .5},
    // Hit at top speed: several fast spins that slow down on their own.
    spins: {before: (t, s) => s.d * 1.1 * Math.pow(clamp(t / VEER, 0, 1), 1.5), after: (u, s) => s.d * (1.1 + (TURN * s.turns - 1.1) * out(u, 1.8)), off: .8},
    // Caught in someone else's crash: a jolt, a small hop, half a spin, backwards for a moment, and round again.
    collected: {before: (t, s) => s.d * .6 * ease(t / .16), after: (u, s) => s.d * (u < .55 ? .6 + (Math.PI - .5) * out(u / .42, 2) : Math.PI + .1 + (Math.PI - .1) * ease((u - .55) / .45)), off: .6},
    // A blown tire: that corner drops, the car dives and weaves along on its rim.
    blown: {before: (t, s) => s.d * .24 * ease(t / .35), after: (u, s) => s.d * .24 * Math.cos(u * 10) * (1 - u), grind: .3},
    // Very fast and sideways: air gets under the car, and it slams back down on its wheels.
    lift: {before: (t, s) => s.d * 1.4 * ease(t / .7), after: (u, s) => s.d * (u < .46 ? 1.4 + u * .9 : 1.81 + (TURN - 1.81) * out((u - .46) / .54, 1.9)), off: .9, fly: [.06, .46]},
  };

  // A Party host tells every guest which crash it is, in the one byte a car's part of the race data leaves free, so all
  // screens show the same. In a crash: which one, the side, the nose's way, the turns, whether the throw is over, and
  // whether the wall was hit. Otherwise the last wobble: its side, how big, and a mark that changes with every new one.
  const TYPES = Object.keys(CRASHES), BYTES = 24, FREE = 8 + 23;
  function tell(car) {
    const s = car._show;
    if (!s) return 0;
    if (car.spinning && s.type) return TYPES.indexOf(s.type) + 1 | (s.d > 0) << 3 | (s.k > 0) << 4 | (s.turns === 3) << 5 | (s.spinAt !== null) << 6 | s.hit << 7;
    return (s.nudgeSide > 0) << 3 | (s.nudge || 0) << 4 | (s.nudges & 1) << 7;
  }
  const encode = P._lanEncode, receive = P.lanReceiveSnapshot, apply = P._lanApplyReplica;
  P._lanEncode = function () {
    const bytes = encode.call(this);
    if (this.reactive) this.cars.forEach((car, i) => { bytes[FREE + i * BYTES] = tell(car); });
    return bytes;
  };
  P.lanReceiveSnapshot = function (bytes) {
    const last = this._lanSnaps?.[this._lanSnaps.length - 1];
    receive.call(this, bytes);
    const now = this._lanSnaps?.[this._lanSnaps.length - 1];
    if (now && now !== last) { const all = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength); now.told = this.cars.map((_, i) => all[FREE + i * BYTES]); }
  };
  P._lanApplyReplica = function (time) {
    apply.call(this, time);
    // The same moment the game took the other marks from.
    const snaps = this._lanSnaps;
    let i = snaps.length - 1;
    while (i > 0 && snaps[i].t > time) i--;
    const a = snaps[i], b = snaps[i + 1], told = (b && clamp((time - a.t) / Math.max(1e-4, b.t - a.t), 0, 1) >= .5 ? b : a).told;
    this.cars.forEach((car, n) => { car._told = told?.[n] || 0; });
  };

  // Which one: what caused it, where the hit came from, how fast, and how close the wall is.
  function pick(engine, car, side, cause, R) {
    if (cause === 'blowout') return ['blown', side];
    if (cause === 'collected') return ['collected', side];
    const wall = engine.wallInnerX ?? engine.trackHalfWidth + .2, room = wall - side * car.x - 1.2, fast = car.speed / (226 * (engine.speedScale ?? 1));
    let from = null;
    for (const c of engine.cars) if (c !== car && Math.abs(c.z - car.z) < 6.5 && Math.abs(c.x - car.x) < 3.2 && (!from || Math.abs(c.z - car.z) < Math.abs(from.z - car.z))) from = c;
    const rear = from && from.z < car.z - 1.2, nose = rear ? Math.sign(from.x - car.x) || side : side;
    if (fast > .86 && rnd() < .08) return ['lift', side];
    if (room < 4) return [rear || rnd() < .35 ? 'hook' : 'slap', side];
    if (rear) return [room < 9 && rnd() < .55 ? 'hook' : 'slide', nose];
    const plain = fast > .8 ? ['spins', 'spins', 'slide', 'hook'] : ['slide', 'slide', 'hook', 'spins'], one = plain[rnd() * 4 | 0];
    return [one === R.last ? plain[(plain.indexOf(one) + 2) % 4] : one, nose];
  }

  // How a car is held while it is drawn: turn, lean, dive and height, each with some spring to it.
  const showOf = car => car._show ||= {t: 0, yaw: 0, roll: 0, rollV: 0, pitch: 0, pitchV: 0, y: 0, yV: 0, off: 0, lean: 0, drag: 0, grip: 0, left: 0, wobble: 0, wobbleT: 0};
  function start(engine, car, side, cause, told) {
    const R = engine.reactive, s = showOf(car), fast = car.speed / (226 * (engine.speedScale ?? 1));
    const [type, k] = told ? [TYPES[(told & 7) - 1], told & 16 ? 1 : -1] : R.force ? [R.force, side] : pick(engine, car, side, cause, R);
    R.last = type;
    R.seen[type] = (R.seen[type] || 0) + 1;
    Object.assign(s, {type, k, d: side, t: 0, spinAt: null, hit: false, slammed: false, turns: (told ? told & 32 : fast > .92) ? 3 : 2, yaw: wrap(car.mesh.rotation.y), left: 0, wobble: 0, on: true});
    knock(s, side, type === 'collected' ? 1 : .55, type === 'collected' ? 1.9 : 0);
    if (type === 'blown') s.pitchV += .9;
    felt(engine, car, 1);
  }
  function knock(s, side, much, up = 0) {
    s.rollV -= side * 1.3 * much;
    // Not left to chance, so it is the same on every screen.
    s.pitchV += ((TYPES.indexOf(s.type) * 5 + s.turns * 3 + (s.d > 0)) % 11 / 11 - .35) * .8 * much;
    if (up) { s.yV = Math.max(s.yV, up); s.y = Math.max(s.y, .001); }
    s.on = true;
  }
  // A hit that did not end in a crash: the car wobbles, and the driver saves it.
  function wobble(engine, car, side, much, told) {
    const s = showOf(car);
    if (engine.reactive.guest && !told) return;
    if (car.spinning || car.finished || car.dnf || s.wobble * Math.exp(-2.4 * s.wobbleT) > much * .6) return;
    Object.assign(s, {wobble: much, wobbleT: 0, wobbleSide: side, on: true, nudge: clamp(Math.round(much * 35), 1, 7), nudgeSide: side, nudges: (s.nudges || 0) + 1});
    s.rollV -= side * 3 * much;
  }

  // ── Hits ───────────────────────────────────────────────
  // What the driver feels: only the cars on this screen.
  function felt(engine, car, much) {
    const v = engine.reactive?.mine.includes(car) && !calm.matches && (car._view ||= {shake: 0, blur: 0, lean: 0, t: 0});
    if (!v) return;
    v.shake = Math.max(v.shake, much);
    v.blur = Math.max(v.blur, much);
  }
  const begin = P._beginCrash;
  P._beginCrash = function (car, side, cause) {
    const began = begin.call(this, car, side, cause);
    if (began && this.reactive) start(this, car, side || 1, cause);
    return began;
  };
  const rub = P._sideContact;
  P._sideContact = function (a, b, closing, pressure, dt, dir) {
    if (this.reactive && closing > 2.6) touched(this, a, b, closing, dir);
    return rub.call(this, a, b, closing, pressure, dt, dir);
  };
  function touched(engine, a, b, closing, dir) {
    const R = engine.reactive, much = clamp((closing - 1.5) / 11, .12, 1);
    for (const [car, side] of [[a, -dir], [b, dir]]) {
      if ((car._feltAt ?? -9) > R.t - .4) continue;
      car._feltAt = R.t;
      wobble(engine, car, side, .035 + .1 * much);
      felt(engine, car, .22 + .6 * much);
    }
  }
  const walls = P._resolveWalls;
  P._resolveWalls = function (dt) {
    const R = this.reactive;
    if (!R) return walls.call(this, dt);
    const before = R.wall ||= new Map();
    for (const car of this.cars) before.set(car, car._wallContact ? -1 : Math.abs((car.isPlayer ? car.lv : car.lvx) || 0));
    walls.call(this, dt);
    for (const car of this.cars) if (car._wallContact && before.get(car) >= 0) atWall(this, car, before.get(car));
  };
  function atWall(engine, car, speed) {
    const side = Math.sign(car.x) || 1, much = clamp(speed / 14, .1, 1);
    if ((car._wallAt ?? -9) > engine.reactive.t - .5) return;
    car._wallAt = engine.reactive.t;
    if (!car.spinning && speed > 1.5) wobble(engine, car, -side, .03 + .09 * much);
    felt(engine, car, .3 + .7 * much);
  }

  // ── Time ───────────────────────────────────────────────
  function step(engine, dt) {
    const R = engine.reactive;
    R.t += dt;
    R.dt += dt;
    for (const car of engine.cars) {
      // Nearly gone: the back steps out, and comes back.
      if (!car.spinning && car.sideStrain > 0) {
        const much = car.sideStrain / engine._crashThreshold(car);
        if (much > .55 && !car._saved) { car._saved = true; wobble(engine, car, Math.sign(car._show?.wobbleSide || car.lv || car.lvx || 1), .2); }
        else if (much < .2) car._saved = false;
      }
      const flat = car.wheels?.[0]?.scale.y < 1, s = car._show;
      if (flat && !s?.on) showOf(car).on = true;
      if (!s?.on) continue;
      advance(engine, car, s, dt, flat);
    }
    for (const car of R.mine) {
      const v = car._view ||= {shake: 0, blur: 0, lean: 0, t: 0};
      v.t += dt;
      v.shake *= Math.exp(-4.6 * dt);
      v.blur = Math.max(0, v.blur - dt * 2.4);
      v.lean = near(v.lean, calm.matches || car.finished ? 0 : clamp((car.lv || 0) / R3D.LAT_MAX, -1, 1), dt, 6);
    }
  }
  function advance(engine, car, s, dt, flat) {
    let lean = 0, off = 0;
    s.t += dt;
    if (s.type && car.spinning && !car.finished) {
      const kind = CRASHES[s.type];
      // The game says when the throw ends; the host passes it on to Party guests.
      const guest = engine.reactive.guest, thrown = guest ? !(car._told & 64) : car._crashPhase ? car._crashPhase === 'veer' : s.t < VEER;
      if (s.spinAt === null && !thrown) {
        s.spinAt = s.t;
        s.side = Math.sign(car.x) || 1;
        s.hit = guest ? !!(car._told & 128) : !!car._wallContact;
        if (s.hit) { const hard = kind.hit || 1; knock(s, -s.side, hard, s.type === 'lift' ? 0 : .9 * hard); s.pitchV += .5 * hard; felt(engine, car, .75 + .2 * hard); }
      }
      const u = s.spinAt === null ? 0 : clamp((s.t - s.spinAt) / SPIN, 0, 1);
      const aim = s.spinAt === null ? kind.before(s.t, s) : kind.after(u, s);
      s.yaw = near(s.yaw, aim, dt, 16);
      s.left = wrap(s.yaw - car.mesh.rotation.y);
      lean = .034 * Math.sin(s.yaw) * clamp(car.speed / 120, 0, 1);
      if (s.hit) {
        // Off the wall and back to where the race has the car; or flat along it.
        if (kind.off) off = -s.side * kind.off * Math.sin(Math.PI * Math.pow(u, .6)) * (clear(engine, car, -s.side, kind.off) ? 1 : 0);
        if (kind.grind) off = s.side * 4 * (1 - ease((u - kind.grind) / .3));
      }
      if (kind.fly && s.spinAt !== null) {
        const f = (u - kind.fly[0]) / (kind.fly[1] - kind.fly[0]);
        if (f > 0 && f < 1) { s.roll = -s.d * .66 * Math.sin(Math.PI * Math.pow(f, .85)); s.rollV = 0; s.y = 3.4 * f * (1 - f); s.yV = 0; }
        else if (f >= 1 && !s.slammed) {
          s.slammed = true;
          knock(s, s.d, 1.1, 1.5);
          s.pitchV += .8;
          felt(engine, car, 1);
          if (engine._fx) { engine._sparks(150, car.x, .08, car.z, car.speed, {up: 5, wide: 7, room: 1.6}); engine._puff(8, car.x, .3, car.z, car.speed * .7, {size: 1.3, grow: 4, much: .5, long: 1.6, room: 1.6}); }
          else engine._emitWallSparks(car.x, car.z, car.speed, 0, 40, true);
        }
      }
    } else if (s.type) {
      // Over: whatever is left of the turn eases into the way the car really points, with one small catch.
      s.type = null;
      s.left = wrap(s.yaw - car.mesh.rotation.y);
      s.wobble = .1; s.wobbleT = 0; s.wobbleSide = -s.d;
    }
    if (!s.type) {
      s.left *= Math.exp(-7 * dt);
      s.wobbleT += dt;
      s.yaw = 0;
    }
    s.drag = near(s.drag, flat ? 1 : 0, dt, 12);
    // The race measures cars a little smaller than they are drawn; in a crash the wall stops the whole car.
    s.grip = near(s.grip, s.type ? 1 : 0, dt, s.type ? 30 : 5);
    s.lean = near(s.lean, lean, dt, 7);
    s.off = near(s.off, off, dt, 9);
    // Springs for lean and dive; plain falling for height.
    s.rollV += (-150 * s.roll - 11 * s.rollV) * dt; s.roll += s.rollV * dt;
    s.pitchV += (-170 * s.pitch - 12 * s.pitchV) * dt; s.pitch += s.pitchV * dt;
    if (s.y > 0 || s.yV > 0) {
      s.yV -= 15 * dt; s.y += s.yV * dt;
      if (s.y <= 0) { s.y = 0; s.yV = s.yV < -1.2 ? -s.yV * .28 : 0; s.pitchV += .12; }
    }
    if (!s.type && !flat && s.wobble * Math.exp(-2.4 * s.wobbleT) < .003 && Math.abs(s.left) + Math.abs(s.roll) + Math.abs(s.pitch) + Math.abs(s.off) + Math.abs(s.lean) + s.y < .004) s.on = false;
  }
  // Nobody is beside the car on that side, so it has room to bounce that way.
  const clear = (engine, car, side, room) => !engine.cars.some(c => c !== car && !c.dnf && Math.abs(c.z - car.z) < 5.2 && (c.x - car.x) * side > 0 && (c.x - car.x) * side < room + 2.6);

  // Party guests hear of every crash and wobble from the host. What their own driver feels they work out themselves.
  function watch(engine) {
    const {cars} = engine;
    for (const car of cars) {
      const told = car._told || 0, crash = told & 7, mark = told >> 7, side = told & 8 ? 1 : -1;
      if (crash) { if (!car._toldCrash) start(engine, car, side, null, told); }
      else {
        if (told >> 4 & 7 && mark !== (car._toldMark || 0)) wobble(engine, car, side, (told >> 4 & 7) / 35, true);
        car._toldMark = mark;
      }
      car._toldCrash = !!crash;
      if (car._lanWall && !car._showWall) atWall(engine, car, car.spinning ? 12 : 5);
      car._showWall = car._lanWall;
    }
    const line = [...cars].sort((a, b) => b.z - a.z);
    for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length && line[i].z - line[j].z < R3D.CAR_SEP_Z * .9; j++) {
      const a = line[i], b = line[j], dx = b.x - a.x, dir = Math.sign(dx) || 1, closing = ((a.lv || 0) - (b.lv || 0)) * dir;
      if (Math.abs(dx) > 1 && Math.abs(dx) < R3D.CAR_SEP_X + .1 && closing > 2.6) touched(engine, a, b, closing, dir);
    }
  }

  const update = P._update, replica = P._updateReplica;
  P._update = function (dt) {
    const done = update.call(this, dt);
    if (this.reactive && !this.paused) step(this, dt);
    return done;
  };
  P._updateReplica = function (dt) {
    const done = replica.call(this, dt);
    if (this.reactive) { watch(this); step(this, dt); }
    return done;
  };

  // ── Drawing ────────────────────────────────────────────
  function pose(engine) {
    const R = engine.reactive, wall = engine.wallInnerX ?? (engine.trackHalfWidth ?? R3D.HALF_W) + .2;
    R.due = false;
    R.held.length = 0;
    for (const car of engine.cars) {
      const s = car._show;
      if (!s?.on || !car.mesh.visible) continue;
      const {rotation: r, position: p} = car.mesh;
      R.held.push([car, r.x, r.y, r.z, p.x, p.y, car._wallPoint]);
      let yaw = r.y + s.left, roll = r.z + s.roll + s.lean, pitch = r.x + s.pitch;
      if (!s.type) yaw += (s.wobbleSide || 1) * s.wobble * Math.sin(s.wobbleT * 10.5) * Math.exp(-2.4 * s.wobbleT);
      // Tires stay on the road: past a small lean the car comes up onto the side it leans on.
      let y = s.y + Math.max(0, Math.abs(Math.sin(roll)) - Math.max(.012, Math.abs(r.z))) * .95 + Math.max(0, Math.abs(Math.sin(pitch)) - .015) * 1.6;
      if (s.drag > .01) {
        const at = car.wheels[0].position, drop = .075 * s.drag * (1 + .1 * Math.sin(s.t * 60));
        roll -= Math.sign(at.x) * drop / Math.max(.6, Math.abs(at.x));
        pitch += Math.sign(at.z) * drop / Math.max(1, Math.abs(at.z));
      }
      r.set(pitch, yaw, roll, 'YXZ');
      p.x += s.off;
      p.y += y;
      const side = Math.sign(p.x) || 1, limit = Math.max(0, wall - engine._wallExtent(car, side) * (1 + (car.mesh.scale.x - 1) * s.grip));
      if (side * p.x > limit) p.x = side * limit;
    }
  }
  function letGo(engine) {
    for (const [car, x, y, z, px, py, point] of engine.reactive.held) {
      car.mesh.rotation.set(x, y, z, 'XYZ');
      car.mesh.position.x = px;
      car.mesh.position.y = py;
      car._wallPoint = point;
    }
    engine.reactive.held.length = 0;
  }

  const eye = new THREE.Vector3(), looking = new THREE.Quaternion(), ahead = new THREE.Vector3();
  // The driver's camera for this one picture.
  function hold(engine, camera, car) {
    const v = car._view, roof = car.cameraView === 2;
    if (car._after?.party) return;
    if (roof && car._show?.on) {
      // It is bolted to the roof, so it goes where the car is drawn.
      const height = engine.isGrassroots ? 1.46 : 1.42, front = engine.isGrassroots ? .49 : .44;
      car.mesh.updateWorldMatrix(true, false);
      car.mesh.localToWorld(camera.position.set(.29, height, front));
      camera.lookAt(car.mesh.localToWorld(ahead.set(.29, height - 2.6, front + 28)));
    }
    if (!v || calm.matches) return;
    const n = (a, b) => Math.sin(v.t * a) * .6 + Math.sin(v.t * b + 1.3) * .4, much = v.shake * v.shake * .55 + v.shake * .45, part = roof ? .22 : 1;
    camera.position.x += much * part * .3 * n(71, 113) - (roof ? 0 : v.lean * .55);
    camera.position.y += much * part * .2 * n(89, 131);
    camera.rotateZ(-v.lean * (roof ? .022 : .042) + much * .03 * n(63, 97));
    camera.rotateX(much * .014 * n(79, 121));
    if (!roof) camera.rotateY(v.lean * .022);
  }

  // The blur: the finished picture drawn over itself, pulled away from where the road disappears. Only right after a hit.
  function smear(engine, draw, much) {
    const r = engine.renderer, gl = r.getContext(), R = engine.reactive, box = r.getCurrentViewport(R.box ||= new THREE.Vector4()), w = Math.round(box.z), h = Math.round(box.w);
    if (!R.blur) {
      const material = new THREE.ShaderMaterial({
        uniforms: {from: {value: null}, much: {value: 0}, push: {value: new THREE.Vector2()}}, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'varying vec2 at; void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `uniform sampler2D from; uniform float much; uniform vec2 push; varying vec2 at;
          void main(){
            vec2 out_=at-vec2(.5,.56); float edge=smoothstep(.04,.62,length(out_)); vec2 pull=out_*much*.17*edge+push*(.35+.65*edge);
            float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec3 sum=vec3(0.);
            for(int i=0;i<TAPS;i++) sum+=texture2D(from,clamp(at-pull*((float(i)+grain)/float(TAPS)-.35),.001,.999)).rgb;
            gl_FragColor=vec4(sum/float(TAPS),1.);
          }`,
        defines: {TAPS: engine.graphicsMode === 'high' ? 14 : 8},
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), scene = new THREE.Scene();
      quad.frustumCulled = false;
      scene.add(quad);
      R.blur = {material, quad, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), kept: new Map()};
    }
    const B = R.blur, key = w + 'x' + h;
    let picture = B.kept.get(key);
    if (!picture) {
      if (B.kept.size > 1) { for (const t of B.kept.values()) t.dispose(); B.kept.clear(); }
      picture = new THREE.DataTexture(null, w, h, gl.getContextAttributes().alpha ? THREE.RGBAFormat : THREE.RGBFormat);
      picture.minFilter = picture.magFilter = THREE.LinearFilter;
      picture.needsUpdate = true;
      B.kept.set(key, picture);
    }
    r.copyFramebufferToTexture(new THREE.Vector2(box.x, box.y), picture);
    B.material.uniforms.from.value = picture;
    B.material.uniforms.much.value = much;
    B.material.uniforms.push.value.set(Math.sin(R.t * 71) * .016 * much, Math.cos(R.t * 53) * .009 * much);
    const clear = r.autoClear;
    r.autoClear = false;
    draw.call(r, B.scene, B.camera);
    r.autoClear = clear;
  }

  // Set up at the second frame. The first is drawn while the race is still being put together, before Max is in place.
  function setUp(engine) {
    engine.reactive = !engine.preview && engine.renderer && raceExperience() === 'reactive' ? {t: 0, dt: 0, seen: {}, held: [], due: false, guest: engine.lan?.role === 'guest', mine: [engine.player, engine.player2].filter(Boolean)} : null;
    if (!engine.reactive) return;
    const r = engine.renderer, draw = r.render;
    r.render = (scene, camera) => {
      const R = engine.reactive;
      if (scene !== engine.scene || r.getRenderTarget() || camera !== engine.camera || !R.looping) return draw.call(r, scene, camera);
      if (R.due) pose(engine);
      eye.copy(camera.position);
      looking.copy(camera.quaternion);
      hold(engine, camera, engine.player);
      draw.call(r, scene, camera);
      camera.position.copy(eye);
      camera.quaternion.copy(looking);
      const v = engine.player._view;
      if (v?.blur > .03 && !calm.matches && !engine.paused) smear(engine, draw, ease(v.blur));
    };
  }
  const dual = P._renderDual;
  P._renderDual = function (dt) {
    if (this.reactive?.due) pose(this);
    return dual.call(this, dt);
  };
  const loop = P._loop;
  P._loop = function () {
    if (!this._drawnOnce) { this._drawnOnce = true; return loop.call(this); }
    if (this.reactive === undefined) setUp(this);
    const R = this.reactive;
    if (!R) return loop.call(this);
    R.due = R.looping = true;
    try { return loop.call(this); } finally { R.looping = false; letGo(this); }
  };

  const destroy = P.destroy;
  P.destroy = function () {
    const B = this.reactive?.blur;
    if (B) { for (const t of B.kept.values()) t.dispose(); B.material.dispose(); B.quad.geometry.dispose(); }
    return destroy.call(this);
  };
})();
