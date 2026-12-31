// The same driving for less work. Preview only, after js/preview/speed.js.
// With 40 cars the drivers were the biggest job after drawing: 120 times a second every car looked at every other one, for
// the draft and for a free lane. Most are too far away to matter, so they are passed over first. The race itself comes out
// exactly the same, but for the small differences between the makers' cars and the smaller gaps drivers take on All-Out.
(() => {
  const P = Race3DEngine.prototype;

  // Win Test on the main menu: the other driver is on the brakes the whole way.
  const wanted = P._postCrashTarget;
  P._postCrashTarget = function (car, pace) { return wanted.call(this, car, this.config?.braking && !car.isPlayer ? Math.min(pace, 45 * (this.speedScale ?? 1)) : pace); };

  // The game's draft, where a car only looks at the cars ahead that its draft reaches.
  P._calcDraft = function (dt) {
    const active = this.cars.filter(c => !c.dnf && !c.finished && !c.spinning).sort((a, b) => b.z - a.z);
    for (const car of this.cars) {
      car.towStrength = car.pushStrength = car.receivedPush = 0;
      car.chainLen = 1;
      car._wakeLeader = null;
      car._pushTarget = 0;
      car._draftDepth = 1;
      if (car.dnf || car.finished || car.spinning) car.draftBoost = car.draftMomentum = car._draftCarryMomentum = car._draftCarryTimer = 0;
    }

    const bonus = R3D.PUSH_BONUS, reach = R3D.DRAFT_Z, wide = Math.max(R3D.DRAFT_X, R3D.PUSH_X, 1.6), trains = new Map();
    let first = 0;
    for (let i = 0; i < active.length; i++) {
      const car = active[i];
      while (active[first].z - car.z >= reach) first++;
      for (let k = first; k < i; k++) {
        const other = active[k];
        if (other.z <= car.z) break;
        if (Math.abs(other.x - car.x) >= wide) continue;
        const wake = r3dWake(car, other), push = wake.push * bonus;
        if (wake.tow > car.towStrength) { car.towStrength = wake.tow; car._wakeLeader = other; }
        if (wake.push > car.pushStrength) car.pushStrength = wake.push;
        if (push > car._pushTarget) car._pushTarget = push;
        if (push * .75 > other.receivedPush) other.receivedPush = push * .75;
      }
      const leader = car._wakeLeader;
      car._draftDepth = leader ? (leader._draftDepth || 1) + 1 : 1;
      car._trainRoot = leader && leader.z - car.z < R3D.CHAIN_LINK_Z && car.towStrength > .55 ? leader._trainRoot : car;
      trains.set(car._trainRoot, (trains.get(car._trainRoot) || 0) + 1);
    }

    const strong = ['semipro', 'pro', 'allout'].includes(this.diff.id || this.config?.difficulty) ? 1.10 : 1, aiDraft = this.diff.aiDraft ?? 1;
    for (const car of active) {
      car.chainLen = trains.get(car._trainRoot);
      const chain = R3D.CHAIN_MAX * (1 - Math.exp(-(car.chainLen - 1) / 3));
      const raw = car.towStrength * R3D.DRAFT_BOOST + car._pushTarget + chain + car.receivedPush;
      const gain = car.isPlayer ? R3D.PLAYER_DRAFT_STRENGTH * strong : 1;
      let target = Math.min(R3D.AERO_MAX * gain * (car.isPlayer ? 1 : aiDraft), raw * gain * (car.isPlayer ? this.diff.playerDraft : aiDraft));
      const before = car.draftMomentum || 0;
      if (car.towStrength > .12 || car.pushStrength > .12 || car.receivedPush > 1) {
        car._draftCarryMomentum = before;
        car._draftCarryTimer = car._draftCarryDuration = R3D.DRAFT_CARRY;
      } else if ((car._draftCarryTimer || 0) > 0 && (car._draftCarryMomentum || 0) > 8) {
        car._draftCarryTimer = Math.max(0, car._draftCarryTimer - dt);
        target = Math.max(target, car._draftCarryMomentum * (.72 + car._draftCarryTimer / (car._draftCarryDuration || R3D.DRAFT_CARRY) * .28));
      }
      car.draftMomentum = before + (target - before) * (1 - Math.exp(-(target > before ? R3D.DRAFT_BUILD : R3D.DRAFT_RELEASE) * dt));
      car.draftBoost = car.draftMomentum;
    }
  };

  // What sets the makers' cars apart (js/preview/makers.js). A car's raw speed counts in clean air and fades out as it
  // picks up a draft, where the cars that draft better get their share back.
  const aeroPace = P._aeroPace;
  P._aeroPace = function (car) {
    const pace = aeroPace.call(this, car);
    return car.edge ? pace * (1 + car.edge.draft) + R3D.SPEED_BASE * car.edge.speed * clamp(1 - pace / (R3D.AERO_MAX * .6), 0, 1) : pace;
  };

  // The game's lane check, which first passes over every car that is and stays clear ahead or behind.
  P._laneSafe = function (car, x) {
    if (Math.abs(x) > (this.trackHalfWidth ?? R3D.HALF_W) - 1.4) return false;
    const low = Math.min(car.x, x) - R3D.CAR_SEP_X - .25, high = Math.max(car.x, x) + R3D.CAR_SEP_X + .25, cars = this.cars, room = this.diff.id === 'allout' ? 5.6 : 9;
    for (let i = 0; i < cars.length; i++) {
      const other = cars[i], dz = other.z - car.z;
      if (!(dz > -room && dz < room)) {
        const future = dz + (other.speed - car.speed) * .9;
        if (!(future > -room && future < room)) continue;
      }
      if (other === car || other.dnf || other.finished || !(other.x > low && other.x < high)) continue;
      // Leaving a lane beside a car opens the gap to it, so that car never blocks the way out.
      if (Math.abs(other.x - car.x) < R3D.CAR_SEP_X && Math.abs(x - other.x) > R3D.CAR_SEP_X + .4 &&
          ((x - car.x) * (car.x - other.x) >= 0 || (Math.abs(other.x - car.x) < .35 && Math.abs(dz) > R3D.CAR_SEP_Z * .8))) continue;
      return false;
    }
    return true;
  };

  // The game's choice of line. It only works out the free lanes, and who is around, once a decision needs them.
  const live = (c, car) => c !== car && !c.dnf && !c.finished && !c.spinning;
  let choice = 0;
  P._chooseAILine = function (car, aggro, dt) {
    const cars = this.cars, wide = (this.trackHalfWidth ?? R3D.HALF_W) - 1.4, step = R3D.LANE_STEP + .6;
    let lanes = null;
    const free = () => lanes ||= [car.x - step, car.x + step].filter(x => this._laneSafe(car, x));
    const best = () => { const score = new Map(free().map(x => [x, this._scoreLane(car, x, aggro)])); return free().sort((a, b) => score.get(b) - score.get(a))[0]; };
    const go = (x, tactic, time) => { car.targetX = x; car._tactic = tactic; car.tacticTimer = car.laneTimer = time; };
    const ahead = Math.max(90, car.speed * 2), inWay = w => w.z > car.z && w.z - car.z < ahead && Math.abs(w.x - car.x) < 3.5;
    let hazard = this.wrecks.find(inWay);
    for (let i = 0; i < cars.length && !hazard; i++) if (cars[i].spinning && cars[i] !== car && inWay(cars[i])) hazard = cars[i];
    car.laneTimer = (car.laneTimer || 0) - dt;
    car.tacticTimer = (car.tacticTimer || 0) - dt;
    if (hazard) {
      const safe = free().filter(x => Math.abs(x - hazard.x) > 3);
      if (safe.length) {
        car.targetX = safe.sort((a, b) => Math.abs(b - hazard.x) - Math.abs(a - hazard.x))[0];
        car._tactic = 'avoid';
        car.tacticTimer = 1.4;
      }
      return;
    }

    // How long this car has ridden bumper to bumper with each other car.
    const partners = car._partnerships ||= new Map(), touch = R3D.PUSH_Z + 3, now = ++choice;
    let ride = 0;
    for (let i = 0; i < cars.length; i++) {
      const other = cars[i], dz = car.z - other.z;
      if (!(dz < touch && dz > -touch && Math.abs(car.x - other.x) < R3D.PUSH_X && live(other, car))) continue;
      let record = partners.get(other);
      if (!record) partners.set(other, record = {time: 0, apart: 0, seen: 0});
      record.time += dt;
      record.apart = 0;
      record.seen = now;
      if (record.time > ride) ride = record.time;
    }
    for (const [other, record] of partners) {
      if (record.seen === now) continue;
      record.apart += dt;
      if (record.apart > 2) record.time = Math.max(0, record.time - dt * .25);
      if (!record.time) partners.delete(other);
    }
    car._rideTime = ride;
    const leaving = car._tactic === 'breakaway' && car.tacticTimer > 0;
    if (ride >= (this.diff.rideLimit ?? 6) && !leaving && free().length) return go(best(), 'breakaway', 2.6);
    if (leaving) {
      if (this._laneSafe(car, car.targetX)) return;
      go(car.x, null, 0);
    }

    if (!(car.tacticTimer > 0 && ['pass', 'avoid', 'defend'].includes(car._tactic)) && this._wantsTrain(car)) {
      const solo = this._naturalAIPace(car) * (this.speedScale ?? 1), reach = R3D.DRAFT_Z * 1.4;
      let partner = null, least = Infinity, pushed = false;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i], dz = c.z - car.z, side = Math.abs(c.x - car.x);
        if (dz > 0 && dz < reach && side < 6 && c.speed > solo - 8 && car.speed - c.speed < 10 && live(c, car)) {
          const price = dz + side * 12 - Math.min(12, c.speed - solo) * 2;
          if (price < least && (side < .35 || this._laneSafe(car, c.x))) { partner = c; least = price; }
        } else if (dz < 0 && dz > -28 && side < 2.5 && c.speed >= car.speed - 2 && live(c, car)) pushed = true;
      }
      if (partner) return go(clamp(partner.x, -wide, wide), partner.z - car.z < touch ? 'push' : 'join', .8);
      if (pushed) return go(car.x, 'receive', .8);
    }

    if (car._tactic && car.tacticTimer > 0) {
      if (Math.abs(car.targetX - car.x) > .2 && !this._laneSafe(car, car.targetX)) {
        car.targetX = car.x;
        car._tactic = null;
        car.laneTimer = .65;
      }
      return;
    }
    car._tactic = null;
    if (car.laneTimer > 0) return;

    const front = cars.filter(c => c.z > car.z && Math.abs(c.x - car.x) < R3D.CAR_SEP_X && live(c, car)).sort((a, b) => a.z - b.z)[0];
    const craft = this.diff.racecraft || 0, nerve = car.raceNerve || 1, closing = front ? car.speed - front.speed : 0;
    const run = closing > (3.05 - aggro * 1.45 - craft * .45) / nerve || (car.draftMomentum > 15 && closing > -.7 && aggro > .32);
    if (run && (front ? front.z - car.z : Infinity) < clamp(8 + Math.max(0, closing) * (R3D.DRAFT_CARRY + 1.2), 12, 28) && free().length) return go(best(), 'pass', 3.8 - aggro * .8);

    if (aggro * nerve + craft * .25 > .7) {
      const block = c => clamp(car.x + clamp(c.x - car.x, -R3D.BLOCK_MAX, R3D.BLOCK_MAX), -wide, wide);
      const chaser = cars.filter(c => car.z - c.z > R3D.CAR_SEP_Z && car.z - c.z < R3D.BLOCK_Z * (1 + craft * .5) && c.speed > car.speed + 2 - craft && Math.abs(c.x - car.x) > .7 && live(c, car) && this._laneSafe(car, block(c)))
        .sort((a, b) => (car.z - a.z) / (a.speed - car.speed) - (car.z - b.z) / (b.speed - car.speed))[0];
      if (chaser) return go(block(chaser), 'defend', R3D.TACTIC_COMMIT);
    }

    if (car._pushLocked) {
      car.targetX = car.x;
      car.laneTimer = .6;
      return;
    }
    const stay = this._scoreLane(car, car.x, aggro), lane = best(), move = lane !== undefined && this._scoreLane(car, lane, aggro) > stay + R3D.LANE_GAIN_MIN;
    go(move ? lane : car.x, move ? 'rejoin' : null, (R3D.LANE_COMMIT * (1.2 - aggro * .45)) / nerve);
  };
})();
