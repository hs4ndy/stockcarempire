// The race shop inside the Version 1.0 Preview: opens the career you picked and runs its races for real.
// Loaded last, and only by garage-test.html?preview. The plain race shop test never sees this file.
document.body.classList.add('preview');
document.head.append(Object.assign(document.createElement('link'), {rel: 'stylesheet', href: 'preview-career.css'}));
$('.corner a').href = '/preview.html';
// Blurring the live shop behind a card is heavy work for a slow computer, so Low darkens it instead.
(window.onGraphics = () => document.body.classList.toggle('low', raceGraphicsPreset() === 'low'))();

// The address keeps up with the career you are in, so a refresh brings the same one back.
function noteSlot() {
  const query = new URLSearchParams(location.search);
  if (currentSlot === null) query.delete('slot'); else { query.set('slot', currentSlot); query.delete('sample'); }
  if (`?${query}` !== location.search) history.replaceState(null, '', `?${query}${location.hash}`);
}
$('#box').addEventListener('close', noteSlot);

// New Career goes back to the preview's own career screen, and retiring to its Hall of Fame.
const freshSample = startOver;
startOver = (place, tab) => {
  if (tab && tab !== 'fame') return freshSample(place, tab);
  localStorage.setItem('careerTab', tab || 'new');
  location.href = '/preview.html#career';
};

// Retiring from racing: the news first, then the Hall of Fame. The career is kept on the page, unsaved, until it leaves.
ACTIONS.retireCareer = async () => {
  if (!await sure({title: `Retire ${game.driverName}?`, text: 'This ends the career for good and frees its save slot. The record stays in the Hall of Fame.', yes: 'Retire from Racing'})) return 'nothing';
  const career = game;
  if (!tell(retireCareer())) return;
  game = career;
  currentSlot = null;
  racing = true;
  try { await retirementNews(getHallOfFame().at(-1)); } catch (error) { console.warn(error); }
  await darken(true);
  startOver('trophies', 'fame');
  return 'nothing';
};

// A save that did not go through is said on the page and marked on the Save button.
const writeSlot = saveToSlot;
saveToSlot = slot => { const done = writeSlot(slot); shop.unsaved = !done; return done; };
saveGame = () => {
  if (currentSlot === null || currentSlot === undefined) return false;
  if (saveToSlot(currentSlot)) return true;
  shop.note = 'Could not save. Check that the browser has room and try again.';
  return false;
};

// ── The race itself ──────────────────────────────────────
// A rival with the same number as one of your cars, or another rival, takes a free one and keeps it.
function clearNumbers() {
  const rivals = game.season.aiTeams.flatMap(t => t.cars), taken = new Set(game.cars.map(c => carNumberKey(c.number || 1))), used = new Set([...taken, ...rivals.map(c => carNumberKey(c.number))]);
  for (const car of rivals) {
    if (!car.number || taken.has(carNumberKey(car.number))) {
      do car.number = randInt(2, 99); while (used.has(carNumberKey(car.number)));
      used.add(carNumberKey(car.number));
    }
    taken.add(carNumberKey(car.number));
  }
}

// The same field, strengths and order as the game's own career race.
function careerField(mine) {
  clearNumbers();
  const numbers = new Set([carNumberKey(mine.number || 1)]), names = new Set([game.driverName || game.teamName]), contenders = championshipContenderIds(), field = [];
  const number = wanted => {
    let n = wanted;
    if (!n || numbers.has(carNumberKey(n))) do n = randInt(2, 99); while (numbers.has(String(n)));
    numbers.add(carNumberKey(n));
    return n;
  };
  // A made-up name is never one from the standings, so everyone there races under their own.
  const known = new Set(game.season.aiTeams.flatMap(t => t.cars.map(c => c.driverName)));
  const driver = wanted => {
    const free = AI_DRIVER_NAMES.filter(n => !names.has(n) && !known.has(n)), name = wanted && !names.has(wanted) ? wanted : free.length ? pick(free) : `${pick(AI_DRIVER_NAMES).split(' ')[1]} #${names.size}`;
    names.add(name);
    return name;
  };
  for (const car of game.cars) {
    const hired = car !== mine && hireForCar(car.id);
    if (!hired) continue;
    const name = HIREABLE_DRIVERS.find(d => d.id === hired.driverId)?.name;
    if (!car.driverName) car.driverName = name || driver();
    field.push({entrantId: car.id, carId: car.id, name: driver(name || car.driverName), teamName: game.teamName, color: car.color || mine.color, number: number(car.number),
      power: careerRacePower(car, driverRaceSkill(hired)), appearance: {...carAppearance(car), hoodSponsorId: careerPrimaryLogoId()}, isTeammate: true, health: car.condition});
  }
  for (const team of game.season.aiTeams) for (const car of team.cars) {
    const top = contenders.has(car.id);
    field.push({entrantId: car.id, name: driver(car.driverName), teamName: team.name, color: car.color || team.color, number: number(car.number), power: careerRivalPower(car, top), raceNerve: top ? 1.12 : undefined, isContender: top, isRival: (game.rivalries || []).includes(car.id)});
  }
  while (field.length < SERIES[game.currentSeries].fieldSize - 1) {
    const team = pick(AI_TEAM_TEMPLATES);
    field.push({entrantId: uid(), name: driver(), teamName: team.name, color: team.color, number: number(), power: rand(.28, .48)});
  }
  const rank = e => e.isTeammate ? 2 : e.isContender ? 1 : 0;
  return field.sort((a, b) => rank(b) - rank(a));
}

const careerRace = mine => {
  const aiEntries = careerField(mine);
  return {playerAppearance: {...carAppearance(mine), hoodSponsorId: careerPrimaryLogoId()}, playerColor: mine.color || '#e8001d', playerNumber: mine.number || 1, playerPower: careerRacePower(mine, game.playerSkill), playerName: game.driverName || game.teamName, playerCarId: mine.id,
    playerHealth: mine.condition ?? 100, fieldSize: aiEntries.length + 1, seriesId: SERIES[game.currentSeries].id, difficulty: game.difficulty || DEFAULT_DIFFICULTY, raceRules: {...game.raceRules}, raceLength: game.raceLength, quitWithDNF: true, rivalryContacts: true,
    qualifyBoost: Math.round(staffTotal('qualifying') / ANALYST_QUALI_BONUS), qualifyAI: true, aiEntries, playoffs: playoffIds()};
};

// Where everyone really finished, joined to the game's own points, prizes and standings.
function trackResults({position, order, quit, facts}, {race, car}) {
  const sim = simulateRace({playerCarId: car.id, trackId: race.trackId, fullField: true});
  const you = {entrantId: 'player', carId: car.id, displayName: `${game.teamName} / ${game.driverName || 'You'}`, teamName: game.teamName, teamColor: car.color || '#e8001d', isPlayer: true, dnf: false, position};
  let results = reRankWithTeamOrder(sim.results.map(r => r.isPlayer ? you : r), position, order || []);
  if (quit) results = classifyQuitDNF(results);
  for (const actual of order || []) {
    const result = results.find(r => r.entrantId === actual.entrantId || (actual.carId && r.carId === actual.carId));
    if (result) Object.assign(result, {raceHealth: actual.raceHealth, crashes: actual.crashes});
  }
  const mine = results.find(r => r.isPlayer);
  mine.startingPosition = facts.startingPosition ?? null;
  return {results, playerResult: mine};
}

// The steps after a race and after a season. One that fails is passed over, so the shop always comes back to you
// rather than staying shut with the camera held still.
const runSteps = runMoments;
runMoments = (steps, onDark) => runSteps(steps.map(step => async () => { try { return await step(); } catch (error) { console.warn(error); } }), onDark);

// Moving up a series: every car you bring along starts the new series at full health. Its race record stays.
const promoteCars = promoteCarClass;
promoteCarClass = function () { promoteCars(); for (const car of game.cars) { car.lifetimeHealth = 100; if (!car.appliedUpgrades.length) delete car.upgradeGains; } };

// On All-Out every upgrade on your cars counts for three quarters of what it does on Pro, so a fully built car
// cannot walk away with it. Each part's real gain is kept as it goes on (a stat stops at 99, so a part can give
// less than its label). A car upgraded before this was kept is read from its parts, never more than it has gained
// over its class's starting numbers.
const ALL_OUT_UPGRADES = .75, STATS = ['speed', 'handling', 'reliability'];
const fitUpgrade = fitCarUpgrade;
fitCarUpgrade = function (car, upgrade) {
  const was = STATS.map(k => car[k]);
  fitUpgrade(car, upgrade);
  car.upgradeGains = Object.fromEntries(STATS.map((k, i) => [k, (car.upgradeGains?.[k] || 0) + Math.max(0, car[k] - was[i])]));
};
function upgradeGain(car, stat) {
  if (car.upgradeGains) return car.upgradeGains[stat] || 0;
  const cls = CAR_CLASSES[car.classId], parts = (car.appliedUpgrades || []).reduce((sum, id) => sum + (cls?.upgrades.find(u => u.id === id)?.effect[stat] || 0), 0);
  return Math.min(parts, Math.max(0, car[stat] - (cls?.baseStats[stat] ?? car[stat])));
}
const fullPower = careerRacePower;
careerRacePower = function (car, skill) {
  if (!car || game?.difficulty !== 'allout' || !game.cars.includes(car)) return fullPower(car, skill);
  return fullPower({...car, ...Object.fromEntries(STATS.map(k => [k, car[k] - (1 - ALL_OUT_UPGRADES) * upgradeGain(car, k)]))}, skill);
};

// The picture from Victory Lane, for the newspaper about the race you just won.
let lanePhoto = null;

// Called once your car has left the shop. Gives back the race day, or nothing if it could not load.
async function driveRace(files) {
  const ready = Promise.all([files, loadTrack(shop.level), files.then(() => load('js/news-data/quit.js'))]);
  ready.catch(() => {});
  await darken(true);
  try { await ready; } catch (error) { console.warn(error); }
  if (typeof simulateRace !== 'function' || typeof launch3DRace !== 'function' || typeof gameConfirm !== 'function' || typeof RACE_QUIT_NEWS_ARTICLES === 'undefined') { darken(false); return null; }
  const book = enterRace();
  for (const href of crownRace() ? CROWN_FILES : sceneRace() ? CLINCH_FILES : []) if (!loads[href]) document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)}));
  fetchWin();
  // The shop is packed away for the race, so the race has the graphics memory, and built again behind the results.
  packShop();
  const run = await runTrack(careerRace(book.car));
  const day = closeRace(book, trackResults(run, book), {photo: run.photo, quit: run.quit, rivals: run.order});
  const news = typeof pendingRaceNews === 'undefined' ? null : pendingRaceNews, track = TRACKS.find(t => t.id === book.race.trackId)?.name;
  const lane = day.mine.position === 1 && !run.quit && await winMoment({color: book.car.color, number: book.car.number, ...carAppearance(book.car), hoodSponsorId: typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null, playoff: playoffCar(book.car)},
    game.currentSeries, run, {driver: game.driverName, track});
  if (lane && news) lanePhoto = {report: news.reports[0], canvas: lane, line: `${game.driverName} in Victory Lane${track ? ` at ${track}` : ''}.`};
  // The Premier Cup won: the celebration plays in the dark between the race and the shop.
  if (game.currentSeries === 2 && isSeasonOver() && getPlayerStandingPos() === 1) await crownMoment(book.car);
  await playoffMoment(book.car);
  await backHome();
  // The car comes home: the dark lifts on the shut shop, and the car backs out of the hauler into its bay.
  // Without the 3D shop, or with reduced motion, the result opens over the dark and the dark goes once it has arrived.
  const stage = scene;
  if (stage?.data && !stage.still && !document.hidden && parkInHauler(stage)) {
    // The haulers are drawn once in the dark, so getting them ready does not hold up the trip.
    await stage.painted();
    await darken(false, 520);
    if (scene === stage) await playTrip(stage, done => stage.unload(done));
    stage.lost || stage.stop('launch', true);
  } else settled($('#moment')).then(() => darken(false, 180));
  return day;
}
// Builds the shop again after a race. One that takes too long is left to finish behind the results.
const backHome = () => Promise.race([openShop(), new Promise(done => setTimeout(done, 20000))]);

// A font that arrives after the shop was painted (a slow connection; see js/preview/look.js): the signs and the Season
// TV are painted again in it.
// Fonts often arrive a few at a time, so it waits a moment and paints once.
let repaint = 0;
document.fonts?.addEventListener('loadingdone', () => {
  clearTimeout(repaint);
  repaint = setTimeout(() => { if (scene && !racing) try { paintSigns(); freshBanners(); } catch {} }, 300);
});

// ── The Premier Cup championship ─────────────────────────
// js/preview/crown.js, with the car and studio from reveal.js and the real trophy. Fetched while the season's last
// Premier race is run, so it is ready when the race ends.
const CROWN_FILES = ['js/preview/reveal.js', 'js/preview/crown.js', 'assets/preview/trophies.js'];
const crownRace = () => game.currentSeries === 2 && game.season.raceIndex === game.season.calendar.length - 1;
// The photo taken on the stage, for the champions' paper in the postseason (js/preview/postseason.js). Kept only while
// the page is open.
let crownPhoto = null;
async function crownMoment(car) {
  let show = null;
  try {
    await Promise.all([...carModels(2).map(src => load(src, true)), ...CROWN_FILES.map(src => load(src, true)), within(document.fonts.load('800 200px "Archivo Wide"'), 4000).catch(() => {})]);
    const logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
    show = new Crown({color: car.color, number: car.number, ...carAppearance(car), classId: 'premier', hoodSponsorId: logo, playoff: playoffCar(car)},
      {still: stillness.matches, low: raceGraphicsPreset() === 'low', team: {name: game.teamName, year: game.season.year, color: car.color}});
    await darken(false, 600);
    await show.done;
    try { crownPhoto = show.photo?.toDataURL('image/jpeg', .86) || null; } catch {}
    await darken(true, 600);
  } catch (error) { console.warn(error); }
  show?.close();
}

// ── In, on or out of the playoffs ────────────────────────
// js/preview/clinch.js, before the result of the race that decided it: into the playoffs after the last race of the
// regular season, then on to the next round of Elimination Style, or out of it.
const CLINCH_FILES = ['js/preview/reveal.js', 'js/preview/crown.js', 'js/preview/clinch.js'];
async function playoffMoment(car) {
  const scene = playoffScene();
  if (!scene) return;
  let show = null;
  try {
    await Promise.all([...carModels(2).map(src => load(src, true)), ...CLINCH_FILES.map(src => load(src, true)), within(document.fonts.load('800 200px "Archivo Wide"'), 4000).catch(() => {})]);
    const logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
    show = new (scene.kind === 'out' ? Knockout : Clinch)({color: car.color, number: car.number, ...carAppearance(car), classId: 'premier', hoodSponsorId: logo, playoff: true},
      {still: stillness.matches, low: raceGraphicsPreset() === 'low', driver: game.driverName, ...scene});
    await darken(false, 400);
    await show.done;
    await darken(true, 500);
  } catch (error) { console.warn(error); }
  show?.close();
}
// A race you skip never leaves the shop, so the dark comes down over it first and goes again once the result is up.
async function afterSkipped() {
  if (!playoffScene()) return;
  await darken(true, 500);
  await playoffMoment(playerCar());
  settled($('#moment')).then(() => darken(false, 180));
}

// Premier Championship Preview on the menu: the Premier sample with every race run but the last, and you 100 points
// clear, waiting on the Dashboard to race for the title. Chase Preview and Elimination Preview stop before the last race of
// the regular season instead, on All-Out, with you 40 points clear.
async function championSeason(playoff) {
  if (playoff) Object.assign(game, {difficulty: 'allout', pointSystem: playoff});
  racing = true;
  try {
    await loadRaceFiles();
    while (game.season.raceIndex < (playoff ? regularRaces() : game.season.calendar.length) - 1) {
      repairAllCars();
      runRace(true);
      pendingRaceNews = null;
      for (const key of ['ownerCall', 'pendingQuits', 'pendingRivalry', 'pendingRetirementNotice']) delete game[key];
      for (const t of game.trophies) delete t.unclaimed;
      for (const o of game.sponsorship.offers) o.announced = true;
    }
    repairAllCars();
    const table = getStandings(), me = table.find(e => e.id === 'player'), best = Math.max(0, ...table.filter(e => e !== me).map(e => e.points));
    me.points = best + (playoff ? 40 : 100);
    // Your line in the title race is raised the same way across the season, so it does not jump at the end.
    const marked = game.season.calendar.filter(r => r.tally), k = me.points / Math.max(1, marked.at(-1)?.tally.mine || me.points);
    for (const r of marked) r.tally.mine = Math.round(r.tally.mine * k);
  } catch (error) { console.warn(error); }
  racing = false;
  shop.tab.dashboard = 'home';
  redrawAll();
  visit('dashboard');
}

// ── The tutorial ─────────────────────────────────────────
// Offered once to every new career. A card walks through each place in turn and ends with a short practice race.
// Whether it was taken or skipped is kept in the save; a tour left halfway starts again from the top.
const GUIDE = [
  {place: 'dashboard', title: 'Your command center', text: 'The Dashboard shows your next race, your place in the championship and your cars. Enter Race Weekend starts the next race.'},
  {place: 'garage', title: 'Look after your cars', text: 'Repair, upgrade and paint your cars here. Buy another car when your series has room for it.'},
  {place: 'team', title: 'Hire your people', text: 'Hire drivers for your other cars, and staff who help on race day. Their pay comes out after every race, and happy people do better work.'},
  {place: 'sponsors', title: 'Find sponsors', text: 'Sponsors make offers after races and pay you every race. Your Primary sponsor goes on the hood.'},
  {place: 'office', title: 'Watch your money', text: 'Finances shows what comes in and goes out each race. Loans are here too. Borrow only what your next races can pay back.'},
  {place: 'standings', title: 'Follow the season', text: 'Season shows the standings and the schedule. Points across the season decide the champion and who moves up a series.'},
  {place: 'trophies', title: 'Your record', text: 'Every win and championship puts a trophy on these shelves, with your career numbers beside them.'},
  {place: 'dashboard', mark: '.corner', title: 'Settings and saving', text: 'Settings changes the difficulty and graphics. Save keeps your career in a save slot.'},
  {place: 'dashboard', practice: true, title: 'Practice behind the wheel', text: 'Try a short practice race. Steer with A and D, and brake with S. It does not count for your career.'},
  {place: 'dashboard', title: 'You are ready', text: 'Your first real race is next. Press Enter Race Weekend when you are ready.'},
];
const guide = {step: 0};

function offerGuide() {
  openBox(`${heading('Learn the ropes')}<p>Take a quick tour of the shop, then drive a short practice race. Your career begins either way.</p>
    <div class="answers"><button type="button" class="pill" data-guide="start">Start Tutorial</button><button type="button" class="pill calm" data-guide="skip">Skip Tutorial</button></div>`, {shut: ''});
  $('#box [data-guide="start"]').focus();
}

function endGuide(status) {
  game.tutorial = {status};
  saveGame();
  clearGuide();
}
function clearGuide() {
  $('#guide')?.remove();
  for (const lit of document.querySelectorAll('.guided')) lit.classList.remove('guided');
}
// A career that is opened picks up its own tutorial, if it still has one to finish.
function startGuide() {
  const status = game.tutorial?.status;
  if (status === 'offered') offerGuide(); else if (status === 'in-progress') { guide.step = 0; drawGuide(); }
}
const loadCareer = BOX_ACTIONS.loadSlot;
BOX_ACTIONS.loadSlot = async value => {
  const was = game, opened = loadCareer(value);
  if (game === was) return opened;
  clearGuide();
  await opened;
  startGuide();
};

function drawGuide() {
  const step = GUIDE[guide.step], last = guide.step === GUIDE.length - 1;
  if (shop.place !== step.place) visit(step.place);
  for (const lit of document.querySelectorAll('.guided')) lit.classList.remove('guided');
  $(step.mark || `#places [href="#${step.place}"]`)?.classList.add('guided');
  let card = $('#guide');
  if (!step.practice) guide.note = '';
  if (!card) {
    card = Object.assign(document.createElement('section'), {id: 'guide', className: 'guide'});
    card.setAttribute('aria-labelledby', 'guide-title');
    document.body.append(card);
  }
  const back = guide.step ? '<button type="button" class="pill calm" data-guide="back">Back</button>' : '';
  card.innerHTML = `<p class="count-of">Step ${guide.step + 1} of ${GUIDE.length}</p><h2 id="guide-title">${step.title}</h2><p>${step.text}</p>${guide.note ? `<p class="note" role="alert">${guide.note}</p>` : ''}
    <div class="answers">${step.practice ? `<button type="button" class="pill" data-guide="practice">Drive Practice</button>${back}<button type="button" class="pill calm" data-guide="next">Skip Practice</button>`
      : `<button type="button" class="pill" data-guide="next">${last ? 'Finish' : 'Next'}</button>${back}`}</div>
    ${last ? '' : '<div class="minor"><button type="button" data-guide="end">End Tutorial</button></div>'}`;
  card.querySelector('[data-guide="practice"], [data-guide="next"]').focus({preventScroll: true});
}

// A short sprint in the Grassroots car, against a small field that has nothing to lose.
async function practiceRace() {
  const mine = playerCar(), colors = ['#d54b45', '#438ac0', '#d6a341', '#5aa786', '#9a71b8', '#d37d52'];
  const ready = loadTrack(0);
  ready.catch(() => {});
  $('#guide')?.remove();
  await darken(true);
  try { await ready; } catch (error) {
    console.warn(error);
    darken(false);
    guide.note = 'The race could not load. Check your connection and try again.';
    return drawGuide();
  }
  packShop();
  const run = await runTrack({playerColor: mine.color, playerNumber: mine.number, playerAppearance: carAppearance(mine), playerName: game.driverName, playerPower: .6, fieldSize: 12, seriesId: 'grassroots', difficulty: game.difficulty || DEFAULT_DIFFICULTY,
    aiEntries: Array.from({length: 11}, (_, i) => ({entrantId: `practice-${i + 1}`, name: `Practice Driver ${i + 1}`, color: colors[i % colors.length], number: i + 2, power: .48 + (i % 4) * .055})), finishDistance: 3500, practiceTips: true});
  await backHome();
  if (run) guide.step++;
  drawGuide();
  darken(false, 420);
}

document.addEventListener('click', e => {
  const button = e.target.closest('[data-guide]');
  if (!button) return;
  const choice = button.dataset.guide;
  if (choice === 'start' || choice === 'skip') {
    $('#box').close();
    if (choice === 'skip') return endGuide('skipped');
    game.tutorial = {status: 'in-progress'};
    guide.step = 0;
    return drawGuide();
  }
  if (choice === 'end') return endGuide('skipped');
  if (choice === 'practice') return practiceRace();
  if (choice === 'back') guide.step--;
  else if (guide.step === GUIDE.length - 1) { endGuide('completed'); return $('#screen').focus({preventScroll: true}); }
  else guide.step++;
  drawGuide();
});
// Closing the offer without an answer counts as skipping it.
$('#box').addEventListener('close', () => { if (game.tutorial?.status === 'offered' && $('#box [data-guide]')) endGuide('skipped'); });

// ── The shop, as the preview has it ──────────────────────
// Every car keeps its own bay (panels.js), so switching cars never moves one.
window.keepBays = true;

// A banner with no sponsor on it carries the team's name in the team's color.
const bannerPaint = paintBanner;
paintBanner = (c, w, h, slot) => bannerPaint(c, w, h, {...slot, open: false});

// At the end of a season each of your drivers would move up or down by their own place in the standings, by the same
// rule as yours. One who would end up in another series than you leaves the team. Their car stays with you.
const closeSeason = endSeason;
const seasonGoes = pos => {
  const from = game.currentSeries, series = SERIES[from];
  return from < 2 && pos <= series.promotionSpots ? from + 1 : from > 0 && series.relegationSpots > 0 && pos > getStandings().length - series.relegationSpots ? from - 1 : from;
};
endSeason = function () {
  const from = game.currentSeries, table = getStandings(), goes = seasonGoes;
  const moves = table.map((e, i) => e.isTeamCar && {driverId: e.driverId, carId: e.id, to: goes(i + 1)}).filter(Boolean);
  // Who took the title, when it was one of yours: you, or a teammate, whose name goes on the shop's banner.
  const winner = table[0]?.isPlayer ? game.driverName : table[0]?.isTeamCar ? whoIs(table[0]).driver : '';
  game.maker = nextMaker();
  const info = closeSeason();
  const year = game.history?.at(-1);
  if (winner && year) Object.assign(year, table[0].isPlayer ? {driver: winner} : {teamChampion: winner});
  const gone = moves.filter(m => m.to !== game.currentSeries && game.hiredDrivers.some(h => h.driverId === m.driverId));
  if (!gone.length) { if (winner) saveGame(); return info; }
  for (const {driverId} of gone) fireDriver(driverId);
  // The new season's table was drawn up while they were still on the team; they race elsewhere now.
  const left = new Set(gone.map(m => m.driverId));
  game.season.standings = game.season.standings.filter(e => !(e.isTeamCar && left.has(e.driverId)));
  const told = gone.map(({driverId, carId, to}) => {
    const name = HIREABLE_DRIVERS.find(d => d.id === driverId)?.name || 'Your driver', car = game.cars.find(c => c.id === carId);
    return `${name} ${to > from ? 'moves up to' : to < from ? 'moves down to' : 'stays in'} the ${SERIES[to].name} and leaves the team${car ? `; car #${car.number} stays with you` : ''}.`;
  });
  info.message = [info.message, ...told].join(' ');
  info.released = gone.map(m => m.driverId);
  saveGame();
  return info;
};

// ── The team's manufacturer ──────────────────────────────
// One deal covers the whole team, and it never changes during a season. When a season ends the other makers make their
// offers (js/preview/offers.js). Without a new deal the team stays with the maker of the car it raced, in any series
// that maker builds for. game.makerDeal is the last answer: {year, maker}.
const ownMaker = () => makerCar(SERIES[game.currentSeries].id, game.maker).maker;
const nextMaker = () => game.makerDeal?.year === game.season.year ? game.makerDeal.maker : ownMaker();
async function seasonOffers(year, level, pos) {
  if (game.makerDeal?.year >= year || MAKER_CARS[SERIES[level].id].length < 2) return;
  await Promise.all(offerFiles(level).map(src => load(src, true)));
  const maker = await offerCard(year, level, pos);
  if (!maker) return;
  game.makerDeal = {year, maker};
  // Asked once the new season has been drawn up, the answer counts at once.
  if (game.season.year > year) game.maker = maker;
  saveGame();
}
// A car that retires keeps the look of its last race: the maker it was built by and the sponsor on its hood.
const keepLook = cars => { for (const car of cars) Object.assign(car, {maker: ownMaker(), hoodSponsorId: careerPrimaryLogoId()}); };
const retireOne = retireOwnedCar, retireWorn = retireExhaustedCars;
retireOwnedCar = id => {
  const done = retireOne(id);
  if (done.ok) { keepLook([game.retiredCars.at(-1)]); saveGame(); }
  return done;
};
retireExhaustedCars = () => {
  const worn = retireWorn();
  if (worn.length) keepLook(game.retiredCars.slice(-worn.length));
  return worn;
};
const offerFiles = level => [...carFiles(level), 'js/preview/reveal.js', 'js/preview/offers.js'];
// A page closed before the offers came up shows them after the season's news instead.
const readSeasonNews = seasonNewsMoment;
seasonNewsMoment = async function () {
  const data = game.pendingSeasonNews;
  await readSeasonNews();
  if (data && game.season.year === data.year + 1 && !game.season.raceIndex) await seasonOffers(data.year, game.currentSeries, data.playerPos);
};

// Byron Hill is the middle of the five mechanics by pay and discount, but was rated 99, above the best of them. He is
// a 79 like everyone else at his level, in the list and in careers that hired him (fixed below, as careers load).
const byron = STAFF_CANDIDATES.find(s => s.id === 'mechanic03');
if (byron?.overall === 99) byron.overall = 79;

// A teammate's row with no races, whose driver is no longer on the team, belongs to nobody (saves from before the fix
// above kept the driver who left).
const tidyTeamRows = normalizeTeamStandings;
normalizeTeamStandings = function () {
  for (const s of game?.staff || []) if (s.candidateId === 'mechanic03' && (s.startOverall ?? s.overall) === 99) Object.assign(s, {overall: 79, startOverall: 79});
  if (game?.season?.standings) game.season.standings = game.season.standings.filter(e => !e.isTeamCar || e.races || e.points || !e.driverId || game.hiredDrivers?.some(h => h.driverId === e.driverId));
  return tidyTeamRows();
};

// The season's review and Awards Night come first, then the other makers' offers. A season that takes you up from the Challenger Series then ends with your Premier
// Cup car shown on a stage (js/preview/reveal.js), and the season's cards come up over the shop as before.
const closeYear = offSeason;
offSeason = async function () {
  if (!isSeasonOver() || racing) return;
  const pos = getPlayerStandingPos();
  if (game.currentSeries === 2 && pos === 1) return champions();
  racing = true;
  // Every season closes with its review and Awards Night, in every series and whoever won it.
  try { await within(load('js/preview/postseason.js', true), 15000); await seasonReview(); } catch (error) { console.warn(error); }
  try { await seasonOffers(game.season.year, seasonGoes(pos), pos); } catch (error) { console.warn(error); }
  if (game.currentSeries !== 1 || pos > SERIES[1].promotionSpots || !scene?.data) { racing = false; return closeYear(); }
  await leaveMoment();
  await darken(true, 700);
  let show = null;
  try {
    const maker = nextMaker();
    await Promise.all([...carModels(2, maker).map(src => load(src, true)), load('js/preview/reveal.js', true), within(document.fonts.load('800 150px "Archivo Wide"'), 4000).catch(() => {})]);
    const car = playerCar(), logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
    show = new Reveal({color: car.color, number: car.number, ...carAppearance(car), maker, classId: 'premier', hoodSponsorId: logo}, {still: stillness.matches, low: raceGraphicsPreset() === 'low'});
    await darken(false, stillness.matches ? 0 : 900);
    await show.done;
    await darken(true, 600);
  } catch (error) { console.warn(error); }
  show?.close();
  racing = false;
  const going = closeYear();
  darken(false, 500);
  return going;
};

// The end of a season: Begin Postseason runs the ceremonies (js/preview/postseason.js). With the Premier Cup won the
// Dashboard says so, and they take the place of the season's card and news.
const seasonPanel = seasonEndPanel;
seasonEndPanel = function () {
  const panel = seasonPanel(), level = seasonGoes(getPlayerStandingPos());
  if (MAKER_CARS[SERIES[level].id].length > 1) for (const href of offerFiles(level)) if (!loads[href] && !document.querySelector(`link[href="${fileAt(href)}"]`)) document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)}));
  return panel.replace('<h2>Season Complete</h2>', game.currentSeries === 2 && getPlayerStandingPos() === 1 ? '<h2>Champions</h2>' : '$&').replace('>Begin Off-Season<', '>Begin Postseason<');
};
async function champions() {
  racing = true;
  try { await within(Promise.all([load('js/preview/postseason.js', true), load('js/news-data.js')]), 15000); } catch (error) { console.warn(error); racing = false; return closeYear(); }
  await postseason(crownPhoto);
  raiseBanner();
}

// After every race, both ends of the title race: your points and the best of everyone else's. The postseason draws the
// season from them.
const scoreRace = applyRaceResults;
applyRaceResults = function (results) {
  scoreRace(results);
  try {
    const table = getStandings(), race = currentRace();
    // In the playoffs the title race is only between those still in them, and starts from their new points after race 26.
    const rivals = table.filter(e => !e.isPlayer && (!playoffs() || stillIn(e) || e.playoff?.final));
    if (race) race.tally = {mine: table.find(e => e.isPlayer)?.points || 0, chase: Math.max(0, ...rivals.map(e => e.points))};
  } catch {}
};

// A car that sits out a race keeps its condition. The game's own idle wear took up to 3% off it.
const raceWear = postRaceUpdate;
postRaceUpdate = function (mine, prize, results) {
  const raced = new Set([mine?.carId, ...(results || []).map(r => r.carId)]), idle = game.cars.filter(c => !raced.has(c.id)).map(c => [c, c.condition]);
  const out = raceWear(mine, prize, results);
  for (const [car, condition] of idle) car.condition = condition;
  return out;
};

// The Trophy Room filters take trophies off the shelves too. The rest keep their places, so nothing moves.
function fitShelves() {
  if (!TrophyRoom.prototype.paintAll) {
    const P = TrophyRoom.prototype, build = P.shelf, aim = P.hit;
    P.paintAll = P.paint;
    P.paint = function (camera) { syncShelves(this); return this.paintAll(camera); };
    // A trophy left out counts as being on no floor, so it is neither built nor pointed at.
    P.shelf = function (floor) {
      if (!this.hidden?.size || this.shelves.has(floor)) return build.call(this, floor);
      this.floorOf = i => this.hidden.has(i) ? -1 : P.floorOf.call(this, i);
      try { return build.call(this, floor); } finally { delete this.floorOf; }
    };
    P.hit = function (ray, floor) {
      if (!this.hidden?.size) return aim.call(this, ray, floor);
      const places = this.places;
      this.places = places.map((x, i) => this.hidden.has(i) ? {...x, floor: -1} : x);
      try { return aim.call(this, ray, floor); } finally { this.places = places; }
    };
  }
}
function syncShelves(room) {
  const order = trophyOrder();
  if (order.length !== room.keys.length) return;
  const shown = new Set(shownTrophies().map(t => t.id)), out = order.flatMap((t, i) => shown.has(t.id) ? [] : [i]), key = out.join();
  if (key === (room.hiddenKey || '')) return;
  room.hidden = new Set(out);
  room.hiddenKey = key;
  for (const floor of [...room.shelves.keys()]) room.dropShelf(floor);
}
const cupsSorted = sortCups;
sortCups = function (by, value) { cupsSorted(by, value); scene?.draw(); };

// Repairing every car is always on the Dashboard's list, after what needs you first. Nothing to repair, or not enough
// money, takes you to the Garage instead.
const firstTasks = shopTasks;
shopTasks = function () {
  const jobs = firstTasks();
  if (!game.cars.length) return jobs;
  const bill = game.cars.reduce((n, c) => n + carRepairCost(c), 0), fix = bill && game.money >= bill;
  return [...jobs, {...(fix ? {act: 'repairAll'} : {go: 'garage', tab: 'cars'}), icon: 'repair', name: 'Repair all cars', end: bill ? fmt$(bill) : ''}];
};

// The office window becomes a big framed photo of your series, and a hauler waits outside the bay door.
const WINDOWS = {grassroots: {x: -4.75, y: 1.42, w: 1.55, h: 1}, challenger: {x: -6.02, y: 1.22, w: 1.75, h: 1.12}, premier: {x: -6.7, y: 1.04, w: 2.9, h: 1.6}};
const linear = hex => new THREE.Color(hex).convertSRGBToLinear();
const flat = hex => new THREE.MeshBasicMaterial({color: linear(hex), toneMapped: false});
function slab(w, h, d, [x, y, z], material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}
// Faces in Three's order: +x, -x, +y, -y, +z, -z.
const faces = (all, over = {}) => ['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(k => over[k] || all);

function hangPhoto(stage, room, name) {
  const at = WINDOWS[name];
  if (!at) return;
  const zf = room.data.size[2], pw = Math.max(at.w + .2, (at.h + .2) * 1.6), ph = pw / 1.6, y = at.y + at.h / 2, frame = new THREE.Group();
  frame.name = 'photo frame';
  frame.add(slab(pw + .16, ph + .16, .05, [at.x, y, zf + .1], flat('#16181b')));
  frame.add(slab(pw + .02, ph + .02, .01, [at.x, y, zf + .13], flat('#e8e6df')));
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(pw - .1, ph - .1), new THREE.MeshBasicMaterial({color: new THREE.Color(.66, .66, .66), toneMapped: false}));
  photo.position.set(at.x, y, zf + .137);
  new THREE.TextureLoader().load(`assets/preview/series-${name}.webp`, map => {
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 8;
    photo.material.map = map;
    photo.material.needsUpdate = true;
    // On Low the photo is left out of the reflections, where it is a few dots wide.
    if (stage.quality === 'high') room.capture();
    scene?.draw();
  });
  frame.add(photo);
  room.group.add(frame);
}

// Every bay has a car hauler waiting behind its door, its back open and its ramp down to the apron. Its sides wear your
// team color and your team name runs across the back. No two of its surfaces share a plane, so nothing in it flickers.
// Only the haulers of cars going to the race are shown.
function hauler(stage) {
  const group = ShopScene.prototype.outside.call(stage), d = stage.data, zf = d.size[2], bays = d.bays;
  // The ramp is the hauler's back door: hinged at the deck, it lies down to the apron and swings up to close.
  const deck = .9, header = 3.75, door = header - deck, run = Math.sqrt(door * door - deck * deck), zb = zf - .4, zt = zb - run;
  const length = 8.6, half = 1.28, top = 4.1, team = stage.team.clone(), sharp = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
  const texture = (w, h, draw, repeat) => {
    const map = r3dTex(w, h, draw);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = sharp;
    if (repeat) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(...repeat); }
    return map;
  };
  const made = {}, tone = (hex, k = 1) => made[hex + k] ||= new THREE.MeshBasicMaterial({color: linear(hex).multiplyScalar(k), toneMapped: false});
  // A box lit from above and from the shop: tops brightest, undersides darkest.
  const lit = (hex, over = {}) => faces(null, Object.fromEntries(Object.entries({px: .8, nx: .8, py: 1, ny: .5, pz: .92, nz: .7}).map(([k, v]) => [k, over[k] || tone(hex, v)])));
  const mapped = (map, k = 1) => new THREE.MeshBasicMaterial({map, color: new THREE.Color(k, k, k), toneMapped: false});
  // The boxes are gathered rather than drawn one by one: every plain face goes into one mesh colored point by point,
  // and faces with a picture or the team color into one mesh per material. A hauler is then a handful of draw calls.
  const batch = () => {
    const parts = new Map();
    return {
      box(w, h, dd, [x, y, z], material) {
        const g = new THREE.BoxGeometry(w, h, dd).translate(x, y, z), list = Array.isArray(material) ? material : Array(6).fill(material), at = g.attributes.position, uv = g.attributes.uv;
        g.groups.forEach((group, f) => {
          const m = list[f], key = m.map || m.userData.team !== undefined ? m : 'solid';
          let part = parts.get(key);
          if (!part) parts.set(key, part = {p: [], u: [], c: []});
          for (let i = group.start; i < group.start + group.count; i++) {
            const v = g.index.getX(i);
            part.p.push(at.getX(v), at.getY(v), at.getZ(v));
            if (key === 'solid') part.c.push(m.color.r, m.color.g, m.color.b);
            else part.u.push(uv.getX(v), uv.getY(v));
          }
        });
        g.dispose();
      },
      meshes() {
        return [...parts].map(([key, part]) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(part.p, 3));
          if (key !== 'solid') return g.setAttribute('uv', new THREE.Float32BufferAttribute(part.u, 2)), new THREE.Mesh(g, key);
          g.setAttribute('color', new THREE.Float32BufferAttribute(part.c, 3));
          return new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, toneMapped: false}));
        });
      },
    };
  };
  const painted = [], paint = (shade, map = null) => { const m = new THREE.MeshBasicMaterial({map, color: team.clone().multiplyScalar(shade), toneMapped: false}); m.userData.team = shade; painted.push(m); return m; };
  const plate = (w, h, tone) => texture(128, 128, (c, cw, chh) => {
    c.fillStyle = tone; c.fillRect(0, 0, cw, chh);
    for (let yy = 0; yy < chh; yy += 16) for (let xx = (yy / 16) % 2 * 8; xx < cw; xx += 16) {
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(xx + 2, yy + 5, 7, 2);
      c.fillStyle = 'rgba(0,0,0,.24)'; c.fillRect(xx + 3, yy + 7, 7, 2);
    }
  }, [w, h]);
  // Behind the haulers, a dark lot at night instead of the painted grandstand, wide enough for every bay.
  const night = texture(1024, 512, (c, w, h) => {
    const fade = c.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, '#04070b'); fade.addColorStop(.62, '#0c1420'); fade.addColorStop(.74, '#1a2533'); fade.addColorStop(1, '#0b0e12');
    c.fillStyle = fade; c.fillRect(0, 0, w, h);
    c.fillStyle = '#07090c'; c.fillRect(0, h * .74, w, h * .26);
    for (const [x, s] of [[120, .8], [330, 1], [700, 1], [910, .8]]) {
      const y = h * .74 - 150 * s;
      c.strokeStyle = '#0a0e13'; c.lineWidth = 4 * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x, h * .74); c.stroke();
      const halo = c.createRadialGradient(x, y, 2, x, y, 90 * s);
      halo.addColorStop(0, 'rgba(255,236,205,.95)'); halo.addColorStop(.12, 'rgba(255,214,160,.45)'); halo.addColorStop(1, 'rgba(255,200,140,0)');
      c.fillStyle = halo; c.fillRect(x - 100 * s, y - 100 * s, 200 * s, 200 * s);
      const pool = c.createRadialGradient(x, h * .78, 2, x, h * .78, 120 * s);
      pool.addColorStop(0, 'rgba(255,214,160,.14)'); pool.addColorStop(1, 'rgba(255,214,160,0)');
      c.fillStyle = pool; c.fillRect(x - 130 * s, h * .74, 260 * s, 60);
    }
  });
  const [back, apron] = group.children, mid = (bays[0] + bays.at(-1)) / 2, wide = (bays.at(-1) - bays[0] + 26) / 26;
  back.material.map = night;
  back.material.color = new THREE.Color(1, 1, 1);
  for (const plane of [back, apron]) { plane.position.x = mid; plane.scale.x = wide; }

  // The painted sides fade a little toward the ground, as if lit from above.
  const sideMap = texture(8, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.75, '#e2e2e2'); g.addColorStop(1, '#a9a9a9');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  // Inside: ribbed aluminum panels, a seam every 1.2 m.
  const panels = texture(256, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#d9dcdf'); g.addColorStop(1, '#aeb3b8');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(x, 0, 3, h); c.fillStyle = 'rgba(0,0,0,.07)'; c.fillRect(x + 3, 0, 2, h); }
    c.fillStyle = 'rgba(40,44,48,.55)'; c.fillRect(w - 3, 0, 3, h);
  }, [length / 1.2, 1]);
  // Tie-down rails along the walls: steel with a row of slots.
  const rails = texture(128, 16, (c, w, h) => {
    c.fillStyle = '#5b6168'; c.fillRect(0, 0, w, h);
    for (let x = 4; x < w; x += 16) { c.fillStyle = '#16181b'; c.fillRect(x, 4, 9, 8); }
  }, [(length - .6) / .4, 1]);
  // Red and white reflective tape.
  const tape = (n, upright) => texture(64, 64, (c, w, h) => {
    for (let i = 0; i < 2; i++) { c.fillStyle = i ? '#f4f4f0' : '#c8141e'; upright ? c.fillRect(0, i * h / 2, w, h / 2) : c.fillRect(i * w / 2, 0, w / 2, h); }
  }, upright ? [1, n] : [n, 1]);
  // The team name across the back of the roof.
  const name = texture(1024, 182, (c, w, h) => {
    c.fillStyle = '#1a1c1f'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a2d31'; c.fillRect(0, 0, w, 6); c.fillRect(0, h - 6, w, 6);
    if (typeof signText === 'function') signText(c, game.teamName || '', w * .07, h * .22, w * .86, h * .72, '#f1f1ec');
  });
  // Cabinets across the far end: doors above, drawers below.
  const fronts = (rows, cols, hex) => texture(512, 256, (c, w, h) => {
    c.fillStyle = hex; c.fillRect(0, 0, w, h);
    const dw = w / cols, dh = h / rows;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(k * dw + 4, r * dh + 4, dw - 8, dh - 8);
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(k * dw, r * dh, dw, 3); c.fillRect(k * dw, r * dh, 3, dh);
      c.fillStyle = '#c9ced3'; rows > 1 ? c.fillRect(k * dw + dw * .3, r * dh + dh * .22, dw * .4, 5) : c.fillRect(k * dw + dw * .45, dh * .7, dw * .1, 6);
    }
  });

  // Round parts (tires, wheels, lug nuts, axles) are shaded once, when they are made, and drawn as one mesh per hauler.
  const sun = new THREE.Vector3(-.35, .8, .55).normalize(), glint = new THREE.Vector3(-.2, .45, 1).normalize(), v = new THREE.Vector3();
  const baked = (geometry, matrix, hex, {amb = .45, dif = .6, spec = 0, gloss = 20} = {}) => {
    const g = (geometry.index ? geometry.toNonIndexed() : geometry).applyMatrix4(matrix), n = g.attributes.normal, base = linear(hex), out = [];
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i).normalize();
      const k = amb + dif * Math.max(0, v.dot(sun)) + spec * Math.max(0, v.dot(glint)) ** gloss;
      out.push(base.r * k, base.g * k, base.b * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
    return g;
  };
  const joined = list => {
    const size = list.reduce((n, g) => n + g.attributes.position.array.length, 0), position = new Float32Array(size), color = new Float32Array(size);
    let at = 0;
    for (const g of list) { position.set(g.attributes.position.array, at); color.set(g.attributes.color.array, at); at += g.attributes.position.array.length; g.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    return g;
  };
  // Profiles turned about the axle: the tire with rounded shoulders, the wheel dished in to its hub.
  const W = .13, R = .44, round = pts => pts.map(([r, h]) => new THREE.Vector2(r, h));
  const tireShape = new THREE.LatheGeometry(round([[.27, -W], [.39, -W], [.425, -W + .03], [R, -W + .075], [R, W - .075], [.425, W - .03], [.39, W], [.27, W]]), 32);
  const wheelShape = new THREE.LatheGeometry(round([[.27, -W + .01], [.27, W - .01], [.255, W + .004], [.22, W - .03], [.12, W - .04], [.105, W - .01], [.07, W + .012], [.001, W + .014]]), 32);
  const nutShape = new THREE.CylinderGeometry(.016, .016, .03, 6), axleShape = new THREE.CylinderGeometry(.055, .055, 1.9, 12), lensShape = new THREE.CylinderGeometry(.06, .06, .03, 20), ringShape = new THREE.CylinderGeometry(.075, .075, .02, 20);
  const turn = (x, y, z, side) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(-side * Math.PI / 2));
  const steel = tone('#9da3a9'), dark = tone('#1b1e21'), alloy = '#c3c9cf';
  // Every hauler shares these.
  const M = {wall: paint(.86, sideMap), accent: paint(.5), gate: paint(.8, sideMap), panels: mapped(panels), rails: mapped(rails), name: mapped(name),
    deck: mapped(plate(2.5, length, '#8d9399')), ramp: mapped(plate(2.2, 2.8, '#9aa0a6')), post: mapped(tape(8, true), .95), sill: mapped(tape(2.2), .9), bar: mapped(tape(3.5), .9),
    upper: mapped(fronts(1, 4, '#2b2f34')), lower: mapped(fronts(3, 3, '#2b2f34'))};

  const hauls = bays.map(cx => {
    const rig = new THREE.Group(), boxes = batch(), add = (...box) => boxes.box(...box), spun = [];
    const zs = n => zt - n, inner = half - .07;
    // Deck: tread plate on top. It runs into the side walls and stops just short of the ramp's hinge.
    add(2 * (half - .04), .1, length - .045, [cx, deck - .05, zs((length - .035) / 2)], faces(dark, {py: M.deck}));
    // Side walls: team color outside, aluminum panels inside, down to a skirt that leaves the wheels showing.
    for (const side of [-1, 1]) {
      const x = cx + side * (half - .035);
      add(.07, top - .03 - .5, length - .04, [x, (top - .03 + .5) / 2, zs(length / 2 + .02)], faces(dark, {[side > 0 ? 'px' : 'nx']: M.wall, [side > 0 ? 'nx' : 'px']: M.panels}));
      // A polished rub rail low on each side and a two-tone stripe along it.
      add(.04, .1, length - .17, [cx + side * (half + .012), .61, zs(length / 2 + .035)], lit('#c9ced3'));
      add(.012, .12, length - .4, [cx + side * (half + .004), 1.56, zs(length / 2 + .2)], tone('#f2f2ee'));
      add(.012, .035, length - .4, [cx + side * (half + .004), 1.66, zs(length / 2 + .2)], M.accent);
      // Tie-down rails inside.
      for (const y of [1.25, 2.55]) add(.025, .09, length - .6, [cx + side * (inner - .008), y, zs(length / 2)], faces(steel, {[side > 0 ? 'nx' : 'px']: M.rails}));
      // The rear corner posts, polished, with a strip of tape down each.
      add(.23, top + .08 - .42, .18, [cx + side * (half - .085), (top + .08 + .42) / 2, zs(-.03)], lit('#c3c9ce'));
      add(.06, 3.2, .01, [cx + side * (half - .02), 2.1, zs(-.125)], faces(dark, {pz: M.post}));
      // Clearance lights at the top corners, tail lights low on the sill.
      add(.08, .05, .03, [cx + side * (half - .085), top - .05, zs(-.13)], tone('#ff2a1f', 2.2));
      for (const [x, hex, k] of [[.96, '#ff1d12', 1.9], [.8, '#ff9a1a', 1.5]]) {
        const facing = z => new THREE.Matrix4().makeTranslation(cx + side * x, .655, zs(z)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        spun.push(baked(lensShape, facing(-.095), hex, {amb: k, dif: 0}), baked(ringShape, facing(-.085), '#2a2d31', {amb: .9, dif: 0}));
      }
      // Mud flaps behind the back wheels.
      add(.56, .42, .02, [cx + side * (half - .29), .38, zs(1.12)], lit('#141517'));
      add(.58, .04, .05, [cx + side * (half - .29), .6, zs(1.12)], lit('#c3c9ce'));
    }
    // Roof, with a polished cap along its edges and a white ceiling.
    add(2 * half + .04, .12, length - .03, [cx, top - .02, zs(length / 2 + .015)], lit('#c9ced3', {ny: tone('#e3e6e8'), py: tone('#d4d7da')}));
    // Across the top of the opening, the header with the team name and three red lights.
    add(2 * (half - .15), top + .05 - header, .15, [cx, (top + .05 + header) / 2, zs(-.025)], faces(dark, {pz: M.name}));
    for (const k of [-1, 0, 1]) add(.1, .04, .03, [cx + k * .16, top + .005, zs(-.11)], tone('#ff2a1f', 2.2));
    // The sill under the opening, with tape, and the underride bar below it on two struts.
    add(2 * (half - .15), deck - .12 - .5, .18, [cx, (deck - .12 + .5) / 2, zs(.01)], faces(dark, {py: tone('#2a2d31')}));
    add(1.3, .06, .01, [cx, .73, zs(-.085)], faces(dark, {pz: M.sill}));
    add(2.1, .1, .1, [cx, .44, zs(-.07)], faces(dark, {pz: M.bar, py: tone('#3a3e43')}));
    for (const side of [-1, 1]) add(.07, .12, .07, [cx + side * .5, .55, zs(-.02)], dark);
    // Under the deck: two frame rails, cross members and the springs that carry the axles.
    for (const side of [-1, 1]) {
      add(.1, .28, length - .55, [cx + side * .45, .655, zs(length / 2 + .275)], lit('#26292d'));
      add(.09, .08, 1.7, [cx + side * .45, .48, zs(2.375)], lit('#3a3e43'));
    }
    for (let z = .9; z < length - .4; z += 1.15) add(.86, .07, .08, [cx, .7, zs(z)], lit('#2e3236'));
    // The far end: a gray wall with cabinets above and a bench of drawers below.
    add(2 * (half - .06), top - .07 - .85, .06, [cx, (top - .07 + .85) / 2, zs(length - .06)], lit('#5d646b'));
    add(2.3, .75, .5, [cx, 3.6, zs(length - .34)], lit('#2b2f34', {pz: M.upper}));
    add(2.3, .945, .6, [cx, deck + .005 + .4725, zs(length - .39)], lit('#2b2f34', {pz: M.lower}));
    add(2.32, .04, .62, [cx, deck + .95 + .02, zs(length - .39)], lit('#c9ced3'));
    // Strip lights in two rows along the ceiling.
    const lamp = tone('#ffffff', 2.1);
    for (const x of [-.6, .6]) for (const z of [1.4, 4, 6.6]) add(.1, .03, 1.5, [cx + x, top - .1, zs(z)], lamp);
    // Wheels: two axles near the back, two wheels a side on each, with their hubs and nuts.
    for (const axle of [1.75, 3]) {
      spun.push(baked(axleShape, turn(cx, R - .015, zs(axle), 1), '#2a2d31'));
      for (const side of [-1, 1]) for (const [x, face] of [[half - .2, side], [half - .49, -side]]) {
        const at = turn(cx + side * x, R - .015, zs(axle), face);
        spun.push(baked(tireShape, at, '#1d1e20', {amb: .55, dif: .55, spec: .25, gloss: 8}));
        spun.push(baked(wheelShape, at, face === side ? alloy : '#7d848b', {amb: .5, dif: .55, spec: .9, gloss: 30}));
        if (face !== side) continue;
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2, nut = at.clone().multiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * .15, W - .025, Math.sin(a) * .15));
          spun.push(baked(nutShape, nut, '#e3e6e9', {amb: .6, dif: .5, spec: .6}));
        }
      }
    }
    rig.add(...boxes.meshes(), new THREE.Mesh(joined(spun), new THREE.MeshBasicMaterial({vertexColors: true, toneMapped: false, side: THREE.DoubleSide})));
    // A soft shadow on the apron under the trailer.
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2 * half + .7, length + .7), new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: .6, depthWrite: false, toneMapped: false,
      alphaMap: texture(64, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.filter = 'blur(6px)'; c.fillStyle = '#fff'; c.fillRect(10, 10, w - 20, h - 20); })}));
    under.rotation.x = -Math.PI / 2;
    under.position.set(cx, -.006, zs(length / 2));
    rig.add(under);
    // The ramp door. Its pivot is the hinge; the plate runs out from it, tread side up while it is down.
    const ramp = new THREE.Group(), plateW = 2 * half - .44;
    ramp.position.set(cx, deck, zt);
    const gate = batch(), face = new THREE.Mesh(new THREE.PlaneGeometry(plateW, door), M.ramp);
    gate.box(plateW, .05, door, [0, -.035, door / 2], faces(steel, {ny: M.gate}));
    for (const side of [-1, 1]) gate.box(.06, .08, door, [side * (plateW / 2 - .03), .035, door / 2], lit('#c3c9ce'));
    for (const k of [.06, .36, .66, .94]) gate.box(plateW - .06, .02, .05, [0, -.07, door * k], lit('#c3c9ce'));
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, .001, door / 2);
    ramp.add(...gate.meshes(), face);
    rig.add(ramp);
    rig.visible = false;
    group.add(rig);
    const haul = {rig, ramp, deck, door, zt, zb, cx, zf};
    setRamp(haul, 0);
    return haul;
  });
  for (const shape of [tireShape, wheelShape, nutShape, axleShape, lensShape, ringShape]) shape.dispose();
  Object.assign(stage, {hauls, haulPaint: painted});
  return group;
}

// The shop is drawn with only the first bay's door able to open. Here every other bay's door is cut out of the still
// parts of the shop into a door of its own, so each bay opens on its own.
function splitDoors(stage) {
  const room = stage.shop, d = room.data, find = name => room.group.children.find(m => m.name === name), lifts = d.bays.map(() => ({value: 0}));
  for (const key of ['door', 'doorglass']) {
    const model = find(key + '0'), still = find(key);
    if (!model) return false;
    model.material.uniforms.lift = lifts[0];
    if (!still) continue;
    const g = still.geometry, p = g.attributes.position, all = g.index.array, keep = [], own = d.bays.map(() => []);
    for (let i = 0; i < g.index.count; i += 3) {
      const tri = [all[i], all[i + 1], all[i + 2]], x = tri.reduce((n, v) => n + p.getX(v), 0) / 3, z = tri.reduce((n, v) => n + p.getZ(v), 0) / 3;
      const bay = Math.abs(z - d.door.z) < .3 ? d.bays.findIndex((b, n) => n && Math.abs(x - b) < d.door.w / 2) : -1;
      (bay > 0 ? own[bay] : keep).push(...tri);
    }
    for (const [bay, list] of own.entries()) {
      if (!list.length) continue;
      const geometry = g.clone(), m = model.material;
      geometry.setIndex(list);
      geometry.computeBoundingBox();
      const material = new THREE.ShaderMaterial({vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, defines: {...m.defines}, uniforms: {...m.uniforms, lift: lifts[bay]},
        transparent: m.transparent, depthWrite: m.depthWrite, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits});
      const mesh = new THREE.Mesh(geometry, material);
      Object.assign(mesh, {name: `${key}${bay}0`, matrixAutoUpdate: false, frustumCulled: false, renderOrder: model.renderOrder});
      room.group.add(mesh);
    }
    // The cut-out triangles go to the end of the still part, which then stops before them.
    all.set(keep);
    g.index.needsUpdate = true;
    g.setDrawRange(0, keep.length);
  }
  room.lifts = lifts;
  room.lift = {get value() { return Math.max(...lifts.map(l => l.value)); }, set value(v) { for (const l of lifts) l.value = v; }};
  return true;
}

// openDoor(amount) moves every door; openDoor(amount, bay) only that bay's. Light from outside spills through the first.
let shopDoor = null;
function openDoor(amount, bay) {
  const room = this.shop;
  if (!room.lifts) return shopDoor.call(this, amount);
  const open = room.open ||= room.lifts.map(() => 0);
  room.lifts.forEach((lift, i) => { if (bay === undefined || bay === i) { open[i] = shopSmooth(amount); lift.value = open[i] * (this.data.door.h - .12); } });
  room.shared.spill.value = open[0] ** .8;
  this.doorLamp.intensity = Math.max(...open) * 1.5;
}

// How high the ramp is under a point.
const rampAt = (haul, z) => haul.deck * clamp((haul.zb - z) / (haul.zb - haul.zt), 0, 1);
// 0: the ramp lies down to the apron. 1: it stands up and shuts the back of the hauler.
function setRamp(haul, k) {
  haul.k = k;
  const down = Math.asin(haul.deck / haul.door);
  haul.ramp.rotation.x = down + (-Math.PI / 2 - down) * k;
}

// The cars going to the race, each in its own bay with its own hauler: yours first, then your teammates', each a
// moment after the last. ids defaults to the cars entered in the next race.
const LAG = .45;
let trip = null;
function convoy(stage, ids) {
  const floor = parkedCars(), mine = playerCar();
  ids ||= [...new Set([mine, ...raceEntries()].filter(Boolean).map(c => c.id))];
  return ids.map(id => floor.findIndex(c => c.id === id)).filter(i => i >= 0 && stage.cars[i] && stage.hauls?.[i]).map((bay, j) => {
    const car = stage.cars[bay];
    return {bay, car, haul: stage.hauls[bay], lag: j * LAG, id: floor[bay].id};
  });
}
const showHaulers = (stage, going) => stage.hauls.forEach((haul, i) => { haul.rig.visible = going.some(g => g.bay === i); });

// Each car on the ramp: both axles on it, the body tilted to match.
function onRamp(car, haul, z) {
  const front = rampAt(haul, z - AXLE), rear = rampAt(haul, z + AXLE);
  car.rig.position.set(car.rig.position.x, (front + rear) / 2, z);
  car.rig.rotation.x = Math.atan2(front - rear, AXLE * 2);
  reflect(car);
}

// A car's reflection and soft shadow belong to the shop floor. As the car leaves the floor and climbs the ramp both fade
// out, so neither shows while the car is up in its hauler (the hauler has no reflection to hide the car's behind), and
// both fade back in as it comes down. The reflection stays mirrored about the floor while it fades.
function reflect({rig, mirror, shade}) {
  const k = clamp(1 - rig.position.y / .14, 0, 1);
  if (shade) {
    const full = shade.material.userData.full ??= shade.material.opacity;
    shade.material.opacity = full * k;
    shade.visible = k > 0;
  }
  if (!mirror) return;
  // Under the see-through floor there is only the dark of the room, so a reflection faded to black is gone.
  mirror.material.color.setScalar(k);
  const flip = reflect.flip ||= new THREE.Matrix4().makeScale(1, -1, 1);
  rig.updateMatrixWorld(true);
  mirror.matrixAutoUpdate = false;
  mirror.matrix.copy(rig.matrixWorld).invert().multiply(flip).multiply(rig.matrixWorld).multiply(flip);
  mirror.matrixWorldNeedsUpdate = true;
}

// Each bay's door goes up, its car drives up the ramp into its hauler, the ramp swings up behind it and the door comes
// down. Then onDark hands over to the race, which fades to black. The camera stays where it was. A hauler still shut
// from the last trip lets its ramp down first.
let shopLaunch = null;
const HELD = 3.3, AXLE = 1.4;
function loadUp(onDark, done) {
  const going = convoy(this);
  if (!going.length) return shopLaunch.call(this, onDark, done);
  trip = going.map(g => g.id);
  showHaulers(this, going);
  const z0 = this.data.carZ, span = 7 + going.at(-1).lag;
  for (const g of going) g.shut = g.haul.k || 0;
  let dark = false;
  this.run('launch', span * 1000, t => {
    const at = t * span;
    for (const {bay, car, haul, lag, shut} of going) {
      const s = at - lag, z = z0 + (haul.zt - HELD - z0) * shopSmooth((s - 1.1) / 3.2);
      this.openDoor(clamp((s - .15) / 1.05, 0, 1) * (1 - clamp((s - 5.5) / 1.1, 0, 1)), bay);
      onRamp(car, haul, z);
      car.body.position.y = s > .15 && s < 4.4 && !this.still ? Math.sin(s * 70) * .0016 : 0;
      for (const wheel of car.wheels) wheel.rotation.x = (z0 - z) / .4;
      setRamp(haul, s < 4.4 ? shut * (1 - shopSmooth((s - .35) / .8)) : shopSmooth((s - 4.4) / 1));
    }
    if (at > span - .3 && !dark) { dark = true; onDark?.(); }
  }, done);
}

// After a race the new shop opens with every car that raced already in its hauler, and all the doors shut.
function parkInHauler(stage) {
  const going = convoy(stage, trip);
  trip = null;
  if (!going.length) return false;
  stage.trip = going;
  showHaulers(stage, going);
  for (const {car, haul} of going) {
    car.rig.position.set(car.rig.position.x, haul.deck, haul.zt - HELD);
    car.rig.rotation.x = 0;
    reflect(car);
    setRamp(haul, 1);
  }
  stage.openDoor(0);
  stage.draw();
  return true;
}

// The trip out, backwards: each door up, ramp down, the car reverses down it into its bay, the ramp swings shut and the
// door comes down. The camera stays where it is. Called 'launch' so a click on the shop skips it, like the trip out.
function unload(done) {
  const going = this.trip || convoy(this), z0 = this.data.carZ, span = 7.4 + (going.at(-1)?.lag || 0);
  this.trip = null;
  this.run('launch', span * 1000, t => {
    const at = t * span;
    for (const {bay, car, haul, lag} of going) {
      const s = at - lag, end = haul.zt - HELD, z = end + (z0 - end) * shopSmooth((s - 2.2) / 3.4);
      this.openDoor(clamp((s - .3) / 1.1, 0, 1) * (1 - clamp((s - 6.1) / 1.1, 0, 1)), bay);
      setRamp(haul, s < 4 ? 1 - shopSmooth((s - 1.1) / 1) : shopSmooth((s - 5.7) / 1));
      onRamp(car, haul, z);
      car.body.position.y = s > 2 && s < 5.6 && !this.still ? Math.sin(s * 70) * .0016 : 0;
      for (const wheel of car.wheels) wheel.rotation.x = (z0 - z) / .4;
    }
  }, done);
}

// Back in the shop every car is parked in its bay and every door is down. The haulers stay as they were left.
function afterLaunch() {
  this.openDoor(0);
  for (const car of this.cars) {
    if (car.rig.parent !== this.fleet) continue;
    car.rig.position.set(car.rig.position.x, 0, this.data.carZ);
    car.rig.rotation.x = car.body.position.y = car.body.rotation.x = 0;
    reflect(car);
    for (const wheel of car.wheels) wheel.rotation.x = 0;
  }
  this.draw();
}

// The shop's clean-up expects one material on each part; parts of the hauler have one for each side.
// The room for one trophy has no group of its own, so there is nothing in it to unpack.
function unpack(room) {
  dropBanners(room);
  room?.group?.traverse(m => {
    if (!m.isMesh || !Array.isArray(m.material)) return;
    for (const material of new Set(m.material)) { material.map?.dispose(); material.dispose(); }
    m.material = new THREE.MeshBasicMaterial();
  });
}

// The menus fade away when the car sets off, rather than vanishing.
document.head.append(Object.assign(document.createElement('style'), {textContent: 'body.preview.racing :is(.bar, #screen, .levels, .turner, .stock, .shade, .corner) { transition: opacity .6s, visibility 0s .6s; }'}));

// ── Championship banners ─────────────────────────────────
// Every championship your team has won hangs from the shop's ceiling, like the title banners in an arena: your team's
// color across the top with the team's name, the champion driver's name under it (you, or the teammate who won it), the
// series' metal round the edge (bronze Grassroots, silver Challenger, gold Premier), a trophy, CHAMPIONS and the year.
// Each title adds one. The newest is raised into place when the Premier Cup postseason ends.
const METALS = ['#d39a62', '#c9d2da', '#e9bd4c'];
// Where the banners hang in each shop: how far from the door wall, the top of the row, a banner's full size, the stretch
// of ceiling the Dashboard sees, and where a short row sits in it. They read in order, the oldest title on the left. As
// titles come the row grows both ways; once the stretch is full the banners get narrower, and past the narrowest a
// second row hangs higher, behind the first, in its gaps.
const RAFTERS = {
  grassroots: {z: 3, top: 3.44, w: .52, span: [-.1, 8.4], at: 4.7, thin: .28},
  challenger: {z: 3, top: 3.9, w: .6, span: [-.2, 10.8], at: 5, thin: .3},
  premier: {z: 1.4, top: 4.72, w: .62, span: [-.4, 4.6], at: 3.2, thin: .23, rowZ: .8, rowUp: .25},
};
// A banner is this many times as tall as it is wide.
const BANNER_GAP = 1.15, BANNER_TALL = 2.25;
// Each banner's place: [x, row, width], oldest first.
function bannerPlaces(spot, n) {
  const [lo, hi] = spot.span, room = hi - lo;
  let rows = 1;
  while (rows < 3 && room / Math.max(1, Math.ceil(n / rows) - 1) / BANNER_GAP < spot.thin) rows++;
  const places = [];
  for (let r = 0, done = 0; r < rows; r++) {
    const count = Math.ceil((n - done) / (rows - r)), step = Math.min(spot.w * BANNER_GAP, count > 1 ? room / (count - 1) : room), w = Math.min(spot.w, step / BANNER_GAP);
    const start = clamp(spot.at - step * (count - 1) / 2, lo, hi - step * (count - 1));
    for (let k = 0; k < count; k++) places.push([Math.min(hi, start + k * step + (r % 2) * step / 2), r, w]);
    done += count;
  }
  return places;
}
// Your titles carry your name; a title from before names were kept on them was yours too.
const titleList = () => (game.history || []).filter(h => h.champion || h.teamChampion).map(h => ({year: h.year, level: Math.max(0, SERIES.findIndex(s => s.name === h.series)),
  driver: String((h.champion ? h.driver || game.driverName : h.teamChampion) || '')})).sort((a, b) => a.year - b.year);

function fitFont(c, text, weight, family, size, wide) {
  c.font = `${weight} ${size}px ${family}`;
  const k = Math.min(1, wide / Math.max(1, c.measureText(text).width));
  c.font = `${weight} ${Math.floor(size * k)}px ${family}`;
  return Math.floor(size * k);
}
function paintTitle(c, w, h, {year, level, driver}, team) {
  const metal = METALS[level], ink = inkOn(team), e = 18, notch = h * .09, mid = w / 2;
  const outline = (inset, cut) => { c.beginPath(); c.moveTo(inset, inset); c.lineTo(w - inset, inset); c.lineTo(w - inset, h - inset * 1.3); c.lineTo(mid, h - notch - inset * cut); c.lineTo(inset, h - inset * 1.3); c.closePath(); };
  c.clearRect(0, 0, w, h);
  outline(0, 0); c.fillStyle = metal; c.fill();
  outline(e, 1.1); c.fillStyle = '#15171a'; c.fill();
  c.save(); outline(e, 1.1); c.clip();
  // The team's color across the top with the team's name.
  c.fillStyle = team; c.fillRect(0, 0, w, 178);
  c.fillStyle = metal; c.fillRect(0, 178, w, 8);
  c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
  fitFont(c, game.teamName.toUpperCase(), 800, WIDE, 64, w - 2 * e - 44);
  c.fillText(game.teamName.toUpperCase(), mid, 100);
  // The champion driver's name under it, on the banner's black.
  c.fillStyle = '#ece8de';
  // A long name goes on two lines rather than shrinking out of reach.
  const name = driver.toUpperCase(), room = w - 2 * e - 48, cut = name.lastIndexOf(' ', name.length / 2 + 4);
  if (fitFont(c, name, 700, 'Barlow, sans-serif', 64, room) >= 46 || cut < 1) c.fillText(name, mid, 246);
  else {
    const lines = [name.slice(0, cut), name.slice(cut + 1)];
    fitFont(c, lines.reduce((a, b) => a.length > b.length ? a : b), 700, 'Barlow, sans-serif', 52, room);
    lines.forEach((line, k) => c.fillText(line, mid, 218 + k * 54));
  }
  c.fillStyle = metal; c.fillRect(mid - 46, 296, 92, 4);
  // Everything from the trophy down sits this much lower to make room for the name.
  c.translate(0, 120);
  // A trophy in the series' metal.
  c.fillStyle = metal; c.strokeStyle = metal; c.lineWidth = 13;
  const ty = 236;
  c.beginPath(); c.moveTo(mid - 74, ty); c.lineTo(mid + 74, ty); c.quadraticCurveTo(mid + 70, ty + 118, mid, ty + 136); c.quadraticCurveTo(mid - 70, ty + 118, mid - 74, ty); c.fill();
  // Each arm leaves the cup under its rim and comes back into its side: both ends lie inside the cup.
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(mid + s * 62, ty + 18); c.bezierCurveTo(mid + s * 128, ty + 2, mid + s * 124, ty + 88, mid + s * 46, ty + 90); c.stroke(); }
  c.fillRect(mid - 11, ty + 128, 22, 40);
  c.beginPath(); c.moveTo(mid - 46, ty + 186); c.lineTo(mid + 46, ty + 186); c.lineTo(mid + 36, ty + 162); c.lineTo(mid - 36, ty + 162); c.fill();
  // The series, CHAMPIONS, and the year.
  const series = SERIES[level].name.replace(/ Series$/, '').toUpperCase();
  c.fillStyle = '#ece8de';
  fitFont(c, series, 700, 'Barlow, sans-serif', 54, w - 2 * e - 56);
  c.fillText(series, mid, 486);
  c.fillStyle = metal;
  fitFont(c, 'CHAMPIONS', 800, WIDE, 70, w - 2 * e - 40);
  c.fillText('CHAMPIONS', mid, 566);
  c.fillRect(mid - 70, 622, 140, 5);
  c.fillStyle = '#ece8de';
  c.font = `700 42px Barlow, sans-serif`;
  c.fillText('YEAR', mid, 676);
  fitFont(c, String(year), 800, WIDE, 210, w - 2 * e - 70);
  c.fillText(String(year), mid, 800);
  c.restore();
}

// Builds the banners for the titles won so far, or none. All of them are painted on one picture and drawn as two
// shapes, cloth and hardware, so a long career costs the shop no more than a short one. raise: the newest is built on
// its own, to be hoisted into place (raiseBanner).
function hangBanners(stage, room, name, {raise = false} = {}) {
  dropBanners(room);
  const spot = RAFTERS[name], titles = titleList();
  if (!spot || !titles.length || !room?.data) return;
  const [, , zf, , ceiling] = room.data.size, team = teamColor(), n = titles.length, cell = n > 8 ? 192 : 256, cols = Math.min(n, 8), lines = Math.ceil(n / cols);
  const canvas = Object.assign(document.createElement('canvas'), {width: cols * cell, height: lines * cell * BANNER_TALL}), c = canvas.getContext('2d');
  titles.forEach((title, i) => {
    c.save();
    c.translate(i % cols * cell, Math.floor(i / cols) * cell * BANNER_TALL);
    c.scale(cell / 512, cell / 512);
    paintTitle(c, 512, 512 * BANNER_TALL, title, team);
    c.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  Object.assign(map, {encoding: THREE.sRGBEncoding, anisotropy: Math.min(8, stage.renderer.capabilities.getMaxAnisotropy())});
  const cloth = new THREE.MeshBasicMaterial({map, alphaTest: .5, side: THREE.DoubleSide, toneMapped: false, color: new THREE.Color(.86, .86, .86)}), metal = flat('#30343a');
  const group = new THREE.Group(), cloths = [], kit = [], places = bannerPlaces(spot, n);
  group.name = 'title banners';
  titles.forEach((title, i) => {
    const [x, row, w] = places[i], h = w * BANNER_TALL, z = zf + spot.z - row * (spot.rowZ ?? .55), top = Math.min(ceiling - .1, spot.top + row * (spot.rowUp ?? .3)), long = ceiling - .02 - top;
    const plane = new THREE.PlaneGeometry(w, h).translate(0, -h / 2, 0), uv = plane.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (i % cols + uv.getX(k)) / cols, 1 - (Math.floor(i / cols) + 1 - uv.getY(k)) / lines);
    const bar = new THREE.BoxGeometry(w + .1, .045, .045).translate(0, .01, 0);
    if (raise && i === n - 1) {
      const hung = new THREE.Group(), wires = [-1, 1].map(side => slab(.012, 1, .012, [side * w * .42, .5, 0], metal));
      hung.add(new THREE.Mesh(plane, cloth), new THREE.Mesh(bar, metal), ...wires);
      hung.userData = {wires, top, ceiling: ceiling - .02};
      hung.position.set(x, top, z);
      setDrop(hung, 0);
      group.add(hung);
      group.userData.newest = hung;
      return;
    }
    cloths.push(plane.translate(x, top, z));
    kit.push(bar.translate(x, top, z), ...[-1, 1].map(side => new THREE.BoxGeometry(.012, long, .012).translate(x + side * w * .42, top + long / 2, z)));
  });
  if (cloths.length) group.add(new THREE.Mesh(joined(cloths), cloth), new THREE.Mesh(joined(kit), metal));
  group.userData.key = bannerKey();
  room.banners = group;
  room.group.add(group);
}
// What the banners show: when any of it changes they are made again.
const bannerKey = () => JSON.stringify([titleList(), teamColor(), game.teamName, document.fonts?.check?.(`800 20px ${WIDE}`)]);
function dropBanners(room) {
  const old = room?.banners;
  if (!old) return;
  room.group.remove(old);
  const done = new Set();
  old.traverse(m => { if (m.isMesh) { m.geometry.dispose(); if (!done.has(m.material)) { done.add(m.material); m.material.map?.dispose(); m.material.dispose(); } } });
  room.banners = null;
}
// Several shapes as one, so they draw in one go.
function joined(list) {
  const parts = list.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry();
  for (const key of ['position', 'uv']) {
    const all = new Float32Array(parts.reduce((n, g) => n + g.attributes[key].array.length, 0));
    let at = 0;
    for (const g of parts) { all.set(g.attributes[key].array, at); at += g.attributes[key].array.length; }
    out.setAttribute(key, new THREE.BufferAttribute(all, parts[0].attributes[key].itemSize));
  }
  for (const g of new Set([...list, ...parts])) g.dispose();
  return out;
}
// drop: how far below its place the banner hangs. The wires always reach the ceiling.
function setDrop(hung, drop) {
  const {wires, top, ceiling} = hung.userData, y = top - drop, long = Math.max(.01, ceiling - y);
  hung.position.y = y;
  for (const wire of wires) { wire.scale.y = long; wire.position.y = long / 2; }
}
// Made again when the team's color or name, the titles, or the fonts change.
function freshBanners() {
  const room = scene?.shop;
  if (!room?.data || racing || room.banners?.userData.key === bannerKey() || (!room.banners && !titleList().length)) return;
  hangBanners(scene, room, SHOP_NAMES[shop.level]);
  if (scene.quality === 'high') room.capture();
  scene.draw();
}
// The end of the Premier Cup postseason: the new banner goes up on its wires from low over the bays, where the
// Dashboard looks, and stops in its place in the row.
function raiseBanner() {
  const room = scene?.shop;
  if (!room?.data) return;
  hangBanners(scene, room, SHOP_NAMES[shop.level], {raise: true});
  const hung = room.banners?.userData.newest;
  if (!hung) return;
  const low = hung.userData.top - 2.1, done = () => { hangBanners(scene, room, SHOP_NAMES[shop.level]); room.capture(); scene.draw(); };
  if (stillness.matches || scene.still) return done();
  setDrop(hung, hung.userData.top - low);
  // A short wait so the cards are gone first, then a steady haul that slows into place.
  scene.run('banner', 5600, t => { const k = clamp((t - .12) / .88, 0, 1), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; setDrop(hung, (hung.userData.top - low) * (1 - e)); }, done);
}

// The haulers are first seen as the car sets off, and a slow computer stops for a moment to get them ready. So they are
// drawn once ahead of that, far too small to see, while the shop has nothing else to do.
window.onShopLit = stage => setTimeout(() => (window.requestIdleCallback || setTimeout)(() => {
  const {shop: room, renderer} = stage;
  if (stage !== scene || racing || stage.warm || stage.motions.size || !stage.hauls) return;
  stage.warm = true;
  const small = new THREE.WebGLRenderTarget(8, 8), was = [room.beyond, ...stage.hauls.map(h => h.rig)].map(o => [o, o.visible]);
  small.texture.encoding = THREE.sRGBEncoding;
  try {
    for (const [o] of was) o.visible = true;
    renderer.setRenderTarget(small);
    renderer.render(room.scene, stage.camera);
  } catch (error) { console.warn(error); }
  renderer.setRenderTarget(null);
  for (const [o, seen] of was) o.visible = seen;
  small.dispose();
  stage.draw();
}), 1500);

window.onShopLoaded = (stage, name) => {
  const room = stage.shop;
  fitShelves();
  if (!ShopScene.prototype.loadUp) {
    ShopScene.prototype.loadUp = loadUp;
    shopLaunch = ShopScene.prototype.launch;
    ShopScene.prototype.launch = function (onDark, done) { return this.loadUp(onDark, done); };
    ShopScene.prototype.unload = unload;
    ShopScene.prototype.afterLaunch = afterLaunch;
    shopDoor = ShopScene.prototype.openDoor;
    ShopScene.prototype.openDoor = openDoor;
    const dispose = ShopScene.prototype.dispose;
    // Whatever goes wrong in the clean-up, the old shop's picture leaves the page and its 3D is let go. A picture left
    // behind would sit over the new shop, frozen, and hide it until the page was loaded again.
    ShopScene.prototype.dispose = function () {
      try { for (const room of Object.values(this.rooms)) unpack(room); return dispose.call(this); } finally {
        try { if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss(); } catch {}
        this.canvas.remove();
      }
    };
    // Moving up a series swaps the shop room for a bigger one, which clears the old room and its hauler first.
    const clearShop = ShopScene.prototype.clearShop;
    ShopScene.prototype.clearShop = function () { unpack(this.shop); return clearShop.call(this); };
    const tint = ShopScene.prototype.tint;
    ShopScene.prototype.tint = function (color) { tint.call(this, color); for (const m of this.haulPaint || []) m.color.copy(this.team).multiplyScalar(m.userData.team); if (this === scene) freshBanners(); this.draw(); };
  }
  room.group.remove(room.beyond);
  room.beyond.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } });
  room.beyond = hauler(stage);
  room.group.add(room.beyond);
  splitDoors(stage);
  hangPhoto(stage, room, name);
  hangBanners(stage, room, name);
  room.capture();
};

// ── After the race ───────────────────────────────────────
// Each step after a race is a card over the shop, which blurs behind it (preview-career.css). The result comes first:
// your place and your race on the left, the top 10 on the right with you under it if you were further back. Then the
// race news as a newspaper page, then everything else the race shop asks, in its own cards.
function splash(kind, html, out = 'next') {
  const box = $('#moment');
  box.className = `moment splash ${kind}`;
  box.innerHTML = html;
  return new Promise(done => {
    const finish = value => { box.onclick = box.oncancel = box.onclose = null; done(value); };
    box.onclick = e => { const b = e.target.closest('[data-answer]'); if (b && !b.disabled) finish(b.dataset.answer); };
    box.oncancel = e => { e.preventDefault(); finish(out); };
    box.onclose = () => box.showModal();
    if (!box.open) box.showModal();
    box.scrollTop = 0;
    box.querySelector('[data-answer]').focus({preventScroll: true});
  });
}
const nextButton = (word = 'Next') => `<div class="answers"><button type="button" class="pill" data-answer="next">${word}</button></div>`;
const MEDAL_TONE = ['gold', 'silver', 'bronze'];
const raceNumber = race => game.season.calendar.indexOf(race) + 1;

resultMoment = async function ({race, mine, results, notes, money}) {
  const top = results.slice(0, 10), from = mine.startingPosition, moved = from && !mine.dnf ? from - mine.position : 0, tone = mine.dnf ? 'out' : MEDAL_TONE[mine.position - 1] || '';
  const line = r => {
    const [team, driver] = String(r.displayName).split(' / ');
    return `<li class="${r.isPlayer ? 'me' : r.isTeammate || game.cars.some(c => c.id === r.carId) ? 'ours' : ''}"><span>${r.position}</span><b>${esc(driver || team)}<small>${esc(driver ? team : '')}</small></b><span>${r.dnf ? '<em>Out</em>' : r.unscored ? '' : `${r.points} pts`}</span><span>${fmt$(r.prize)}</span></li>`;
  };
  const change = !from || mine.dnf ? '' : moved > 0 ? `<em class="up">Up ${moved}</em>` : moved < 0 ? `<em class="down">Down ${-moved}</em>` : '';
  await splash('result', `<div class="sheet">
    <div class="mine">
      <h1 id="moment-title" class="spot ${tone}">${mine.dnf ? '<b>Out</b>' : `<b>${mine.position}</b><span>${ordinal(mine.position)}</span>`}<span class="sr">${mine.dnf ? 'Out of the race' : `Finished ${place(mine.position)}`}</span></h1>
      <p class="where">${esc(race.trackName)}<span>Race ${raceNumber(race)} of ${game.season.calendar.length}</span></p>
      ${tiles([!mine.unscored && tile('Points', `+${mine.points}`), tile('Championship', place(getPlayerStandingPos())), from && tile('Started', `${place(from)}${change}`)])}
      ${ledger([['Prize money', signed(money.prize), 'in'], ['Sponsors', signed(money.sponsors), 'in'], ['Entry fee', signed(-money.fee), 'out'], ['Crew pay', signed(-money.crew), 'out'], money.loans && ['Loan payment', signed(-money.loans), 'out'], [money.total < 0 ? 'You lost' : 'You made', signed(money.total), `total ${money.total < 0 ? 'out' : 'in'}`]])}
      ${notes.length ? `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    </div>
    <ol class="finish" aria-label="Top 10">${top.map(line).join('')}${mine.position > 10 ? line(results.find(r => r.isPlayer)).replace('class="me"', 'class="me beyond"') : ''}</ol>
  </div>${nextButton()}`);
};

// The news as a page of the series' paper: the headline, the finish line photo, the story, then the interview with the
// reporter's photo further down. Season and retirement news use the same page.
newsPage = function ({over, report, next, photo}) {
  const n = game.season.calendar.filter(r => r.status === 'completed').length, story = [...report.paragraphs, report.closing].filter(Boolean);
  const cut = Math.min(story.length, Math.max(1, Math.ceil(story.length / 2)));
  const talk = report.quote ? `<figure class="talk"><img src="${reporterPhoto(report.reporter)}" width="600" height="400" alt="${esc(report.reporter)} interviewing ${esc(report.playerName)}."><figcaption><blockquote>&ldquo;${esc(report.quote)}&rdquo;</blockquote><cite>${esc(report.playerName)}, speaking to ${esc(report.reporter)}</cite></figcaption></figure>` : '';
  const lane = lanePhoto?.report === report ? lanePhoto : null;
  lanePhoto = null;
  const read = splash('paper', `<article class="page">
    <header class="mast"><p class="name">The Stock Car Times</p><p class="date"><span>${esc(over)}</span><span>Year ${game.season.year}</span>${over === 'Race News' && n ? `<span>Race ${n}</span>` : ''}</p></header>
    <h1 id="moment-title">${esc(report.headline)}</h1>
    <p class="by">By ${esc(report.reporter)}</p>
    ${photo ? `<figure class="shot"><figcaption>${esc(photo.leaderName)} takes the checkered flag.</figcaption></figure>` : ''}
    ${lane ? `<figure class="shot lane"><figcaption>${esc(lane.line)}</figcaption></figure>` : ''}
    <div class="copy first">${story.slice(0, cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>
    ${talk}
    ${story.length > cut ? `<div class="copy">${story.slice(cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
  </article>${nextButton(next)}`);
  if (photo) {
    photo.canvas.setAttribute('role', 'img');
    photo.canvas.setAttribute('aria-label', `${photo.leaderName} crossing the finish line`);
    $('#moment .shot').prepend(photo.canvas);
  }
  if (lane) {
    lane.canvas.setAttribute('role', 'img');
    lane.canvas.setAttribute('aria-label', 'The winning car in Victory Lane with the trophy on its roof');
    $('#moment .lane').prepend(lane.canvas);
  }
  return read;
};

// ── Opening the career ───────────────────────────────────
// Premier Intro Preview on the menu: the Challenger sample with its season run to the end and you in the top three,
// waiting on the Dashboard for Begin Postseason.
async function introSeason() {
  racing = true;
  try {
    await loadRaceFiles();
    for (let left = game.season.calendar.length; left > 0 && !isSeasonOver(); left--) {
      repairAllCars();
      runRace(true);
      pendingRaceNews = null;
      for (const key of ['ownerCall', 'pendingQuits', 'pendingRivalry', 'pendingRetirementNotice']) delete game[key];
      for (const t of game.trophies) delete t.unclaimed;
      for (const o of game.sponsorship.offers) o.announced = true;
    }
    const table = getStandings(), me = table.find(e => e.id === 'player');
    if (table.indexOf(me) > 2) me.points = table[2].points + 1;
  } catch (error) { console.warn(error); }
  racing = false;
  shop.tab.dashboard = 'home';
  redrawAll();
  visit('dashboard');
}

{
  const query = new URLSearchParams(location.search), slot = query.get('slot'), sample = Math.max(0, SHOP_NAMES.indexOf(query.get('sample')));
  if (slot !== null && !(/^[0-4]$/.test(slot) && loadFromSlot(+slot))) location.replace('/preview.html#career');
  else {
    // The race files come once the shop is up, so they never slow it down.
    enterShop(slot === null ? sample : game.currentSeries, slot === null ? startSample(sample) : game).then(() => setTimeout(() => fetchTrack(shop.level), 2500));
    if (slot === null && query.has('intro')) introSeason();
    if (slot === null && query.has('champion')) championSeason();
    if (slot === null && query.has('playoffs')) championSeason(query.get('playoffs'));
    if (slot !== null) startGuide();
  }
}
