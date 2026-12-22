// The Premier Series playoffs: The Chase and Elimination Style, two more ways to decide the title, in Settings for a
// Premier career on All-Out. The page's own rules run underneath, so the Premier season is 26 races as always, then 10
// more in the playoffs. Loaded before js/preview/career.js; the plain race shop test never sees it.
//   game.pointSystem, game.chaseField   what you picked in Settings
//   game.season.playoffs                {format, size} once race 26 has been run
//   row.regular                         on every row of the standings: how the regular season ended for that driver
//   row.playoff                         on a playoff driver's row: {seed, round, rounds: [{pos, points}], out, final}
//   row.earned                          every point a driver has raced for this season, whether or not it counted
// A driver's row can change its id when the driver changes cars, so everything is kept on the row itself.
const POINT_SYSTEMS = [['full', 'Full Season Points'], ['chase', 'The Chase'], ['elimination', 'Elimination Style']];
const CHASE_FIELDS = [16, 12, 10], PLAYOFF_RACES = 10, SEED_GAP = 5;
// Races in each round of Elimination Style, and how many drivers start it.
const KNOCKOUT = [{name: 'Round of 16', races: 3, size: 16}, {name: 'Round of 12', races: 3, size: 12}, {name: 'Round of 8', races: 3, size: 8}, {name: 'Championship 4', races: 1, size: 4}];

const playoffs = () => game?.season?.playoffs || null;
const regularRaces = () => game.season.calendar.length - PLAYOFF_RACES;
// Why the point system cannot be changed: 'series' off the Premier Series or All-Out, 'season' once race 26 is run.
const pointsLock = () => playoffs() ? 'season' : game.currentSeries !== 2 || game.difficulty !== 'allout' ? 'series' : game.season.raceIndex >= regularRaces() ? 'season' : '';
// The system this season is run by.
const pointSystem = () => playoffs()?.format || (pointsLock() ? 'full' : POINT_SYSTEMS.some(([id]) => id === game.pointSystem) ? game.pointSystem : 'full');
const chaseField = () => playoffs()?.size || (CHASE_FIELDS.includes(game.chaseField) ? game.chaseField : CHASE_FIELDS[0]);
const stillIn = row => !!row?.playoff && !row.playoff.out;
const playoffIds = () => playoffs() && !isSeasonOver() ? new Set(game.season.standings.filter(stillIn).map(e => e.id)) : new Set();
const myRow = () => game.season.standings.find(e => e.isPlayer);
// A car of yours whose driver is still in keeps its green spoiler wherever it stands, until the next season starts.
const playoffCar = car => !!playoffs() && stillIn(car === ownCar() ? myRow() : game.season.standings.find(e => e.id === car.id));

// ── The order ────────────────────────────────────────────
// Playoff drivers by how far they got: in the last race of Elimination Style by where they finished it, before that by
// points. Level on points, more wins is ahead, then the better regular season.
const byPoints = (a, b) => b.points - a.points || b.wins - a.wins || a.playoff.seed - b.playoff.seed;
function byPlayoffs(a, b) {
  const p = a.playoff, q = b.playoff;
  if (p.round !== q.round) return q.round - p.round;
  if (p.out && q.out) return p.rounds.at(-1).pos - q.rounds.at(-1).pos;
  if (p.final !== q.final) return (p.final ?? 999) - (q.final ?? 999);
  return byPoints(a, b);
}
// Rows that came in after race 26 (a driver hired since) follow everyone who raced the regular season.
const byRegular = (a, b) => (a.regular?.pos ?? 999) - (b.regular?.pos ?? 999);

const pointsStandings = getStandings;
getStandings = function () {
  const table = pointsStandings();
  return playoffs() ? [...table.filter(e => e.playoff).sort(byPlayoffs), ...table.filter(e => !e.playoff).sort(byRegular)] : table;
};
// The standings as race 26 left them.
const regularStandings = () => getStandings().filter(e => e.regular?.races).sort(byRegular).map(e => ({...e, ...e.regular}));
const playoffStandings = () => getStandings().filter(e => e.playoff);

// ── Scoring ──────────────────────────────────────────────
const scoreFullSeason = applyRaceResults;
applyRaceResults = function (results) {
  const run = playoffs(), system = pointSystem(), done = game.season.raceIndex + 1;
  scoreFullSeason(results);
  if (run) return scorePlayoffs(results, run, done);
  if (system !== 'full' && done === regularRaces()) startPlayoffs(system);
};

function startPlayoffs(format) {
  // The last race of the regular season counts in full, so the order is the plain one, by points.
  const table = pointsStandings().sort((a, b) => b.points - a.points || b.wins - a.wins), size = format === 'elimination' ? KNOCKOUT[0].size : chaseField();
  table.forEach((row, i) => {
    row.regular = {pos: i + 1, points: row.points, wins: row.wins, top5: row.top5, top10: row.top10, races: row.races};
    row.earned = row.points;
    if (i >= size) return;
    row.playoff = {seed: i + 1, round: 0, rounds: []};
    row.points = (size - 1 - i) * SEED_GAP;
  });
  game.season.playoffs = {format, size};
  if (table[0].isPlayer) awardSeasonTrophy(table[0].regular);
}

function scorePlayoffs(results, run, done) {
  const points = SERIES[game.currentSeries].points, finish = new Map(results.map(r => [r.entrantId, r]));
  for (const row of game.season.standings) {
    const r = finish.get(row.id), made = r && !r.dnf ? points[r.position - 1] || 0 : 0;
    // Hired since race 26: nothing raced for in the regular season.
    row.regular ||= {pos: null, points: 0, wins: 0, top5: 0, top10: 0, races: 0};
    row.earned = (row.earned || 0) + made;
    if (stillIn(row)) continue;
    // Out of the playoffs, or never in them: the race pays money and counts as a start, a win or a top five, not points.
    row.points = row.playoff ? row.playoff.rounds.at(-1).points : row.regular.points;
    if (r) r.unscored = true;
  }
  if (run.format !== 'elimination') return;
  const past = done - regularRaces();
  // Every round that has ended and not been cut yet: a career moved to the real game and back has raced there without a cut.
  for (let at; past >= roundEnds[at = Math.max(...game.season.standings.filter(stillIn).map(e => e.playoff.rounds.length))];) endRound(at, finish);
}

function endRound(at, finish) {
  const field = game.season.standings.filter(stillIn), last = at === KNOCKOUT.length - 1;
  if (last) for (const row of field) row.playoff.final = finish.get(row.id)?.position ?? 999;
  field.sort(byPlayoffs).forEach((row, i) => {
    row.playoff.rounds.push({pos: i + 1, points: row.points});
    if (last) return;
    if (i < KNOCKOUT[at + 1].size) row.playoff.round = at + 1; else row.playoff.out = true;
  });
}

// ── The regular season trophy ────────────────────────────
// Kept apart from the race and title trophies, because a career can be moved to the real game, which has no such trophy.
// It stands after the trophies of the first 26 races.
function awardSeasonTrophy(record) {
  const list = game.seasonTrophies ||= [], id = `regular:${game.season.year}:2`;
  if (list.some(t => t.id === id)) return;
  const {pos, races, ...rest} = record;
  list.push({id, kind: 'regular', unclaimed: true, series: 2, year: game.season.year, after: regularRaces() + .5, starts: races, ...rest});
}
const gameTrophyTitle = trophyTitle;
trophyTitle = trophy => trophy.kind === 'regular' ? `${SERIES[trophy.series].name} Regular Season Trophy` : gameTrophyTitle(trophy);

// ── The scenes ───────────────────────────────────────────
// What the race just run did to you, for the scene that follows it (js/preview/clinch.js): into the playoffs, on to the
// next round of Elimination Style, or out. from is how many drivers the round had and size how many are in the next.
const roundEnds = KNOCKOUT.map((_, i) => KNOCKOUT.slice(0, i + 1).reduce((n, k) => n + k.races, 0));
function playoffScene() {
  const run = playoffs(), mine = run && myRow().playoff, past = run && game.season.raceIndex - regularRaces();
  if (!mine) return null;
  if (!past) return {kind: 'in', format: run.format, from: run.size, size: run.size, seed: mine.seed};
  const at = run.format === 'elimination' ? roundEnds.slice(0, -1).indexOf(past) : -1;
  // Out in an earlier round: nothing more happens to you.
  if (at < 0 || mine.rounds.length !== at + 1) return null;
  return {kind: mine.out ? 'out' : 'up', format: run.format, round: KNOCKOUT[mine.out ? at : at + 1].name, from: KNOCKOUT[at].size, size: KNOCKOUT[at + 1].size, seed: mine.rounds[at].pos};
}
// Whether the next race can end in one.
function sceneRace() {
  const run = playoffs(), past = game.season.raceIndex + 1 - regularRaces();
  return run ? run.format === 'elimination' && stillIn(myRow()) && roundEnds.slice(0, -1).includes(past) : !past && pointSystem() !== 'full';
}

// ── The Dashboard ────────────────────────────────────────
// The next race as the playoffs count it, and how many points you are clear of the cut, or short of it when below zero.
// The gap is null where no cut is coming for you: The Chase, the Championship 4, and once you are out. short is true
// when the cut would leave you out as things stand, which can happen level on points.
function playoffRace() {
  if (isSeasonOver()) return null;
  const run = playoffs(), past = game.season.raceIndex - regularRaces();
  if (run.format === 'chase') return {text: past === PLAYOFF_RACES - 1 ? 'Final race of the Chase' : `Race ${past + 1} of ${PLAYOFF_RACES} in the Chase`, gap: null};
  let at = 0, done = past;
  while (at < KNOCKOUT.length - 1 && done >= KNOCKOUT[at].races) done -= KNOCKOUT[at++].races;
  const {name, races} = KNOCKOUT[at], me = myRow(), spots = KNOCKOUT[at + 1]?.size, field = playoffStandings().filter(stillIn), mine = field.findIndex(e => e.isPlayer);
  const text = races === 1 ? `${name}, final race` : done === races - 1 ? `Final race of the ${name}` : `Race ${done + 1} of ${races} in the ${name}`;
  if (!spots || !stillIn(me)) return {text, gap: null};
  // In a place that moves on, the gap is to the first driver who would not, and the other way round.
  return {text, short: mine >= spots, gap: mine < spots ? me.points - (field[spots]?.points ?? 0) : me.points - field[spots - 1].points};
}

// ── Season page ──────────────────────────────────────────
// Elimination Style as columns, one a round and then the champion. Each box is {id, name, points, tone} or empty.
function knockoutColumns() {
  const table = playoffStandings(), over = isSeasonOver(), now = Math.max(0, ...table.map(e => e.playoff.round));
  const box = (row, points, tone) => ({id: row.id, me: !!row.isPlayer, rival: (game.rivalries || []).includes(row.id), name: whoIs(row).driver, points, tone});
  const columns = KNOCKOUT.map(({name, size}, i) => {
    const rows = table.filter(e => e.playoff.round >= i), ended = e => e.playoff.rounds[i];
    if (!rows.length) return {name, boxes: Array(size).fill(null)};
    // A round that is over stays as it finished.
    if (i < now || over) return {name, boxes: rows.sort((a, b) => ended(a).pos - ended(b).pos).map((e, k) => box(e, i === KNOCKOUT.length - 1 ? place(e.playoff.final) : ended(e).points, e.playoff.round > i || (i === KNOCKOUT.length - 1 && !k) ? 'in' : 'out'))};
    return {name, boxes: rows.sort(byPoints).map(e => box(e, i === KNOCKOUT.length - 1 ? '' : e.points, 'in'))};
  });
  return [...columns, {name: 'Champion', boxes: [over && table.length ? box(table[0], '', 'in') : null]}];
}

// ── The news ─────────────────────────────────────────────
// Where you stand, in the race report. The game's own line reads the points as if they had never been reset.
function playoffNews(news) {
  const run = playoffs(), report = news?.reports?.[0];
  if (!run || !report) return;
  const table = getStandings(), at = table.findIndex(e => e.isPlayer), me = table[at], name = game.driverName, chase = run.format === 'chase' ? 'the Chase' : 'the playoffs';
  const rank = place, pts = n => `${n} ${n === 1 ? 'point' : 'points'}`, p = me.playoff, past = game.season.raceIndex - regularRaces(), over = isSeasonOver();
  let line;
  if (!past) line = `The regular season is over. ${name} finished it ${rank(me.regular.pos)} with ${pts(me.regular.points)}${p ? ` and starts ${chase} with ${pts(me.points)}` : `, outside the top ${run.size} who race for the title in ${chase}`}.`;
  else if (!p) line = `${name} is not in ${chase} and stays ${rank(at + 1)} in the final regular season standings.`;
  else if (over && at === 0) line = `${name} is the ${SERIES[2].name} champion.`;
  else if (over && p.final) line = `${name} ends the season ${rank(at + 1)} of the Championship 4.`;
  else if (over) line = `${name} ends the season ${rank(at + 1)} in the championship.`;
  else if (run.format === 'chase') line = `After this race, ${name} is ${rank(at + 1)} in the Chase with ${pts(me.points)}.`;
  else if (p.out) line = `${name} is out of the playoffs after the ${KNOCKOUT[p.round].name}.`;
  else if (p.rounds.length && KNOCKOUT.slice(0, p.round).reduce((n, k) => n + k.races, 0) === past) line = `${name} moves on to the ${KNOCKOUT[p.round].name}.`;
  else line = `After this race, ${name} is ${rank(at + 1)} in the ${KNOCKOUT[p.round].name} with ${pts(me.points)}.`;
  const i = report.paragraphs.findIndex(t => /^After this race, .* in the championship standings/.test(t));
  if (i >= 0) report.paragraphs[i] = line; else report.paragraphs.push(line);
}
