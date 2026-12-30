// How wide the track is, which goes with the difficulty: a wide track is the easier one. Preview only, after
// js/preview/stands.js. A lane is as wide as it always was, the space between two seams in the road.
//  - The walls, fences, stands, lights and ground move in or out together, at their own size. Only the road, the finish
//    line and the frame over it change.
//  - In Party the host's difficulty goes to every player with the race, so everyone is on the same track.
(() => {
  const P = Race3DEngine.prototype;
  // Whole lanes, the part of a lane left over on each side, and the size of a lane.
  const LANES = {beginner: [5, 0, 1], amateur: [4, 0, 1], semipro: [3, .25, 1], pro: [3, 0, 1], allout: [3, 0, .85]};
  // The road's picture has a seam at each of these, over the 22.4 m it is made for.
  const SEAMS = [.17, .39, .61, .83], LANE = .22;
  // The one width there was before Preview 61. A Party host still on an older page races on it, so its guests do too.
  const BEFORE = [3, SEAMS[0] / LANE, 1], older = () => typeof lan !== 'undefined' && !!lan && !lan.settings.lanes;
  const models = engine => engine.isGrassroots ? SC_GRASSROOTS_TRACK_MODEL : SC_TRACK_MODEL;

  // {whole, rest, lane: meters, wall: from the middle to the wall, move: how far the wall is from where it used to be}
  function sizeOf(engine) {
    const [whole, rest, size] = older() ? BEFORE : LANES[engine.diff?.id] || LANES.beginner, old = models(engine).wallInnerX, lane = LANE * 2 * old * size, wall = (whole / 2 + rest) * lane;
    return {whole, rest, lane, wall, move: wall - old};
  }

  // The road from the left wall to the right one, as [from, to, the picture's from, to, how far along the picture].
  // A lane without one of its own in the picture borrows the middle one, from further along.
  function strips({whole, rest, lane, wall}) {
    const out = [], start = -wall, own = whole === 5 ? 1 : 0;
    if (rest) out.push([start, start + rest * lane, SEAMS[0] - rest * LANE, SEAMS[0], 0]);
    for (let i = 0; i < whole; i++) {
      const x = start + (rest + i) * lane, k = i - own, mine = k >= 0 && k < 3;
      out.push([x, x + lane, SEAMS[mine ? k : 1], SEAMS[mine ? k + 1 : 2], mine ? 0 : k < 0 ? .37 : .63]);
    }
    if (rest) out.push([-start - rest * lane, -start, SEAMS[3], SEAMS[3] + rest * LANE, 0]);
    return out;
  }
  function road(size, length) {
    const position = [], normal = [], uv = [], index = [];
    for (const [x0, x1, u0, u1, v] of strips(size)) {
      const a = position.length / 3;
      for (const [x, z, u, w] of [[x0, 0, u0, v], [x0, length, u0, v + 1], [x1, length, u1, v + 1], [x1, 0, u1, v]]) { position.push(x, 0, z); normal.push(0, 1, 0); uv.push(u, w); }
      index.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
    return {position, normal, uv, index};
  }
  // Without the picture, on Low and Medium, the road is lighter at the seams and darker down each lane, where tires run.
  function plainRoad(geometry, size, length) {
    const position = [], normal = [], uv = [], color = [], index = [], half = size.wall, across = new Set([-half, half]);
    for (const [x0, x1] of strips(size)) for (const x of x1 - x0 > size.lane * .9 ? [x0, x0 + (x1 - x0) * .28, x0 + (x1 - x0) * .72, x1] : [x0, x1]) across.add(+x.toFixed(4));
    [...across].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > .01).forEach((x, i) => {
      const c = (x + half) / size.lane - size.rest, tone = Math.abs(c - Math.round(c)) < .02 || Math.abs(x) > half - .01 ? 1 : .925;
      for (const z of [0, length]) { position.push(x, 0, z); normal.push(0, 1, 0); uv.push((x + half) / (2 * half), z ? 1 : 0); color.push(tone, tone, tone); }
      const a = 2 * i;
      if (i) index.push(a - 2, a - 1, a, a, a - 1, a + 1);
    });
    for (const [name, list, n] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }

  // A copy of a part with every point's place across the track changed.
  const across = (part, change) => {
    const position = Array.from(part.position);
    for (let i = 0; i < position.length; i += 3) position[i] = change(position[i], position[i + 1]);
    return {...part, position};
  };
  const eachPart = (parts, change) => Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, across(part, change(name))]));
  const out = move => x => x + Math.sign(x) * move;

  function track(model, size) {
    const {move, wall} = size, frame = Math.min(...Array.from(model.finishParts.concrete.position).filter((_, i) => i % 3 === 0).map(Math.abs)), line = Math.max(...Array.from(model.finishParts.absorber.position).filter((_, i) => i % 3 === 0));
    // The checkers stay square and stop at the wall. Only a wider track stretches them, by a tenth.
    const checkers = x => wall - .2 < line ? clamp(x, .2 - wall, wall - .2) : x * (wall - .2) / line;
    return {
      wallInnerX: wall, trackWidth: 2 * (wall - .2),
      parts: {...eachPart(model.parts, () => out(move)), asphalt: road(size, model.moduleLength)},
      finishParts: eachPart(model.finishParts, name => name === 'concrete' ? out(move)
        // The frame's posts keep their size, and the beam between them gets longer or shorter. The sign on it stays as it is.
        : name === 'steel' ? x => Math.abs(x) >= frame ? x + Math.sign(x) * move : x * (frame + move) / frame
        : (x, y) => y < 1 ? checkers(x) : x),
    };
  }

  // The game's builders read these files. They get the changed copy while they work, and the files stay as they are.
  function withParts(object, changed, build) {
    const kept = Object.fromEntries(Object.keys(changed).map(key => [key, object[key]]));
    Object.assign(object, changed);
    try { return build(); } finally { Object.assign(object, kept); }
  }

  const init = P._init, buildTrack = P._buildTrack, buildEnvironment = P._buildEnvironment, shoulder = P._shoulderRace, chooseLine = P._chooseAILine;
  P._init = function () {
    this.trackHalfWidth = sizeOf(this).wall - .2;
    return init.call(this);
  };
  P._buildTrack = function () {
    const size = sizeOf(this), model = models(this);
    withParts(model, track(model, size), () => buildTrack.call(this));
    if (this.graphicsMode !== 'high') plainRoad(this.trackGroup.children.find(m => m.name === 'track:asphalt').geometry, size, model.moduleLength);
  };
  P._buildEnvironment = function () {
    const {move} = sizeOf(this), id = this.config.seriesId || SERIES.find(s => s.fieldSize === this.config.fieldSize)?.id;
    const stands = SC_GRANDSTANDS.models, stand = stands[id] ? id : 'grassroots', grounds = SC_ENVIRONMENT.models, name = stands[stand].id, ground = grounds[name];
    // The ground runs on to the horizon, and that far edge stays.
    const moved = {...ground, frontX: ground.frontX + move, backX: ground.backX + move, parts: eachPart(ground.parts, () => x => Math.abs(x) > 1000 ? x : out(move)(x))};
    return withParts(stands, {[stand]: {...stands[stand], frontX: stands[stand].frontX + move}}, () => withParts(grounds, {[name]: moved}, () => buildEnvironment.call(this)));
  };
  // A driver pushed out against the wall goes back to the last lane. The game leaves it there while it is being pushed or
  // pushing, and with less room that meant whole stretches spent scraping the wall.
  P._chooseAILine = function (car, aggro, dt) {
    chooseLine.call(this, car, aggro, dt);
    const most = this.trackHalfWidth - 1.4;
    if (Math.abs(car.targetX) > most) car.targetX = Math.sign(car.targetX) * most;
  };
  // A driver leaning on the car beside stays off the wall here too. The game's own limit is for its one width.
  P._shoulderRace = function (car, dt) {
    shoulder.call(this, car, dt);
    if (!(car._shoulderTime > 0)) return;
    const most = Math.min(7.5, this.trackHalfWidth - 1.4);
    car._shoulderTarget = clamp(car._shoulderTarget, -most, most);
    car.targetX = car._shoulderTarget;
  };
})();
