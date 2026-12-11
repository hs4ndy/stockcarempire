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

// New Career goes back to the preview's own career screen. Retiring still opens the Hall of Fame.
const freshSample = startOver;
startOver = (place, tab) => {
  if (tab) return freshSample(place, tab);
  localStorage.setItem('careerTab', 'new');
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
  setTimeout(() => darken(false, 0), 600);
  return day;
}

// ── Opening the career ───────────────────────────────────
{
  const query = new URLSearchParams(location.search), slot = query.get('slot'), sample = Math.max(0, SHOP_NAMES.indexOf(query.get('sample')));
  if (slot !== null && !(/^[0-4]$/.test(slot) && loadFromSlot(+slot))) location.replace('preview.html#career');
  else {
    enterShop(slot === null ? sample : game.currentSeries, slot === null ? startSample(sample) : game);
    setTimeout(() => fetchTrack(shop.level), 4000);
  }
}
