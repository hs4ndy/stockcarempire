// The Premier Series playoffs of the Version 1.0 Preview (js/preview/playoffs.js), run on the game's own rules.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const {entries} = require('./helpers/race-sources.cjs');

function career({system, field, difficulty = 'allout', plain} = {}) {
  const store = new Map(), c = vm.createContext({console, localStorage: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)}});
  for (const [f, s] of entries(['js/data.js', 'js/game.js', 'js/race.js'])) vm.runInContext(s, c, {filename: f});
  vm.runInContext(`let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const place = n => n + ordinal(n), whoIs = e => ({driver: e.name, team: ''});`, c);
  if (!plain) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/preview/playoffs.js'), 'utf8'), c, {filename: 'playoffs.js'});
  vm.runInContext(`
    newGame('Team', 'Driver', 'Car');
    Object.assign(game, {currentSeries: 2, difficulty: ${JSON.stringify(difficulty)}, pointSystem: ${JSON.stringify(system)}, chaseField: ${JSON.stringify(field)}, money: 1e9, reputation: 90});
    game.season = {year: 1, raceIndex: 0, calendar: generateCalendar(2), aiTeams: generateAITeams(2), standings: []};
    game.cars.push(makeCar('Two', SERIES[2].carClass, null, {number: '55'}));
    hireDriver('drv01', game.cars[1].id);
    rebuildStandings();
    // One race with the drivers in this order from the front; anyone not named follows in the order of the standings list.
    function run(front = [], out = []) {
      const ids = game.season.standings.map(e => e.id), order = [...front, ...ids.filter(id => !front.includes(id))];
      const results = order.map((id, i) => ({entrantId: id, isPlayer: id === 'player', carId: id === 'player' ? game.cars[0].id : undefined, position: i + 1, dnf: out.includes(id), points: SERIES[2].points[i] || 0}));
      applyRaceResults(results); game.season.raceIndex++; return results;
    }
    const table = () => getStandings().map(e => [e.id, e.points]), ids = () => getStandings().map(e => e.id);`, c);
  const go = code => { const out = vm.runInContext(`JSON.stringify((() => { ${code} })() ?? null)`, c); return JSON.parse(out); };
  return {go};
}

test('Full Season Points gives the same table and season end as without the playoffs file', () => {
  for (const [system, difficulty] of [['full', 'allout'], [undefined, 'allout'], ['chase', 'pro'], ['elimination', 'beginner']]) {
    const season = plain => career({plain, system, difficulty}).go(`
      for (let i = 0; i < 36; i++) { const all = game.season.standings.map(e => e.id); run(all.map((id, k) => [id, Math.random() + k / 60]).sort((a, b) => a[1] - b[1]).map(x => x[0])); }
      const t = table(), end = endSeason(); return {t, end, history: game.history, trophies: game.trophies, extra: game.seasonTrophies || null, next: getStandings().length};`);
    assert.deepEqual(season(false), season(true));
  }
});

for (const [system, field, size] of [['chase', 16, 16], ['chase', 12, 12], ['chase', 10, 10], ['chase', undefined, 16], ['elimination', 10, 16]]) {
  test(`${system} ${field}: race 26 freezes the regular season and resets ${size} drivers five points apart`, () => {
    const {go} = career({system, field});
    const r = go(`for (let i = 0; i < 25; i++) run(); const early = !!playoffs(); run();
      return {early, start: getStandings().filter(e => e.playoff).map(e => e.points), regular: regularStandings().map(e => e.points), lock: pointsLock(), cup: game.seasonTrophies, race: game.trophies.length, outside: getStandings()[${size}]};`);
    assert.equal(r.early, false);
    assert.deepEqual(r.start, Array.from({length: size}, (_, i) => (size - 1 - i) * 5));
    assert.equal(r.regular[0], 26 * 60);
    assert.equal(r.lock, 'season');
    assert.equal(r.cup.length, 1);
    assert.equal(r.cup[0].points, 1560);
    assert.equal(r.race, 0);
    const later = go(`const shown = () => JSON.stringify(regularStandings().map(e => [e.id, e.points, e.wins, e.top5, e.top10, e.races])), before = shown(); const last = ids().slice(${size}).reverse(); for (let i = 0; i < 4; i++) run(last);
      return {same: before === shown(), order: ids().slice(${size}).reverse().join() === last.join(), points: getStandings().at(-1).points === getStandings().at(-1).regular.points, wins: getStandings().at(-1).wins};`);
    assert.deepEqual(later, {same: true, order: true, points: true, wins: 4});
  });
}

test('The Chase is won on points over the last ten races, by whoever has the most', () => {
  const {go} = career({system: 'chase', field: 12});
  const r = go(`for (let i = 0; i < 26; i++) run(); const twelfth = ids()[11]; for (let i = 0; i < 10; i++) run([twelfth]);
    const top = getStandings()[0], end = endSeason(); return {won: top.id === twelfth, points: top.points, champion: end.champion, history: game.history.at(-1).champion, titles: game.trophies.filter(t => t.kind === 'championship').length, clean: !playoffs() && game.season.standings.every(e => !e.playoff && !e.regular), lock: pointsLock(), keeps: pointSystem()};`);
  assert.deepEqual(r, {won: true, points: 600, champion: false, history: false, titles: 0, clean: true, lock: '', keeps: 'chase'});
});

test('Elimination Style cuts to 12, 8 and 4 without resetting points, and race 36 alone picks the champion', () => {
  const {go} = career({system: 'elimination'});
  const left = `getStandings().filter(stillIn).length`;
  const r = go(`for (let i = 0; i < 26; i++) run(); const n = [${left}], sums = [];
    for (let i = 0; i < 9; i++) { const was = getStandings().filter(stillIn).map(e => [e.id, e.points]); run(); const now = new Map(table()); if (was.some(([id, p]) => now.get(id) < p)) sums.push(i); n.push(${left}); }
    const four = getStandings().filter(stillIn).map(e => e.id), green = playoffIds().size; const others = ids().slice(4, 30);
    run([...others, four[3], four[1], four[0], four[2]]);
    const t = getStandings(), cols = knockoutColumns();
    return {n, sums, green, order: t.slice(0, 4).map(e => four.indexOf(e.id)), behind: t[0].points < t[2].points, after: playoffIds().size, boxes: cols.map(c => c.boxes.filter(Boolean).length), champ: cols[4].boxes[0].id === four[3],
      fifth: t.slice(4, 8).every(e => e.playoff.round === 2 && e.playoff.out), ninth: t.slice(8, 12).every(e => e.playoff.round === 1), last: t.slice(12, 16).every(e => e.playoff.round === 0)};`);
  assert.deepEqual(r, {n: [16, 16, 16, 12, 12, 12, 8, 8, 8, 4], sums: [], green: 4, order: [3, 1, 0, 2], behind: true, after: 0, boxes: [16, 12, 8, 4, 1], champ: true, fifth: true, ninth: true, last: true});
});

test('a cut missed while the save was in the real game is made after the next race', () => {
  const {go} = career({system: 'elimination'});
  const r = go(`for (let i = 0; i < 28; i++) run(); game.season.raceIndex += 4; const before = playoffIds().size; run(); const after = playoffIds().size;
    for (const e of game.season.standings.filter(stillIn)) if (e.playoff.rounds.length !== 2) return 'rounds'; while (!isSeasonOver()) run();
    return {before, after, final: getStandings().slice(0, 4).map(e => e.playoff.final)};`);
  assert.deepEqual(r, {before: 16, after: 8, final: [1, 2, 3, 4]});
});

test('a driver who is out keeps the points and the place they had', () => {
  const {go} = career({system: 'elimination'});
  assert.deepEqual(go(`for (let i = 0; i < 29; i++) run(); const out = getStandings().filter(e => e.playoff?.out), was = out.map(e => [e.id, e.points]), row = out.at(-1).id;
    const res = run([row]); run([row]); const now = getStandings().filter(e => e.playoff?.out && e.playoff.round === 0).map(e => [e.id, e.points]);
    return {same: JSON.stringify(was) === JSON.stringify(now), n: was.length, unscored: !!res.find(r => r.entrantId === row).unscored, scored: res.filter(r => !r.unscored).length};`), {same: true, n: 4, unscored: true, scored: 12});
});

test('ties go to more wins, then the better regular season', () => {
  const {go} = career({system: 'chase', field: 10});
  assert.deepEqual(go(`for (let i = 0; i < 26; i++) run(); const [a, b, c] = getStandings().slice(3, 6); const set = (e, p, w) => Object.assign(game.season.standings.find(x => x.id === e.id), {points: p, wins: w});
    set(a, 500, 0); set(b, 500, 0); set(c, 500, 2); return ids().slice(0, 3).map(id => [a, b, c].findIndex(e => e.id === id));`), [2, 0, 1]);
});

test('missing the playoffs locks you in your race 26 place, down to relegation', () => {
  const {go} = career({system: 'chase', field: 16});
  const r = go(`const rest = () => game.season.standings.map(e => e.id).filter(id => id !== 'player'); for (let i = 0; i < 26; i++) run(rest()); const pos = getPlayerStandingPos(), pts = getStandings()[pos - 1].points;
    for (let i = 0; i < 10; i++) run(['player']); const at = getPlayerStandingPos(), me = getStandings()[at - 1], n = ids().length, end = endSeason();
    return {last: pos === n, same: at === pos && me.points === pts, wins: me.wins, relegated: end.relegated, champion: end.champion, cup: game.seasonTrophies || null};`);
  assert.deepEqual(r, {last: true, same: true, wins: 10, relegated: true, champion: false, cup: null});
});

test('a teammate can race for the title, and changing cars or a reload keeps their place', () => {
  const {go} = career({system: 'elimination'});
  const r = go(`const mate = () => getStandings().find(e => e.isTeamCar); const first = mate().id; for (let i = 0; i < 28; i++) run([first, 'player']);
    const was = mate(); const car = makeCar('Three', SERIES[2].carClass, null, {number: '66'}); game.cars.push(car); game.hiredDrivers[0].carId = car.id; game.cars[1].assignedDriverId = null;
    game = JSON.parse(JSON.stringify(game));
    const now = mate(); run([car.id]); const next = mate();
    return {cup: game.seasonTrophies || null, seed: was.playoff.seed, id: now.id === car.id, same: now.points === was.points && now.playoff.seed === was.playoff.seed, gained: next.points - now.points, green: playoffIds().has(car.id)};`);
  assert.deepEqual(r, {cup: null, seed: 1, id: true, same: true, gained: 60, green: true});
});

test('a driver hired in the playoffs scores no points and stands last', () => {
  const {go} = career({system: 'chase', field: 16});
  assert.deepEqual(go(`for (let i = 0; i < 27; i++) run(); const car = makeCar('Three', SERIES[2].carClass, null, {number: '66'}); game.cars.push(car); hireDriver('drv05', car.id);
    for (let i = 0; i < 2; i++) { const all = game.season.standings.map(e => e.id).filter(id => id !== car.id); applyRaceResults([car.id, ...all].map((id, i) => ({entrantId: id, carId: id === car.id ? id : undefined, displayName: 'x', position: i + 1, dnf: false}))); game.season.raceIndex++; }
    const e = getStandings().at(-1); return {id: e.id === car.id, points: e.points, listed: regularStandings().some(x => x.id === car.id)};`), {id: true, points: 0, listed: false});
});

test('the choice is locked off All-Out, off the Premier Series and after race 26', () => {
  const {go} = career({system: 'chase', field: 12});
  assert.deepEqual(go(`const out = [[pointsLock(), pointSystem(), chaseField()]]; game.difficulty = 'pro'; out.push([pointsLock(), pointSystem()]); game.difficulty = 'allout'; game.currentSeries = 1; out.push([pointsLock(), pointSystem()]);
    game.currentSeries = 2; game.pointSystem = 'full'; for (let i = 0; i < 26; i++) run(); game.pointSystem = 'chase'; out.push([pointsLock(), pointSystem()]); run(); out.push(!!playoffs()); return out;`),
  [['', 'chase', 12], ['series', 'full'], ['series', 'full'], ['season', 'full'], false]);
});

test('the race report says where you stand in the playoffs', () => {
  const {go} = career({system: 'elimination'});
  const said = go(`const out = [], tell = () => { const n = {reports: [{paragraphs: ['a', 'After this race, Driver is 1st in the championship standings with 5 points. This event contributed 60 points to that total.']}]}; playoffNews(n); out.push(n.reports[0].paragraphs[1]); };
    for (let i = 0; i < 25; i++) run(); tell(); run(); tell(); run(); tell(); run(); run(); tell(); for (let i = 0; i < 6; i++) run(); tell(); run(); tell(); return out;`);
  assert.match(said[0], /championship standings with 5 points/);
  assert.equal(said[1], 'The regular season is over. Driver finished it 1st with 1560 points and starts the playoffs with 75 points.');
  assert.equal(said[2], 'After this race, Driver is 1st in the Round of 16 with 135 points.');
  assert.equal(said[3], 'Driver moves on to the Round of 12.');
  assert.equal(said[4], 'Driver moves on to the Championship 4.');
  assert.equal(said[5], 'Driver is the Premier Cup Series champion.');
});

test('the Dashboard counts the races of every round, and says how far you are from the cut', () => {
  const {go} = career({system: 'elimination'});
  const r = go(`const said = []; for (let i = 0; i < 26; i++) run(); const first = playoffRace(); game.rivalries = [getStandings()[3].id];
    for (let i = 0; i < 10; i++) { said.push(playoffRace().text); run(); } const marks = knockoutColumns()[0].boxes.filter(b => b.rival).length;
    return {said, first: first.gap > 0 && !first.short, over: playoffRace(), marks};`);
  assert.deepEqual(r, {said: ['Race 1 of 3 in the Round of 16', 'Race 2 of 3 in the Round of 16', 'Final race of the Round of 16', 'Race 1 of 3 in the Round of 12', 'Race 2 of 3 in the Round of 12', 'Final race of the Round of 12',
    'Race 1 of 3 in the Round of 8', 'Race 2 of 3 in the Round of 8', 'Final race of the Round of 8', 'Championship 4, final race'], first: true, over: null, marks: 1});
});

test('outside the cut you are short of the last driver in, and nothing is said once you are out', () => {
  const {go} = career({system: 'elimination'});
  assert.deepEqual(go(`for (let i = 0; i < 26; i++) run(); const f = playoffStandings(); f.forEach((e, i) => { game.season.standings.find(x => x.id === e.id).points = 100 - i; });
    const me = myRow(); me.points = 80; const out = playoffRace(); me.points = 100.5; const top = playoffRace(); me.points = 80; me.playoff.out = true; const gone = playoffRace(); return [out.gap < 0, out.short, top.gap > 0, top.short, gone.gap];`), [true, true, true, false, null]);
});

test('The Chase counts its ten races and has no cut', () => {
  const {go} = career({system: 'chase', field: 12});
  assert.deepEqual(go(`for (let i = 0; i < 26; i++) run(); const a = playoffRace(); for (let i = 0; i < 9; i++) run(); return [a.text, a.gap, playoffRace().text];`), ['Race 1 of 10 in the Chase', null, 'Final race of the Chase']);
});

test('each cut of Elimination Style has its scene: in, on to the next round, or out, and then nothing', () => {
  // You are kept in or put out by your points before the race that ends the round.
  const season = outAt => career({system: 'elimination'}).go(`const seen = []; let next = [];
    for (let i = 1; i <= 36; i++) { const me = myRow(); if (stillIn(me)) { if (i === 29 || i === 32 || i === 35) me.points = i === ${outAt} ? -999 : 999; } if (sceneRace()) next.push(i); run(); const s = playoffScene(); if (s) seen.push([i, s.kind, s.round || '', s.from, s.size, s.seed]); }
    return {seen, next};`);
  assert.deepEqual(season(0), {seen: [[26, 'in', '', 16, 16, 1], [29, 'up', 'Round of 12', 16, 12, 1], [32, 'up', 'Round of 8', 12, 8, 1], [35, 'up', 'Championship 4', 8, 4, 1]], next: [26, 29, 32, 35]});
  assert.deepEqual(season(29), {seen: [[26, 'in', '', 16, 16, 1], [29, 'out', 'Round of 16', 16, 12, 16]], next: [26, 29]});
  assert.deepEqual(season(35), {seen: [[26, 'in', '', 16, 16, 1], [29, 'up', 'Round of 12', 16, 12, 1], [32, 'up', 'Round of 8', 12, 8, 1], [35, 'out', 'Round of 8', 8, 4, 8]], next: [26, 29, 32, 35]});
});

test('The Chase has one scene, and missing the playoffs or a full points season has none', () => {
  const seen = (opt, before = '') => career(opt).go(`const seen = []; for (let i = 1; i <= 36; i++) { if (i === 26) { ${before} } run(); const s = playoffScene(); if (s) seen.push([i, s.kind, s.size]); } return seen;`);
  assert.deepEqual(seen({system: 'chase', field: 10}), [[26, 'in', 10]]);
  assert.deepEqual(seen({system: 'elimination'}, 'myRow().points = -999;'), []);
  assert.deepEqual(seen({system: 'full'}), []);
});
