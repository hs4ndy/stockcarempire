// The race shop inside the Version 1.0 Preview: opens the career you picked and runs its races for real.
// Loaded last, and only by garage-test.html?preview. The plain race shop test never sees this file.
document.body.classList.add('preview');
$('.corner a').href = 'preview.html';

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
  location.href = 'preview.html#career';
};

// ── The race itself ──────────────────────────────────────
// The same field, strengths and order as the game's own career race.
function careerField(mine) {
  const numbers = new Set([carNumberKey(mine.number || 1)]), names = new Set([game.driverName || game.teamName]), contenders = championshipContenderIds(), field = [];
  const number = wanted => {
    let n = wanted;
    if (!n || numbers.has(carNumberKey(n))) do n = randInt(2, 99); while (numbers.has(String(n)));
    numbers.add(carNumberKey(n));
    return n;
  };
  const driver = wanted => {
    const free = AI_DRIVER_NAMES.filter(n => !names.has(n)), name = wanted && !names.has(wanted) ? wanted : free.length ? pick(free) : `${pick(AI_DRIVER_NAMES).split(' ')[1]} #${names.size}`;
    names.add(name);
    return name;
  };
  for (const car of game.cars) {
    const hired = car !== mine && hireForCar(car.id);
    if (!hired) continue;
    if (!car.driverName) car.driverName = driver();
    field.push({entrantId: car.id, carId: car.id, name: driver(HIREABLE_DRIVERS.find(d => d.id === hired.driverId)?.name || car.driverName), teamName: game.teamName, color: car.color || mine.color, number: number(car.number),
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
    qualifyBoost: Math.round(staffTotal('qualifying') / ANALYST_QUALI_BONUS), qualifyAI: true, aiEntries};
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

// Called once your car has left the shop. Gives back the race day, or nothing if it could not load.
async function driveRace(files) {
  const ready = Promise.all([files, loadTrack(shop.level), files.then(() => load('js/news-data/quit.js'))]);
  ready.catch(() => {});
  await darken(true);
  try { await ready; } catch (error) { console.warn(error); }
  if (typeof simulateRace !== 'function' || typeof launch3DRace !== 'function' || typeof gameConfirm !== 'function' || typeof RACE_QUIT_NEWS_ARTICLES === 'undefined') { darken(false); return null; }
  const book = enterRace();
  // The shop is packed away for the race, so the race has the graphics memory, and built again behind the results.
  try { scene?.dispose(); } catch {}
  scene = null;
  $('#shop').classList.remove('lit');
  const run = await runTrack(careerRace(book.car));
  const day = closeRace(book, trackResults(run, book), {photo: run.photo, quit: run.quit, rivals: run.order});
  if (!document.body.classList.contains('flat')) openShop();
  // The result opens over the dark; the dark goes once it has arrived.
  settled($('#moment')).then(() => darken(false, 180));
  return day;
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
  $('#guide')?.remove();
  for (const lit of document.querySelectorAll('.guided')) lit.classList.remove('guided');
}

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
  try { scene?.dispose(); } catch {}
  scene = null;
  $('#shop').classList.remove('lit');
  const run = await runTrack({playerColor: mine.color, playerNumber: mine.number, playerAppearance: carAppearance(mine), playerName: game.driverName, playerPower: .6, fieldSize: 12, seriesId: 'grassroots', difficulty: game.difficulty || DEFAULT_DIFFICULTY,
    aiEntries: Array.from({length: 11}, (_, i) => ({entrantId: `practice-${i + 1}`, name: `Practice Driver ${i + 1}`, color: colors[i % colors.length], number: i + 2, power: .48 + (i % 4) * .055})), finishDistance: 3500, practiceTips: true});
  if (!document.body.classList.contains('flat')) openShop();
  setTimeout(() => darken(false, 0), 600);
  if (run) guide.step++;
  drawGuide();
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

// ── Opening the career ───────────────────────────────────
{
  const query = new URLSearchParams(location.search), slot = query.get('slot'), sample = Math.max(0, SHOP_NAMES.indexOf(query.get('sample')));
  if (slot !== null && !(/^[0-4]$/.test(slot) && loadFromSlot(+slot))) location.replace('preview.html#career');
  else {
    enterShop(slot === null ? sample : game.currentSeries, slot === null ? startSample(sample) : game);
    const status = slot === null ? '' : game.tutorial?.status;
    if (status === 'offered') offerGuide(); else if (status === 'in-progress') { guide.step = 0; drawGuide(); }
    setTimeout(() => fetchTrack(shop.level), 4000);
  }
}
