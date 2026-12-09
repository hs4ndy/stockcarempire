// LAN race responsibilities for the shared race engine.
// Host: runs the whole race, applies each remote driver's keys and streams
// compact snapshots. Guest: draws the host's race from those snapshots,
// slightly in the past so motion stays smooth, and sends its own keys.
(() => {
  const SNAPSHOT_HZ = 30;
  const HEADER_BYTES = 8;
  const CAR_BYTES = 24;
  const FIELDS = 11;              // decoded floats per car
  const INTERP_DELAY = 0.1;       // seconds behind the host clock
  const EXTRAPOLATE_MAX = 0.15;   // never guess further ahead than this
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const int16 = v => clamp(Math.round(v || 0), -32767, 32767);
  const byte = v => clamp(Math.round(v || 0), 0, 255);

  class Methods {
  _buildLanCars() {
    const field = this.config.lanField;
    const rows = Math.ceil(field.length / 2), slots = [];
    for (let r = 0; r < rows; r++) {
      const baseZ = (rows - 1 - r) * R3D.GRID_SPACING;
      slots.push({ x: -3.5, z: baseZ }, { x: 3.5, z: baseZ - 1.6 });
    }
    for (const entry of field) {
      const slot = slots[entry.s] || slots[0];
      const human = !!entry.h;
      const car = this._makeCar(slot.x, slot.z, {
        entrantId: entry.e, color: entry.c, number: entry.num,
        power: clamp(entry.pw ?? 0.75, 0.25, 0.99),
        isPlayer: human, isTeammate: false, appearance: entry.a, label: entry.n,
      });
      car.raceHealth = 100;
      car.lanHuman = human;
      car.lanDevice = entry.h || null;
      this.cars.push(car);
    }
    this.player = this.cars.find(c => c.entrantId === this.lan.localEntrantId) || this.cars[0];
    for (const car of this.cars) car.lanRemote = car.lanHuman && car !== this.player;
    this.remoteHumans = this.lan.role === 'host'
      ? this.cars.filter(c => c.lanRemote).map(car => ({ car, keys: { a: false, d: false, s: false } }))
      : [];
    this._newsGrid = Object.fromEntries([...this.cars].sort((a, b) => b.z - a.z).map((c, i) => [c.entrantId, i + 1]));
    this._startingPos = this._newsGrid[this.player.entrantId];
  }

  // Run a player-only step for one remote driver, then restore the local one.
  _withHuman(human, callback) {
    const player = this.player, keys = this.keys, shake = this.camShake;
    try { this.player = human.car; this.keys = human.keys; return callback(); }
    finally { this.player = player; this.keys = keys; this.camShake = shake; }
  }

  _lanEngineReady() {
    const el = document.getElementById('r3d-countdown');
    if (el) { delete el.dataset.phase; el.textContent = 'Waiting for every driver to load…'; }
    this.lan.onReady?.(this);
  }

  // Guest: lights arrive from the host so every screen goes green together.
  _lanShowLights(seconds) {
    if (this._disposed || this.done) return;
    this.paceMode = seconds > 0;
    this.racing = seconds === 0;
    if (!seconds) this._lanGreenShown = true;
    this._renderStartLights(seconds);
  }

  // Finished cars roll on past the line instead of stopping on it. They ease
  // off only a little, so later finishers rarely run through them.
  _lanCoastFinished(dt) {
    for (const car of this.cars) {
      if (!car.finished || car.dnf) continue;
      car._lanCoast ??= Math.max(40, car.speed * 0.8);
      car.speed = Math.max(car._lanCoast, car.speed - 8 * dt);
      car.z += car.speed * dt;
      car.mesh.position.z = car.z;
    }
  }

  _lanHumansRacing() {
    return this.cars.filter(c => c.lanHuman && !c.finished && !c.dnf).length;
  }

  _lanAfterFinish(crossed) {
    if (crossed.includes(this.player)) this._lanFinishPanel(this.finishOrder.indexOf(this.player) + 1);
    this._lanCheckComplete();
  }

  _lanCheckComplete() {
    if (this.done || !this.racing) return;
    const left = this._lanHumansRacing();
    if (this.player.finished) this._lanWaitingText(left);
    if (left) return;
    this.done = true;
    this._updateOrder(this.finishOrder.indexOf(this.player) + 1, this.cars.length);
    this.lan.onComplete?.(this.finalOrder());
  }

  _lanFinishPanel(pos) {
    const el = document.getElementById('r3d-finish');
    if (!el) return;
    const victory = pos === 1;
    el.innerHTML = `<div class="r3d-finish-box r3d-lan-finish${victory ? ' is-victory' : ''}" role="status">
      ${victory ? '<div class="victory-checker" aria-hidden="true"><svg width="160" height="24" viewBox="0 0 160 24"><path fill="#f5f5f2" d="M0 0h20v12H0zM40 0h20v12H40zM80 0h20v12H80zM120 0h20v12H120zM20 12h20v12H20zM60 12h20v12H60zM100 12h20v12H100zM140 12h20v12H140z"/></svg></div><div class="victory-title">RACE WINNER</div>' : ''}
      <div class="r3d-finish-pos">${pos}${ordinal(pos)} Place</div>
      <div class="r3d-finish-msg" id="r3d-lan-wait">Waiting for the other drivers to finish</div>
    </div>`;
    el.style.display = 'flex';
  }

  _lanWaitingText(left) {
    const el = document.getElementById('r3d-lan-wait');
    if (!el) return;
    const text = left > 0 ? `Waiting for ${left} ${left === 1 ? 'driver' : 'drivers'} to finish` : 'Final results coming up';
    if (el.textContent !== text) el.textContent = text;
  }

  // ── Host ────────────────────────────────────────────────────
  lanSetInput(deviceId, bits) {
    const human = this.remoteHumans?.find(h => h.car.lanDevice === deviceId);
    if (!human) return;
    human.keys.a = !!(bits & 1);
    human.keys.d = !!(bits & 2);
    human.keys.s = !!(bits & 4);
  }

  // A driver who leaves mid-race hands the car to the AI.
  lanDropHuman(deviceId) {
    const index = (this.remoteHumans || []).findIndex(h => h.car.lanDevice === deviceId);
    if (index < 0) return;
    const car = this.remoteHumans[index].car;
    this.remoteHumans.splice(index, 1);
    car.isPlayer = false;
    car.lanHuman = false;
    car.lanRemote = false;
    car.lvx = clamp(car.lv || 0, -R3D.AI_LAT_MAX, R3D.AI_LAT_MAX);
    car.targetX = car.x;
    car.laneTimer = 0;
    this._lanCheckComplete();
  }

  _lanHostTick(dt) {
    this._lanSnapAcc = (this._lanSnapAcc || 0) + dt;
    if (this._lanSnapAcc < 1 / SNAPSHOT_HZ) return;
    this._lanSnapAcc = Math.min(this._lanSnapAcc - 1 / SNAPSHOT_HZ, 1 / SNAPSHOT_HZ);
    this.lan.broadcast?.(this._lanEncode());
  }

  _lanEncode() {
    const cars = this.cars;
    const bytes = new Uint8Array(HEADER_BYTES + cars.length * CAR_BYTES);
    const view = new DataView(bytes.buffer);
    view.setUint8(0, 0x53);
    view.setUint8(1, 1);
    view.setUint8(2, (this.paceMode ? 1 : 0) | (this.racing ? 2 : 0) | (this.done ? 4 : 0));
    view.setUint8(3, cars.length);
    view.setFloat32(4, this._lanTime || 0, true);
    let o = HEADER_BYTES;
    for (const car of cars) {
      const r = car.mesh.rotation;
      view.setFloat32(o, car.x, true);
      view.setFloat32(o + 4, car.z, true);
      view.setUint16(o + 8, clamp(Math.round(car.speed * 100), 0, 65535), true);
      view.setInt16(o + 10, int16(wrapAngle(r.y) * 10000), true);
      view.setInt16(o + 12, int16(r.z * 10000), true);
      view.setInt16(o + 14, int16(r.x * 10000), true);
      view.setInt16(o + 16, int16((car.isPlayer ? car.lv : car.lvx) * 500), true);
      view.setUint8(o + 18, byte((car.draftMomentum || 0) * 5));
      view.setUint8(o + 19, byte((car.pushStrength || 0) * 250));
      view.setUint8(o + 20, byte((car.raceHealth ?? 100) * 2));
      view.setUint8(o + 21, (car.finished ? 1 : 0) | (car.dnf ? 2 : 0) | (car.spinning ? 4 : 0) |
        (car._wallContact ? 8 : 0) | (car.wheels?.[0]?.scale.y < 1 ? 16 : 0) | (car.lanHuman ? 32 : 0));
      view.setUint8(o + 22, car.finished ? byte(this.finishOrder.indexOf(car) + 1) : 0);
      o += CAR_BYTES;
    }
    return bytes;
  }

  // ── Guest ───────────────────────────────────────────────────
  lanReceiveSnapshot(bytes) {
    if (this._disposed || !bytes || bytes.byteLength < HEADER_BYTES) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint8(0) !== 0x53 || view.getUint8(1) !== 1) return;
    const count = view.getUint8(3);
    if (count !== this.cars.length || bytes.byteLength < HEADER_BYTES + count * CAR_BYTES) return;
    const t = view.getFloat32(4, true);
    const snaps = this._lanSnaps || (this._lanSnaps = []);
    if (snaps.length && t <= snaps[snaps.length - 1].t) return;
    const data = new Float32Array(count * FIELDS);
    let o = HEADER_BYTES;
    for (let i = 0; i < count; i++, o += CAR_BYTES) {
      const k = i * FIELDS;
      data[k] = view.getFloat32(o, true);
      data[k + 1] = view.getFloat32(o + 4, true);
      data[k + 2] = view.getUint16(o + 8, true) / 100;
      data[k + 3] = view.getInt16(o + 10, true) / 10000;
      data[k + 4] = view.getInt16(o + 12, true) / 10000;
      data[k + 5] = view.getInt16(o + 14, true) / 10000;
      data[k + 6] = view.getInt16(o + 16, true) / 500;
      data[k + 7] = view.getUint8(o + 18) / 5;
      data[k + 8] = view.getUint8(o + 19) / 250;
      data[k + 9] = view.getUint8(o + 20) / 2;
      data[k + 10] = view.getUint8(o + 21) | (view.getUint8(o + 22) << 8);
    }
    snaps.push({ t, flags: view.getUint8(2), data });
    if (snaps.length > 40) snaps.shift();
    // The fastest recent arrival best describes the host clock.
    const now = performance.now() / 1000;
    const samples = this._lanClock || (this._lanClock = []);
    samples.push(t - now);
    if (samples.length > 45) samples.shift();
    this._lanOffsetTarget = Math.max(...samples);
    if (this._lanOffset === undefined || Math.abs(this._lanOffsetTarget - this._lanOffset) > 0.5) this._lanOffset = this._lanOffsetTarget;
    this._lanLastSnap = now;
  }

  _updateReplica(dt) {
    const now = performance.now() / 1000;
    if (this._lanSnaps?.length) {
      this._lanOffset += (this._lanOffsetTarget - this._lanOffset) * Math.min(1, dt * 2);
      this._lanApplyReplica(now + this._lanOffset - INTERP_DELAY);
      // A device that loaded late missed the lights: show the green flag now.
      if (this.racing && !this._lanGreenShown) { this._lanGreenShown = true; this._renderStartLights(0); }
    }
    this._animateCars(dt);
    this._lanGuestEffects(dt);
    this._stepWallSparks(dt);
    this._updateCamera(dt);
    this._updateHUD(dt);
    this._lanSendInput();
    if (this.player.finished && !this._lanFinishShown) {
      this._lanFinishShown = true;
      this._lanFinishPanel(this.player._lanRank || this.finishOrder.indexOf(this.player) + 1);
    }
    if (this._lanFinishShown) this._lanWaitingText(this._lanHumansRacing());
    if (this._lanLastSnap && now - this._lanLastSnap > 1.5 && now - (this._lanStallWarned || 0) > 3) {
      this._lanStallWarned = now;
      this._warn('Waiting for the host…');
    }
  }

  _lanApplyReplica(renderTime) {
    const snaps = this._lanSnaps;
    // Newest snapshot at or before the render time; the oldest if none is.
    let index = 0;
    for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].t <= renderTime) { index = i; break; }
    if (index > 1) { snaps.splice(0, index - 1); index = 1; }
    const a = snaps[index], b = snaps[index + 1] || null;
    const alpha = b ? clamp((renderTime - a.t) / Math.max(1e-4, b.t - a.t), 0, 1) : 0;
    const ahead = b ? 0 : clamp(renderTime - a.t, 0, EXTRAPOLATE_MAX);
    const A = a.data, B = b?.data;
    for (let n = 0; n < this.cars.length; n++) {
      const car = this.cars[n], k = n * FIELDS;
      const mix = j => B ? A[k + j] + (B[k + j] - A[k + j]) * alpha : A[k + j];
      let x = mix(0), z = mix(1);
      if (ahead) { z += A[k + 2] * ahead; x += A[k + 6] * ahead; }
      let turn = B ? B[k + 3] - A[k + 3] : 0;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;
      car.x = x; car.z = z;
      car.speed = mix(2);
      car.lv = car.lvx = mix(6);
      car.mesh.position.set(x, 0, z);
      car.mesh.rotation.set(mix(5), A[k + 3] + turn * alpha, mix(4));
      car.draftMomentum = car.draftBoost = mix(7);
      car.pushStrength = mix(8);
      car.raceHealth = mix(9);
      const packed = (B && alpha >= 0.5 ? B : A)[k + 10];
      const flags = packed & 255;
      const wasSpinning = car.spinning;
      car.finished = !!(flags & 1);
      car.dnf = !!(flags & 2);
      car.spinning = !!(flags & 4);
      car._lanWall = !!(flags & 8);
      car.lanHuman = !!(flags & 32);
      car._lanRank = packed >> 8;
      if (flags & 16 && car.wheels?.[0] && car.wheels[0].scale.y === 1) car.wheels[0].scale.set(1, .55, .8);
      if (car === this.player && car.spinning && !wasSpinning) this.camShake = Math.max(this.camShake || 0, .5);
    }
    this.finishOrder = this.cars.filter(c => c._lanRank).sort((p, q) => p._lanRank - q._lanRank);
    const header = (B && alpha >= 0.5 ? b : a).flags;
    this.paceMode = !!(header & 1);
    this.racing = !!(header & 2);
  }

  // Sparks are drawn locally from the host's wall-contact flags.
  _lanGuestEffects(dt) {
    if (!this.scene) return;
    const wall = this.wallInnerX ?? (this.trackHalfWidth ?? R3D.HALF_W) + 0.2;
    for (const car of this.cars) {
      car._sparkWait = Math.max(0, (car._sparkWait || 0) - dt);
      if (!car._lanWall || car.speed <= 25 || car._sparkWait || Math.abs(car.z - this.player.z) > 200) {
        car._lanWallBefore = car._lanWall;
        continue;
      }
      const side = Math.sign(car.x) || 1;
      this._emitWallSparks(side * wall, car.z, car.speed, side, car._lanWallBefore ? 12 : 36);
      if (car === this.player && !car._lanWallBefore) this.camShake = Math.max(this.camShake || 0, .25);
      car._lanWallBefore = true;
      car._sparkWait = 0.025;
    }
  }

  _lanSendInput() {
    const bits = (this.keys.a ? 1 : 0) | (this.keys.d ? 2 : 0) | (this.keys.s ? 4 : 0);
    const now = performance.now();
    if (bits === this._lanSentBits && now - (this._lanSentAt || 0) < 250) return;
    this._lanSentBits = bits;
    this._lanSentAt = now;
    this.lan.sendInput?.(bits);
  }
  }
  for (const name of Object.getOwnPropertyNames(Methods.prototype)) {
    if (name !== 'constructor') Object.defineProperty(Race3DEngine.prototype, name,
      Object.getOwnPropertyDescriptor(Methods.prototype, name));
  }
})();
