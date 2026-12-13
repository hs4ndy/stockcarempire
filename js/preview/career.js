// The race shop inside the Version 1.0 Preview: opens the career you picked and runs its races for real.
// Loaded last, and only by garage-test.html?preview. The plain race shop test never sees this file.
document.body.classList.add('preview');
document.head.append(Object.assign(document.createElement('link'), {rel: 'stylesheet', href: 'preview-career.css'}));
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
  if (!document.body.classList.contains('flat')) await openShop();
  // The car comes home: the dark lifts on the shut shop, and the car backs out of the hauler into its bay.
  // Without the 3D shop, or with reduced motion, the result opens over the dark and the dark goes once it has arrived.
  if (scene?.data && !scene.still && parkInHauler(scene)) {
    await darken(false, 520);
    // If the trip home is held up (the 3D view lost, the page asleep), the results come anyway.
    const stage = scene;
    await new Promise(done => { stage.unload(done); setTimeout(() => { stage.stop('launch', true); done(); }, 11000); });
  } else settled($('#moment')).then(() => darken(false, 180));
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

// ── The shop, as the preview has it ──────────────────────
// Every car keeps its own bay (panels.js), so switching cars never moves one.
window.keepBays = true;

// A banner with no sponsor on it carries the team's name in the team's color.
const bannerPaint = paintBanner;
paintBanner = (c, w, h, slot) => bannerPaint(c, w, h, {...slot, open: false});

// At the end of a season each of your drivers would move up or down by their own place in the standings, by the same
// rule as yours. One who would end up in another series than you leaves the team. Their car stays with you.
const closeSeason = endSeason;
endSeason = function () {
  const series = SERIES[game.currentSeries], from = game.currentSeries, table = getStandings();
  const goes = pos => from < 2 && pos <= series.promotionSpots ? from + 1 : from > 0 && series.relegationSpots > 0 && pos > table.length - series.relegationSpots ? from - 1 : from;
  const moves = table.map((e, i) => e.isTeamCar && {driverId: e.driverId, carId: e.id, to: goes(i + 1)}).filter(Boolean);
  const info = closeSeason();
  const gone = moves.filter(m => m.to !== game.currentSeries && game.hiredDrivers.some(h => h.driverId === m.driverId));
  if (!gone.length) return info;
  for (const {driverId} of gone) fireDriver(driverId);
  const told = gone.map(({driverId, carId, to}) => {
    const name = HIREABLE_DRIVERS.find(d => d.id === driverId)?.name || 'Your driver', car = game.cars.find(c => c.id === carId);
    return `${name} ${to > from ? 'moves up to' : to < from ? 'moves down to' : 'stays in'} the ${SERIES[to].name} and leaves the team${car ? `; car #${car.number} stays with you` : ''}.`;
  });
  info.message = [info.message, ...told].join(' ');
  info.released = gone.map(m => m.driverId);
  saveGame();
  return info;
};

// A season that takes you up from the Challenger Series ends with your Premier Cup car shown on a stage
// (js/preview/reveal.js). Then the season's cards come up over the shop as before.
const closeYear = offSeason;
offSeason = async function () {
  if (!isSeasonOver() || racing) return;
  if (game.currentSeries !== 1 || getPlayerStandingPos() > SERIES[1].promotionSpots || !scene?.data) return closeYear();
  racing = true;
  await darken(true, 700);
  let show = null;
  try {
    await Promise.all([load(carModel(2), true), load('js/preview/reveal.js', true)]);
    const car = playerCar(), logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
    show = new Reveal({color: car.color, number: car.number, ...carAppearance(car), classId: 'premier', hoodSponsorId: logo}, {still: stillness.matches, low: raceGraphicsPreset() === 'low'});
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

function hangPhoto(room, name) {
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
    room.capture();
    scene?.draw();
  });
  frame.add(photo);
  room.group.add(frame);
}

// Every bay has a hauler waiting behind its door: the back of a car hauler, open, with its ramp down to the apron.
// Its sides wear your team color. Only the haulers of cars going to the race are shown.
function hauler(stage) {
  const group = ShopScene.prototype.outside.call(stage), d = stage.data, zf = d.size[2], bays = d.bays;
  // The ramp is the hauler's back door: hinged at the deck, it lies down to the apron and swings up to close.
  const deck = .9, header = 3.75, door = header - deck, run = Math.sqrt(door * door - deck * deck), zb = zf - .4, zt = zb - run;
  const length = 8.6, half = 1.28, top = 4.1, team = stage.team.clone();
  const painted = [], paint = shade => { const m = new THREE.MeshBasicMaterial({color: team.clone().multiplyScalar(shade), toneMapped: false}); m.userData.team = shade; painted.push(m); return m; };
  const plate = (w, h, tone) => {
    const map = r3dTex(128, 128, (c, cw, chh) => {
      c.fillStyle = tone; c.fillRect(0, 0, cw, chh);
      for (let yy = 0; yy < chh; yy += 16) for (let xx = (yy / 16) % 2 * 8; xx < cw; xx += 16) {
        c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(xx + 2, yy + 5, 7, 2);
        c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(xx + 3, yy + 7, 7, 2);
      }
    });
    map.encoding = THREE.sRGBEncoding;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(w, h);
    return new THREE.MeshBasicMaterial({map, toneMapped: false});
  };
  // Behind the haulers, a dark lot at night instead of the painted grandstand, wide enough for every bay.
  const night = r3dTex(1024, 512, (c, w, h) => {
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
  night.encoding = THREE.sRGBEncoding;
  const [back, apron] = group.children, mid = (bays[0] + bays.at(-1)) / 2, wide = (bays.at(-1) - bays[0] + 26) / 26;
  back.material.map = night;
  back.material.color = new THREE.Color(1, 1, 1);
  for (const plane of [back, apron]) { plane.position.x = mid; plane.scale.x = wide; }
  const inside = flat('#c3c7cb'), steel = flat('#a9aeb3'), dark = flat('#1c1f22'), tires = flat('#141517'), wall = paint(.82), roof = paint(.9);
  const floor = faces(dark, {py: plate(2.5, length, '#8d9399')}), tread = plate(2.2, 2.8, '#9aa0a6'), plateW = 2 * half - .36;
  const lamp = new THREE.MeshBasicMaterial({color: new THREE.Color(2.2, 2.2, 2.1), toneMapped: false}), red = new THREE.MeshBasicMaterial({color: new THREE.Color(1.4, .05, .05), toneMapped: false});
  const stripe = flat('#f2f2ee'), far = flat('#8e959b'), ceiling = faces(roof, {ny: flat('#dfe2e4')});
  const hauls = bays.map(cx => {
    const rig = new THREE.Group();
    // Floor, walls, roof and the far end.
    rig.add(slab(2 * half, .22, length, [cx, deck - .11, zt - length / 2], floor));
    rig.add(slab(2 * half, .34, length - .6, [cx, deck - .39, zt - length / 2 - .3], dark));
    for (const side of [-1, 1]) {
      const x = cx + side * (half - .035);
      rig.add(slab(.07, top - deck + .56, length, [x, (top + deck - .56) / 2, zt - length / 2], faces(wall, {[side < 0 ? 'px' : 'nx']: inside, pz: steel})));
      // Rear posts, the tires under the back and the hubs in them.
      rig.add(slab(.16, top - deck + .56, .16, [cx + side * (half - .08), (top + deck - .56) / 2, zt + .08], steel));
      for (const k of [2, 3.25]) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(.44, .44, .34, 20), tires);
        tire.rotation.z = Math.PI / 2;
        tire.position.set(cx + side * (half - .3), .44, zt - k);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .36, 16), steel);
        hub.rotation.z = Math.PI / 2;
        hub.position.copy(tire.position);
        rig.add(tire, hub);
      }
    }
    rig.add(slab(2 * half, .1, length, [cx, top - .05, zt - length / 2], ceiling));
    rig.add(slab(2 * half, top - header, .18, [cx, (top + header) / 2, zt + .09], steel));
    rig.add(slab(2 * half - .14, top - deck, .05, [cx, (top + deck) / 2, zt - length], far));
    // A stripe down each side and the lights along the ceiling.
    for (const side of [-1, 1]) rig.add(slab(.075, .22, length - .3, [cx + side * half, 1.9, zt - length / 2], stripe));
    for (const z of [1.4, 4.2, 7]) rig.add(slab(.16, .03, 1.7, [cx, top - .12, zt - z], lamp));
    // The bumper with its reflectors.
    rig.add(slab(2.3, .14, .14, [cx, .52, zt + .1], dark));
    for (const side of [-1, 1]) rig.add(slab(.3, .1, .02, [cx + side * .9, .52, zt + .18], red));
    // The ramp door. Its pivot is the hinge; the plate runs out from it, tread side up while it is down.
    const ramp = new THREE.Group();
    ramp.position.set(cx, deck, zt);
    const under = slab(plateW, .06, door, [0, -.035, door / 2], steel), face = new THREE.Mesh(new THREE.PlaneGeometry(plateW, door), tread);
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, .001, door / 2);
    ramp.add(under, face);
    for (const side of [-1, 1]) ramp.add(slab(.06, .1, door, [side * (plateW / 2 - .03), .05, door / 2], dark));
    for (const k of [.3, .7]) ramp.add(slab(plateW - .1, .04, .06, [0, -.08, door * k], dark));
    rig.add(ramp);
    rig.visible = false;
    group.add(rig);
    const haul = {rig, ramp, deck, door, zt, zb, cx, zf};
    setRamp(haul, 0);
    return haul;
  });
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
    const car = stage.cars[bay], tail = [];
    car.body.traverse(m => { if (m.name === 'taillight') tail.push(m.material); });
    return {bay, car, tail, haul: stage.hauls[bay], lag: j * LAG, id: floor[bay].id};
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

// A car's reflection stays in the shop floor wherever the car goes: as it climbs the ramp, the reflection sinks away
// under the apron instead of rising with the car into the hauler. Its soft shadow is wider than the ramp and the
// hauler, so it fades as the car leaves the floor rather than showing through the hauler's sides.
function reflect({rig, mirror, shade}) {
  if (shade) {
    const full = shade.material.userData.full ??= shade.material.opacity;
    shade.material.opacity = full * clamp(1 - rig.position.y / .2, 0, 1);
    shade.visible = shade.material.opacity > 0;
  }
  if (!mirror) return;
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
    for (const {bay, car, tail, haul, lag, shut} of going) {
      const s = at - lag, z = z0 + (haul.zt - HELD - z0) * shopSmooth((s - 1.1) / 3.2);
      this.openDoor(clamp((s - .15) / 1.05, 0, 1) * (1 - clamp((s - 5.5) / 1.1, 0, 1)), bay);
      for (const m of tail) m.color.copy(s > .12 && s < 4.4 ? TAIL_ON : TAIL_OFF);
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
    for (const {bay, car, tail, haul, lag} of going) {
      const s = at - lag, end = haul.zt - HELD, z = end + (z0 - end) * shopSmooth((s - 2.2) / 3.4);
      this.openDoor(clamp((s - .3) / 1.1, 0, 1) * (1 - clamp((s - 6.1) / 1.1, 0, 1)), bay);
      setRamp(haul, s < 4 ? 1 - shopSmooth((s - 1.1) / 1) : shopSmooth((s - 5.7) / 1));
      for (const m of tail) m.color.copy(s > 2 && s < 5.7 ? TAIL_ON : TAIL_OFF);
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
    car.body.traverse(m => { if (m.name === 'taillight') m.material.color.copy(TAIL_OFF); });
  }
  this.draw();
}

// The shop's clean-up expects one material on each part; parts of the hauler have one for each side.
function unpack(room) {
  room?.group.traverse(m => {
    if (!m.isMesh || !Array.isArray(m.material)) return;
    for (const material of new Set(m.material)) { material.map?.dispose(); material.dispose(); }
    m.material = new THREE.MeshBasicMaterial();
  });
}

// The menus fade away when the car sets off, rather than vanishing.
document.head.append(Object.assign(document.createElement('style'), {textContent: 'body.preview.racing :is(.bar, #screen, .levels, .turner, .stock, .shade, .corner) { transition: opacity .6s, visibility 0s .6s; }'}));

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
    ShopScene.prototype.dispose = function () { for (const room of Object.values(this.rooms)) unpack(room); return dispose.call(this); };
    // Moving up a series swaps the shop room for a bigger one, which clears the old room and its hauler first.
    const clearShop = ShopScene.prototype.clearShop;
    ShopScene.prototype.clearShop = function () { unpack(this.shop); return clearShop.call(this); };
    const tint = ShopScene.prototype.tint;
    ShopScene.prototype.tint = function (color) { tint.call(this, color); for (const m of this.haulPaint || []) m.color.copy(this.team).multiplyScalar(m.userData.team); this.draw(); };
  }
  room.group.remove(room.beyond);
  room.beyond.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } });
  room.beyond = hauler(stage);
  room.group.add(room.beyond);
  splitDoors(stage);
  hangPhoto(room, name);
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
    return `<li class="${r.isPlayer ? 'me' : r.isTeammate || game.cars.some(c => c.id === r.carId) ? 'ours' : ''}"><span>${r.position}</span><b>${esc(driver || team)}<small>${esc(driver ? team : '')}</small></b><span>${r.dnf ? '<em>Out</em>' : `${r.points} pts`}</span><span>${fmt$(r.prize)}</span></li>`;
  };
  const change = !from || mine.dnf ? '' : moved > 0 ? `<em class="up">Up ${moved}</em>` : moved < 0 ? `<em class="down">Down ${-moved}</em>` : '';
  await splash('result', `<div class="sheet">
    <div class="mine">
      <h1 id="moment-title" class="spot ${tone}">${mine.dnf ? '<b>Out</b>' : `<b>${mine.position}</b><span>${ordinal(mine.position)}</span>`}<span class="sr">${mine.dnf ? 'Out of the race' : `Finished ${place(mine.position)}`}</span></h1>
      <p class="where">${esc(race.trackName)}<span>Race ${raceNumber(race)} of ${game.season.calendar.length}</span></p>
      ${tiles([tile('Points', `+${mine.points}`), tile('Championship', place(getPlayerStandingPos())), from && tile('Started', `${place(from)}${change}`)])}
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
  const read = splash('paper', `<article class="page">
    <header class="mast"><p class="name">The Stock Car Times</p><p class="date"><span>${esc(over)}</span><span>Year ${game.season.year}</span>${over === 'Race News' && n ? `<span>Race ${n}</span>` : ''}</p></header>
    <h1 id="moment-title">${esc(report.headline)}</h1>
    <p class="by">By ${esc(report.reporter)}</p>
    ${photo ? `<figure class="shot"><figcaption>${esc(photo.leaderName)} takes the checkered flag.</figcaption></figure>` : ''}
    <div class="copy first">${story.slice(0, cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>
    ${talk}
    ${story.length > cut ? `<div class="copy">${story.slice(cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
  </article>${nextButton(next)}`);
  if (photo) {
    photo.canvas.setAttribute('role', 'img');
    photo.canvas.setAttribute('aria-label', `${photo.leaderName} crossing the finish line`);
    $('#moment .shot').prepend(photo.canvas);
  }
  return read;
};

// ── Opening the career ───────────────────────────────────
// Premier Intro Preview on the menu: the Challenger sample with its season run to the end and you in the top three,
// waiting on the Dashboard for Begin Off-Season.
async function introSeason() {
  racing = true;
  try {
    await loadRaceFiles();
    while (!isSeasonOver()) {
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
  if (slot !== null && !(/^[0-4]$/.test(slot) && loadFromSlot(+slot))) location.replace('preview.html#career');
  else {
    enterShop(slot === null ? sample : game.currentSeries, slot === null ? startSample(sample) : game);
    if (slot === null && query.has('intro')) introSeason();
    const status = slot === null ? '' : game.tutorial?.status;
    if (status === 'offered') offerGuide(); else if (status === 'in-progress') { guide.step = 0; drawGuide(); }
    setTimeout(() => fetchTrack(shop.level), 4000);
  }
}
