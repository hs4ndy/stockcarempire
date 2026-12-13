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
    await new Promise(done => { stage.unload(done); setTimeout(() => { stage.stop('launch', true); done(); }, 9000); });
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

// The back of a car hauler, open, with its ramp down to the apron. Its sides wear your team color.
function hauler(stage) {
  const group = ShopScene.prototype.outside.call(stage), d = stage.data, cx = d.bays[0], zf = d.size[2];
  // The ramp is the hauler's back door: hinged at the deck, it lies down to the apron and swings up to close.
  const deck = .9, header = 3.75, door = header - deck, run = Math.sqrt(door * door - deck * deck), zb = zf - .4, zt = zb - run;
  const length = 8.6, half = 1.28, top = 4.1, team = stage.team.clone(), rig = new THREE.Group();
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
  // Behind the hauler, a dark lot at night instead of the painted grandstand.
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
  group.children[0].material.map = night;
  group.children[0].material.color = new THREE.Color(1, 1, 1);
  const inside = flat('#c3c7cb'), steel = flat('#a9aeb3'), dark = flat('#1c1f22');
  // Floor, walls, roof and the far end.
  rig.add(slab(2 * half, .22, length, [cx, deck - .11, zt - length / 2], faces(dark, {py: plate(2.5, length, '#8d9399')})));
  rig.add(slab(2 * half, .34, length - .6, [cx, deck - .39, zt - length / 2 - .3], dark));
  for (const side of [-1, 1]) {
    const x = cx + side * (half - .035);
    rig.add(slab(.07, top - deck + .56, length, [x, (top + deck - .56) / 2, zt - length / 2], faces(paint(.82), {[side < 0 ? 'px' : 'nx']: inside, pz: steel})));
    // Rear posts, the tires under the back and the fenders over them.
    rig.add(slab(.16, top - deck + .56, .16, [cx + side * (half - .08), (top + deck - .56) / 2, zt + .08], steel));
    for (const k of [2, 3.25]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(.44, .44, .34, 20), flat('#141517'));
      tire.rotation.z = Math.PI / 2;
      tire.position.set(cx + side * (half - .3), .44, zt - k);
      rig.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .36, 16), steel);
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(tire.position);
      rig.add(hub);
    }
  }
  rig.add(slab(2 * half, .1, length, [cx, top - .05, zt - length / 2], faces(paint(.9), {ny: flat('#dfe2e4')})));
  rig.add(slab(2 * half, top - header, .18, [cx, (top + header) / 2, zt + .09], steel));
  rig.add(slab(2 * half - .14, top - deck, .05, [cx, (top + deck) / 2, zt - length], flat('#8e959b')));
  // A stripe down each side and the lights along the ceiling.
  for (const side of [-1, 1]) rig.add(slab(.075, .22, length - .3, [cx + side * half, 1.9, zt - length / 2], flat('#f2f2ee')));
  for (const z of [1.4, 4.2, 7]) rig.add(slab(.16, .03, 1.7, [cx, top - .12, zt - z], new THREE.MeshBasicMaterial({color: new THREE.Color(2.2, 2.2, 2.1), toneMapped: false})));
  // The bumper with its reflectors.
  rig.add(slab(2.3, .14, .14, [cx, .52, zt + .1], dark));
  for (const side of [-1, 1]) rig.add(slab(.3, .1, .02, [cx + side * .9, .52, zt + .18], new THREE.MeshBasicMaterial({color: new THREE.Color(1.4, .05, .05), toneMapped: false})));
  // The ramp door. Its pivot is the hinge; the plate runs out from it, tread side up while it is down.
  const ramp = new THREE.Group(), plateW = 2 * half - .36;
  ramp.position.set(cx, deck, zt);
  const back = slab(plateW, .06, door, [0, -.035, door / 2], steel);
  const tread = new THREE.Mesh(new THREE.PlaneGeometry(plateW, door), plate(2.2, 2.8, '#9aa0a6'));
  tread.rotation.x = -Math.PI / 2;
  tread.position.set(0, .001, door / 2);
  ramp.add(back, tread);
  for (const side of [-1, 1]) ramp.add(slab(.06, .1, door, [side * (plateW / 2 - .03), .05, door / 2], dark));
  for (const k of [.3, .7]) ramp.add(slab(plateW - .1, .04, .06, [0, -.08, door * k], dark));
  rig.add(ramp);
  group.add(rig);
  Object.assign(stage, {haul: {ramp, deck, door, zt, zb, cx, zf, paint: painted}});
  setRamp(stage.haul, 0);
  return group;
}

// How high the ramp is under a point.
const rampAt = (haul, z) => haul.deck * clamp((haul.zb - z) / (haul.zb - haul.zt), 0, 1);
// 0: the ramp lies down to the apron. 1: it stands up and shuts the back of the hauler.
function setRamp(haul, k) {
  haul.k = k;
  const down = Math.asin(haul.deck / haul.door);
  haul.ramp.rotation.x = down + (-Math.PI / 2 - down) * k;
}

// The shop door goes up, the car drives up the ramp into the hauler, the ramp swings up behind it, the shop door
// comes down, and onDark hands over to the race, which fades to black. The camera stays where it was. A hauler
// still shut from the last trip lets its ramp down first.
let shopLaunch = null;
const HELD = 3.3, AXLE = 1.4;
function loadUp(onDark, done) {
  const haul = this.haul, car = this.cars[0];
  if (!haul || !car) return shopLaunch.call(this, onDark, done);
  const z0 = this.data.carZ, end = haul.zt - HELD, axle = AXLE, tail = [], shut = haul.k || 0;
  car.body.traverse(m => { if (m.name === 'taillight') tail.push(m.material); });
  let dark = false;
  this.run('launch', 7000, t => {
    const s = t * 7, go = shopSmooth((s - 1.1) / 3.2), z = z0 + (end - z0) * go;
    this.openDoor(clamp((s - .15) / 1.05, 0, 1) * (1 - clamp((s - 5.5) / 1.1, 0, 1)));
    for (const m of tail) m.color.copy(s > .12 && s < 4.4 ? TAIL_ON : TAIL_OFF);
    const front = rampAt(haul, z - axle), rear = rampAt(haul, z + axle);
    car.rig.position.set(car.rig.position.x, (front + rear) / 2, z);
    car.rig.rotation.x = Math.atan2(front - rear, axle * 2);
    car.body.position.y = s > .15 && s < 4.4 && !this.still ? Math.sin(s * 70) * .0016 : 0;
    for (const wheel of car.wheels) wheel.rotation.x = (z0 - z) / .4;
    setRamp(haul, s < 4.4 ? shut * (1 - shopSmooth((s - .35) / .8)) : shopSmooth((s - 4.4) / 1));
    if (s > 6.7 && !dark) { dark = true; onDark?.(); }
  }, done);
}

// After a race the new shop opens with the car already in the hauler and both doors shut.
function parkInHauler(stage) {
  const haul = stage.haul, car = stage.cars[0];
  if (!haul || !car) return false;
  car.rig.position.set(car.rig.position.x, haul.deck, haul.zt - HELD);
  car.rig.rotation.x = 0;
  setRamp(haul, 1);
  stage.openDoor(0);
  stage.draw();
  return true;
}

// The trip out, backwards: shop door up, ramp down, the car reverses down it into its bay, the ramp swings shut and the
// shop door comes down. The camera stays where it is. Called 'launch' so a click on the shop skips it, like the trip out.
function unload(done) {
  const haul = this.haul, car = this.cars[0], z0 = this.data.carZ, end = haul.zt - HELD, tail = [];
  car.body.traverse(m => { if (m.name === 'taillight') tail.push(m.material); });
  this.run('launch', 7400, t => {
    const s = t * 7.4, back = shopSmooth((s - 2.2) / 3.4), z = end + (z0 - end) * back;
    this.openDoor(clamp((s - .3) / 1.1, 0, 1) * (1 - clamp((s - 6.1) / 1.1, 0, 1)));
    setRamp(haul, s < 4 ? 1 - shopSmooth((s - 1.1) / 1) : shopSmooth((s - 5.7) / 1));
    for (const m of tail) m.color.copy(s > 2 && s < 5.7 ? TAIL_ON : TAIL_OFF);
    const front = rampAt(haul, z - AXLE), rear = rampAt(haul, z + AXLE);
    car.rig.position.set(car.rig.position.x, (front + rear) / 2, z);
    car.rig.rotation.x = Math.atan2(front - rear, AXLE * 2);
    car.body.position.y = s > 2 && s < 5.6 && !this.still ? Math.sin(s * 70) * .0016 : 0;
    for (const wheel of car.wheels) wheel.rotation.x = (z0 - z) / .4;
  }, done);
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
  if (!ShopScene.prototype.loadUp) {
    ShopScene.prototype.loadUp = loadUp;
    shopLaunch = ShopScene.prototype.launch;
    ShopScene.prototype.launch = function (onDark, done) { return this.loadUp(onDark, done); };
    const after = ShopScene.prototype.afterLaunch;
    ShopScene.prototype.unload = unload;
    // Back in the bay, the hauler stays as it was left: shut after a trip, open if the trip never happened.
    ShopScene.prototype.afterLaunch = function () { const car = this.cars[0]; if (car) { car.rig.position.y = 0; car.rig.rotation.x = 0; } return after.call(this); };
    const dispose = ShopScene.prototype.dispose;
    ShopScene.prototype.dispose = function () { for (const room of Object.values(this.rooms)) unpack(room); return dispose.call(this); };
    // Moving up a series swaps the shop room for a bigger one, which clears the old room and its hauler first.
    const clearShop = ShopScene.prototype.clearShop;
    ShopScene.prototype.clearShop = function () { unpack(this.shop); return clearShop.call(this); };
    const tint = ShopScene.prototype.tint;
    ShopScene.prototype.tint = function (color) { tint.call(this, color); for (const m of this.haul?.paint || []) m.color.copy(this.team).multiplyScalar(m.userData.team); this.draw(); };
  }
  room.group.remove(room.beyond);
  room.beyond.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } });
  room.beyond = hauler(stage);
  room.group.add(room.beyond);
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
