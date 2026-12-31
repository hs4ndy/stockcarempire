// Harder racing. Preview only, after js/preview/width.js.
//  - All-Out, on any Race Experience: the other drivers go for smaller gaps, push for places sooner and lean on whoever is
//    beside them, you too. js/preview/drivers.js has the smaller gaps.
//  - Reactive, where crashes are on: now and then a driver shoves the car beside it too hard. The hit is a real one, and how
//    hard it lands decides whether the other driver saves it, so the field has wrecks of its own without waiting for yours.
// Only whoever runs the race comes here: in Party that is the host, and every guest sees the same.
(() => {
  const P = Race3DEngine.prototype;
  // How long to the next shove, as a share of a whole race: at least, and up to this much more.
  const SHOVES = {semipro: [.5, .9], pro: [.45, .8], allout: [.15, .4]};
  // How hard a hit has to be, in meters a second across the track, before nobody could save it.
  const HARD = 1.4, LEAN = .09, CAUGHT = 3;
  const allOut = engine => engine.diff?.id === 'allout', racing = c => !c.spinning && !c.dnf && !c.finished;

  const aggression = P._raceAggression;
  P._raceAggression = function (car) { const much = aggression.call(this, car); return allOut(this) ? Math.min(1.25, much + .5) : much; };
  // Fighting each other costs them speed, so they get it back and a little more. Without it All-Out was easier to win.
  const pace = P._naturalAIPace;
  P._naturalAIPace = function (car) { return pace.call(this, car) * (allOut(this) ? 1.012 : 1); };

  // The closest car right beside this one.
  function beside(engine, car, players) {
    let one = null, least = 3.1;
    for (const c of engine.cars) {
      const gap = Math.abs(c.x - car.x);
      if (c !== car && gap > 1.5 && gap < least && Math.abs(c.z - car.z) < 2.6 && racing(c) && (players || !c.isPlayer)) { one = c; least = gap; }
    }
    return one;
  }
  function lean(engine, car, other, time) {
    const most = Math.min(7.5, engine.trackHalfWidth - 1.4);
    car._shoulderWait = 9;
    car._shoulderTime = time;
    car.targetX = car._shoulderTarget = clamp(other.x - Math.sign(other.x - car.x) * 1.1, -most, most);
  }

  const shoulder = P._shoulderRace;
  P._shoulderRace = function (car, dt) {
    shoulder.call(this, car, dt);
    if (!allOut(this) || !this._incidentRules().crashes || car.z < 1000 || car._shoulderTime > 0 || car._shoulderWait > 0 || Math.random() > LEAN * dt) return;
    const other = beside(this, car, true);
    if (other) lean(this, car, other, .8);
  };

  // The next shove waits its time, and then for two cars side by side.
  function shove(engine, dt) {
    const wait = SHOVES[engine.diff?.id];
    if (!wait || !engine.reactive || !engine._incidentRules().crashes) return;
    const next = () => (wait[0] + wait[1] * Math.random()) * Math.max(45, engine.raceLength / (235 * (engine.speedScale ?? 1))) * Math.sqrt(40 / engine.cars.length);
    engine._shoveIn = (engine._shoveIn ?? next()) - dt;
    if (engine._shoveIn > 0 || engine.cars.some(c => c.spinning)) return;
    const from = engine.cars.length * Math.random() | 0;
    for (let i = 0; i < engine.cars.length; i++) {
      const car = engine.cars[(from + i) % engine.cars.length];
      if (car.isPlayer || !racing(car) || car.z < 1000 || car._crashGrace > 0) continue;
      const other = beside(engine, car, false);
      if (!other || other._crashGrace > 0) continue;
      engine._shoveIn = next();
      lean(engine, car, other, 1.1);
      car._shove = {other, left: 1.1, to: Math.sign(other.x - car.x) * (2.6 + 1.5 * Math.random())};
      return;
    }
  }
  const updateAI = P._updateAI;
  P._updateAI = function (dt) {
    shove(this, dt);
    for (const car of this.cars) {
      const s = car._shove;
      if (!s) continue;
      if ((s.left -= dt) <= 0 || car.spinning) car._shove = null;
      else car.lvx = (car.lvx || 0) + clamp(s.to - (car.lvx || 0), -36 * dt, 36 * dt);
    }
    return updateAI.call(this, dt);
  };
  const contact = P._sideContact;
  P._sideContact = function (a, b, closing, pressure, dt, dir) {
    if (!this.reactive) return contact.call(this, a, b, closing, pressure, dt, dir);
    const by = a._shove?.other === b ? a : b._shove?.other === a ? b : null;
    if (by && closing > .5) {
      const hit = by === a ? b : a;
      by._shove = null;
      hit.sideStrain = Math.max(hit.sideStrain || 0, this._crashThreshold(hit) * closing / HARD);
      hit._recentSide = .5;
    }
    // Yours if you came in harder than the other driver.
    const into = c => ((c.isPlayer ? c.lv : c.lvx) || 0) * (c === a ? dir : -dir);
    this._yours = a.isPlayer && into(a) >= into(b) || b.isPlayer && into(b) >= into(a);
    try { return contact.call(this, a, b, closing, pressure, dt, dir); } finally { this._yours = false; }
  };

  // A wreck the field starts takes one to three cars with it and then it is over. One of yours goes on as it always has, and
  // still has the game's whole allowance of cars to collect.
  const begin = P._beginCrash;
  P._beginCrash = function (car, side, cause) {
    if (!this.reactive) return begin.call(this, car, side, cause);
    const wreck = this._wreck, now = this.cars.some(c => c.spinning) || wreck?.until > car.z ? wreck : null;
    if (cause === 'collected' && now && !now.yours) {
      const kept = this._collectedCount;
      this._collectedCount = 0;
      const began = now.caught < now.most && begin.call(this, car, side, cause);
      this._collectedCount = kept;
      if (began) now.caught++;
      else car.sideStrain = Math.min(car.sideStrain, this._crashThreshold(car) * .4);
      return began;
    }
    const began = begin.call(this, car, side, cause);
    if (began && cause !== 'collected') {
      const yours = car.isPlayer || !!this._yours;
      // What follows within 2,500 m belongs to the same wreck.
      if (!now || yours && !now.yours) this._wreck = {yours, caught: 0, most: Math.ceil(CAUGHT * Math.random()), until: car.z + 2500};
    }
    return began;
  };
})();
