// The stage behind the screens, and the race and car pages that Quick Race, Split Screen and the lobby share.
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js';
const CAR_SCRIPTS = ['js/race3d.js', 'js/race3d/cars.js', 'js/preview/cars.js'];
const STAGE_SCRIPTS = ['assets/shop/shared.js', 'assets/shop/tunnel.js', 'js/garage-test/rooms.js', 'js/garage-test/scene.js', 'js/preview/tunnel.js'];
const loads = {};
let scene = null, racing = false;

const fetchAhead = files => files.forEach(href => document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)})));
const load = (src, inTurn) => loads[src] ||= new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), {src: fileAt(src), async: !inTurn, onload: done, onerror: () => { loads[src] = null; script.remove(); fail(new Error(`Could not load ${src}`)); }});
  document.head.append(script);
});
const say = text => { $('#said').textContent = ''; requestAnimationFrame(() => { $('#said').textContent = text; }); };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const kept = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

// A short message that fades by itself. The quickest ones (someone joined, car saved) are only read out, since you can see them happen.
function toast(text, tone = 'info', time = 4000) {
  if (time <= 2500) return say(text);
  const note = Object.assign(document.createElement('p'), {className: `toast ${tone}`, textContent: text});
  $('#toasts').replaceChildren(note);
  setTimeout(() => note.classList.add('gone'), time);
  setTimeout(() => note.remove(), time + 400);
}

// ── What you set up ──────────────────────────────────────
const BLANK_CAR = {number: '1', color: '#c91f39', stripes: true, stripeColor: '#f2f3e9', numberColor: '#f2f3e9', hoodSponsorId: ''};
const rules = {fieldSize: SERIES[0].fieldSize, difficulty: DEFAULT_DIFFICULTY, raceLength: 'standard', time: RACE_TIMES[0][0], rules: {crashes: true, damage: true}, ...kept('rules')};
const rides = kept('rides') || [{...BLANK_CAR}, {...BLANK_CAR, number: '2', color: '#2f6fc4'}];
const here = {at: 'menu', tab: 'race', note: '', result: null};
const seriesOf = set => SERIES.find(s => s.fieldSize === set.fieldSize) || SERIES[0];
const hardEnough = set => ['semipro', 'pro', 'allout'].includes(set.difficulty);

// ── Where you start ──────────────────────────────────────
// Random, where you finished last time (random on the first race), or a place you type in.
// More than one driver starting from a typed place line up behind it in order.
const START_MODES = [['random', 'Random'], ['finish', 'Finish POS'], ['pos', 'Specific']];
const startOf = set => ({mode: START_MODES.some(([id]) => id === set?.start?.mode) ? set.start.mode : 'random', pos: String(set?.start?.pos ?? '').replace(/\D/g, '').slice(0, 2)});
// How many places there are to start from: the series' field, or in a lobby the field as it will be.
const startRoom = set => here.at === 'online' && typeof partyRoom === 'function' ? partyRoom(set) : seriesOf(set).fieldSize;
const startBad = set => { const {mode, pos} = startOf(set); return mode === 'pos' && !(+pos >= 1 && +pos <= startRoom(set)); };
let startShown = false;
// What each driver wishes for, from 1, given their last finishes. Null: anywhere.
const startWishes = (set, last) => { const {mode, pos} = startOf(set); return last.map((prev, i) => mode === 'finish' ? prev || null : mode === 'pos' && +pos ? +pos + i : null); };
// Grid slots, from 0, for those wishes. Two wanting the same place get the nearest free ones.
function wishSlots(size, wishes) {
  const taken = new Set(), slots = wishes.map(() => null);
  wishes.map((wish, i) => [wish, i]).filter(([wish]) => wish).sort((a, b) => a[0] - b[0]).forEach(([wish, i]) => {
    let s = clamp(wish, 1, size) - 1;
    while (taken.has(s) && s < size - 1) s++;
    while (taken.has(s) && s > 0) s--;
    taken.add(s);
    slots[i] = s;
  });
  return slots;
}
function startPart(set) {
  const {mode, pos} = startOf(set), bad = startBad(set), shown = bad && (pos !== '' || startShown);
  return `<section class="coat line starting"><h2>Starting Position</h2>${segments('Starting position', 'startMode', START_MODES.map(([id, name]) => [id, name, id === mode]))}${mode === 'pos'
    ? `<div class="start-at"><label class="field short"><span>Position</span><input class="number" id="startAt" data-key="startAt" inputmode="numeric" maxlength="2" autocomplete="off" value="${pos}" aria-invalid="${shown}" aria-describedby="start-note"></label><p class="note" id="start-note" role="alert">${shown ? 'Invalid' : ''}</p></div>` : ''}</section>`;
}
document.addEventListener('input', e => {
  if (e.target.id !== 'startAt') return;
  const set = activeRules();
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
  set.start = {...startOf(set), pos: e.target.value};
  saveSetup();
  const shown = startBad(set) && e.target.value !== '';
  e.target.setAttribute('aria-invalid', shown);
  $('#start-note').textContent = shown ? 'Invalid' : '';
});

// Race page: which series, how hard, how long, and what contact does.
function racePage(set) {
  const on = key => hardEnough(set) && set.rules[key] !== false;
  return `<div class="paint race-page">
    <div class="cards" role="group" aria-label="Series">${SERIES.map(s => `<button type="button" class="card" data-act="series" data-value="${s.fieldSize}" data-key="series-${s.id}" aria-pressed="${s.fieldSize === set.fieldSize}"><img src="assets/preview/series-${s.id}.webp" width="720" height="450" alt=""><b>${s.name}</b><small>${s.fieldSize} cars</small></button>`).join('')}</div>
    <section class="coat line"><h2>Difficulty</h2>${segments('Difficulty', 'difficulty', DIFFICULTIES.map(d => [d.id, d.name, d.id === set.difficulty]))}</section>
    <section class="coat line"><h2>Length</h2>${segments('Race length', 'raceLength', RACE_LENGTHS.map(l => [l.id, l.label, l.id === set.raceLength]))}</section>
    <section class="coat line"><h2>Time</h2>${segments('Time of day', 'time', RACE_TIMES.map(([id, name]) => [id, name, id === raceTime(set.time)]))}</section>
    ${startPart(set)}
    ${here.at === 'online' ? `<section class="coat line"><h2>Race Experience</h2>${segments('Race Experience', 'partyExperience', [['standard', 'Standard', set.experience !== 'reactive'], ['reactive', 'Reactive', set.experience === 'reactive']])}</section><section class="coat line pairs"><h2>AI Drivers<button type="button" class="switch" role="switch" data-act="aiDrivers" data-key="ai" aria-checked="${set.ai !== false}" aria-label="AI drivers"><i></i></button></h2></section>` : ''}
    <section class="coat line pairs">${[['crashes', 'Crashes'], ['damage', 'Damage']].map(([key, name]) => `<h2>${name}<button type="button" class="switch" role="switch" data-act="rule" data-value="${key}" data-key="rule-${key}" aria-checked="${on(key)}" aria-label="${name}"${hardEnough(set) ? '' : ' disabled'}><i></i></button></h2>`).join('')}${hardEnough(set) ? '' : '<small>Semi-Pro and up</small>'}</section></div>`;
}

// Car page: the race shop's Paint Booth, for one car.
function carPage(car, set) {
  // The manufacturer is the whole car's, so it stands over both sides, Paint and Rims.
  const top = makerPart(car, seriesOf(set).id) + paintSides();
  if (paintAt === 'rims') return top + rimPage(car);
  const part = (name, body, end = '') => `<section class="coat"><h2>${name}${end}</h2>${body}</section>`;
  const level = SERIES.indexOf(seriesOf(set)), makers = SPONSOR_CATALOG.filter(c => c.tier === 'primary' && (c.series === level || c.id === car.hoodSponsorId));
  return `${top}<div class="paint"><div class="inputs"><label class="field short"><span>Number</span><input class="number" id="number" data-key="number" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(car.number)}"></label>
      ${select('sponsor', 'Sponsor', [['', 'None'], ...makers.map(c => [c.id, esc(c.name)])], car.hoodSponsorId || '')}</div>${
    part('Body', swatches('color', 'Body', car.color, PAINT_COLORS))}${
    part('Stripes', car.stripes ? swatches('stripeColor', 'Stripe', car.stripeColor, STRIPE_COLORS) : '', `<button type="button" class="switch" role="switch" aria-checked="${!!car.stripes}" aria-label="Stripes" data-act="stripes" data-key="stripes"><i></i></button>`)}${
    part('Number color', swatches('numberColor', 'Number', car.numberColor, TRIM_COLORS))}</div>`;
}
const noteLine = () => `<p class="note" role="alert">${esc(here.note)}</p>`;
// A large switch, so the race and the car are easy to find.
const tabRow = list => `<div class="switcher" role="tablist" aria-label="Setup">${list.map(([id, name, mark]) => `<button type="button" role="tab" data-act="tab" data-value="${id}" data-key="tab-${id}" aria-selected="${here.tab === id}">${icon(mark)}${name}</button>`).join('')}</div>`;

// ── The stage ────────────────────────────────────────────
// Looks for the 3D car, with its logo once the logos are here.
const lookOf = (car, set) => ({color: car.color, number: car.number, ...carAppearance(car), classId: seriesOf(set).carClass, hoodSponsorId: typeof _hoodLogoImages === 'undefined' ? null : car.hoodSponsorId || null});
const modelsOf = (set, cars) => carFiles(SERIES.indexOf(seriesOf(set)), cars.map(makerOf));
// In a Party lobby the finish of the last race is the view behind the cars.
const wallPhoto = () => here.at === 'online' && typeof lan !== 'undefined' && lan && lobby.photo?.canvas || null;
let coming = null;

function openStage(set) {
  return coming ||= (async () => {
    try {
      const files = [...modelsOf(set, []), ...CAR_SCRIPTS, ...STAGE_SCRIPTS];
      await load(THREE_URL);
      await Promise.all(files.map(src => load(src, true)));
      // The light box is painted in this font, but a slow or failed font is no reason to keep the stage away: it is
      // painted again when the font comes (below).
      await Promise.race([document.fonts.load('800 40px "Archivo Wide"').catch(() => {}), new Promise(done => setTimeout(done, 4000))]);
      const made = scene = new Tunnel($('#shop'), {onFrame: placeNames});
      scene.still = stillness.matches;
      scene.firstPhoto = wallPhoto();
      if (raceGraphicsPreset() === 'low') scene.setQuality('low');
      scene.canvas.addEventListener('webglcontextlost', () => stageLost(made), {once: true});
      await scene.open(seriesOf(set).id);
      return scene;
    } catch (error) { goFlat(error); return null; }
  })();
}

// The race needs the graphics memory, so the stage is packed away and built again after it.
function closeStage() {
  const old = scene;
  scene = coming = null;
  $('#shop').classList.remove('lit');
  try { old?.dispose(); } catch {}
}

// A computer short of graphics memory can take the 3D away. The room is built again, rather than left blank;
// only if that keeps happening do the screens go on over a picture.
function stageLost(made) {
  if (scene !== made) return;
  const now = Date.now();
  stageLost.times = (stageLost.times || []).filter(t => now - t < 120000).concat(now);
  if (stageLost.times.length > 2) return goFlat(new Error('The graphics context was lost.'));
  console.warn('The preview lost its 3D and is building it again.');
  closeStage();
  setTimeout(() => { if (!scene && !racing && !document.body.classList.contains('flat')) dressStage({instant: true}); }, 1200);
}

// No 3D on this machine: the same screens over a picture.
function goFlat(error) {
  console.warn('The preview is running without 3D.', error);
  const old = scene;
  scene = null;
  coming = Promise.resolve(null);
  document.body.classList.add('flat');
  $('#shop').classList.remove('lit');
  try { old?.dispose(); } catch {}
  drawNames();
}

// Who stands where, and where the camera goes, for the screen you are on.
const CLOSE = {eye: [-3.9, 1.25, 7.6], at: [0, .72, 2.5], fov: 34, shift: .17}, PAINT = {eye: [-4.3, 1.85, 7.5], at: [.1, .52, 2.45], fov: 34, shift: .17};
const paintView = () => paintAt === 'rims' ? RIM_TUNNEL : PAINT;
const PAIR = [[-1.85, 2.3, .14], [2.15, 1.5, -.12]], PAIR_VIEW = {eye: [-3.5, 1.75, 10.4], at: [.0, .62, 1.6], fov: 34, shift: .18};
// The career paint booth, as the race shop sees it.
const BOOTH = {eye: [-2.35, 1.42, -5.15], at: [.1, .58, -.1], fov: 41, shift: .17};
// In Split Screen the tab is the race, the results, or a player's number for that player's car in the booth.
const inBooth = () => here.at === 'split' && /^\d$/.test(here.tab);
const PLANS = {
  quick: () => ({set: rules, cars: [{id: 'p1', car: rides[0], spot: GRID[0]}], view: here.tab === 'race' ? CLOSE : paintView(), hold: here.tab === 'race' ? -1 : 0}),
  split: () => ({set: rules, cars: rides.map((car, k) => ({id: `p${k + 1}`, car, spot: PAIR[k]})), hold: -1, booth: inBooth() ? +here.tab : -1, view: PAIR_VIEW}),
};

async function dressStage({instant} = {}) {
  const planned = PLANS[here.at], token = dressStage.token = {};
  if (!planned) { $('#shop').classList.remove('lit'); $('#turner').hidden = true; return; }
  const stage = await openStage(activeRules());
  if (dressStage.token !== token || !stage) return;
  const plan = planned();
  await Promise.all(modelsOf(plan.set, plan.cars.map(c => c.car)).map(src => load(src)));
  if (plan.cars.some(c => c.car.hoodSponsorId)) loadLogos();
  if (dressStage.token !== token || scene !== stage) return;
  const fresh = !$('#shop').classList.contains('lit');
  stage.centered = narrow.matches;
  const cars = plan.cars.map(({id, car, spot, light}) => ({id, spot, light, look: lookOf(car, plan.set)}));
  stage.setBoxes(plan.boxes || cars.map(({spot, light = 'on'}) => ({spot, light})));
  stage.setSeries(seriesOf(plan.set).id, wallPhoto());
  // One car goes into the paint booth on its own. The rest wait in the tunnel for its return.
  if (plan.booth >= 0) {
    stage.park(cars, {instant: true});
    try { await load('assets/shop/paintbooth.js'); await stage.toBooth(cars[plan.booth].look, paintAt === 'rims' ? RIM_BOOTH : BOOTH); } catch (error) { console.warn(error); }
    if (dressStage.token !== token || scene !== stage) return;
    $('#shop').classList.add('lit');
    stage.hold('booth', 0);
    $('#turner').hidden = false;
    return drawNames();
  }
  if (stage.here !== stage.shop) { stage.hold(null); stage.leaveBooth(plan.view); instant = true; }
  else stage.go(plan.view, {instant: instant || fresh, time: 800});
  $('#shop').classList.add('lit');
  // Let the picture fade in first, so you see the cars arrive.
  if (fresh && !stage.still) { stage.park([]); await new Promise(done => setTimeout(done, 380)); if (dressStage.token !== token || scene !== stage) return; }
  stage.park(cars, instant && !fresh ? {instant: true} : {});
  stage.hold(...(plan.hold >= 0 ? ['car', plan.hold] : [null]));
  $('#turner').hidden = !(plan.hold >= 0);
  drawNames();
  setTimeout(() => { if (here.at !== 'menu' && !racing) fetchTrack(SERIES.indexOf(seriesOf(activeRules()))); }, 1500);
}

// Sponsor art is large, so it only comes when a car wears it.
async function loadLogos() {
  if (typeof _hoodLogoImages !== 'undefined') return;
  try {
    await loadLogoArt();
    await Promise.all([..._hoodLogoImages.values()].map(image => image.decode?.().catch(() => {})));
    if (typeof THREE !== 'undefined') for (const id of _hoodLogoImages.keys()) hoodLogoTexture(id).anisotropy = 8;
    if (!racing) dressStage();
  } catch {}
}

// ── Names over the cars ──────────────────────────────────
// One list, read in order by a screen reader, with each name standing over its car.
const NAMES = {split: () => here.tab === 'result' ? here.result.cards : here.tab === 'race' ? rides.map((car, i) => ({id: `p${i + 1}`, tone: 'asks',
  html: `<b>Player ${i + 1}</b><button type="button" class="pill calm" data-act="tab" data-value="${i}" data-key="paint-${i}">${icon('paint')}Customize Car</button>`})) : []};
function drawNames() {
  const list = $('#names'), who = NAMES[here.at]?.() || [], html = who.map(n => `<li data-id="${esc(n.id)}" class="${n.tone || ''}">${n.html}</li>`).join('');
  if (list.drawn !== html) { list.drawn = html; list.innerHTML = html; }
  list.hidden = !who.length;
  placeNames();
}
function placeNames() {
  const list = $('#names');
  if (list.hidden || !scene) return;
  // A car standing behind the panel keeps its name hidden, so the name never sits on the panel. In the Party lobby every
  // car is beside the panel, so a long name or an open card moves over to fit.
  const panel = $('#screen').getBoundingClientRect(), slim = panel.width < innerWidth * .6, beside = slim && !!$('.ticket');
  const side = slim ? panel.right + (beside ? 9 : 24) : -Infinity;
  for (const name of list.children) {
    const car = scene.cars.find(c => c.id === name.dataset.id), at = car?.rig && scene.over(car);
    const half = name.offsetWidth / 2, x = !at ? 0 : beside ? clamp(at.x, side + 1 + half, innerWidth - 10 - half) : at.x;
    name.style.transform = at ? `translate(${x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)` : '';
    name.style.visibility = at?.shown && x - half > side && (!beside || (at.x > side && at.x < innerWidth)) ? '' : 'hidden';
  }
}

// ── Turning the car you are painting ─────────────────────
let grip = null;
$('#shop').addEventListener('pointerdown', e => { if (e.button === 0 && e.isPrimary && scene?.held) grip = {id: e.pointerId, x: e.clientX}; });
addEventListener('pointermove', e => {
  if (!scene?.data || racing) return;
  if (!grip) { if (e.pointerType === 'mouse' && $('#shop').classList.contains('lit')) scene.point(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); return; }
  if (!grip.moved && Math.abs(e.clientX - grip.x) < 6) return;
  if (!grip.moved) { grip.moved = true; $('#shop').classList.add('turning'); try { $('#shop').setPointerCapture(grip.id); } catch {} }
  scene.turn((e.clientX - grip.x) * .009);
  grip.x = e.clientX;
});
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { grip = null; $('#shop').classList.remove('turning'); });
$('#turner').addEventListener('click', e => { const way = e.target.closest('[data-turn]')?.dataset.turn; if (way && scene?.held) scene.ease('turn', way === 'left' ? -.6 : .6); });
stillness.addEventListener('change', () => { if (scene) scene.still = stillness.matches; });
document.fonts?.addEventListener('loadingdone', () => { try { scene?.printName?.(); } catch {} });

// ── Racing on this device ────────────────────────────────
const tally = {races: 0, wins: [0, 0], places: [[], []], points: [0, 0], last: [null, null]};
const clearTally = () => Object.assign(tally, {races: 0, wins: [0, 0], places: [[], []], points: [0, 0], last: [null, null]});
const FIELD_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c', '#e67e22', '#c0392b', '#16a085', '#8e44ad', '#2980b9', '#27ae60'];

// The same field, strengths and names as the game's Quick Race.
function quickConfig(players) {
  const series = seriesOf(rules), used = new Set(rides.slice(0, players).map(c => carNumberKey(c.number))), names = [...AI_DRIVER_NAMES].sort(() => Math.random() - .5);
  const dress = car => ({...carAppearance(car), hoodSponsorId: car.hoodSponsorId || null}), aiEntries = [];
  if (players === 2) aiEntries.push({entrantId: 'player2', name: 'PLAYER 2', number: rides[1].number, appearance: dress(rides[1]), color: rides[1].color, power: .75, isSecondPlayer: true});
  for (let i = 0; i < series.fieldSize - players; i++) {
    const number = freeCarNumber(used);
    used.add(number);
    aiEntries.push({entrantId: `quick-${i + 1}`, name: names[i % names.length] + (i >= names.length ? ' Jr.' : ''), color: FIELD_COLORS[i % FIELD_COLORS.length], number, power: rand(.35, .80)});
  }
  const wishes = startWishes(rules, tally.last.slice(0, players)), startSlots = wishes.some(Boolean) ? wishSlots(series.fieldSize, wishes) : null;
  return {startSlots, playerAppearance: dress(rides[0]), playerColor: rides[0].color, playerNumber: rides[0].number, playerName: players === 2 ? 'PLAYER 1' : 'YOU', dualPlayer: players === 2, playerPower: .75, fieldSize: series.fieldSize,
    seriesId: series.id, difficulty: rules.difficulty, raceLength: rules.raceLength, timeOfDay: raceTime(rules.time), raceRules: {...rules.rules}, captureFinishPhoto: true, aiEntries};
}

// The cars pull away past the camera, then it goes dark.
async function pullAway() {
  racing = true;
  document.body.classList.add('racing');
  $('#names').hidden = true;
  if (scene?.cars.length && !scene.still && $('#shop').classList.contains('lit')) await Promise.race([scene.gone, new Promise(done => { scene.finish(); scene.hold(null); scene.launch(() => darken(true), done); })]);
  else await darken(true);
}

async function startRace() {
  if (racing) return;
  const players = here.at === 'split' ? 2 : 1;
  if (startBad(rules)) { here.tab = 'race'; startShown = true; drawScreen(); dressStage(); return $('#startAt')?.focus(); }
  if (players === 2 && carNumberKey(rides[0].number) === carNumberKey(rides[1].number)) { here.tab = '1'; paintAt = 'paint'; here.note = `Both cars are #${rides[0].number}.`; drawScreen(); dressStage(); return $('#number').focus(); }
  const ready = loadTrack(SERIES.indexOf(seriesOf(rules)));
  ready.catch(() => {});
  await pullAway();
  try { await ready; } catch (error) {
    console.warn(error);
    backFromTrack();
    return toast('The race could not load. Check your connection and try again.', 'error', 6000);
  }
  closeStage();
  if (players === 1) fetchWin();
  const result = await runTrack(quickConfig(players));
  if (!result) return backFromTrack();
  await quickResult(result, players);
}
// Win Test: a very short race in your Quick Race car against one driver who never gets off the brakes, then straight to
// the win scene and back to its page.
let winTime = 'midday';
async function winTest(id) {
  if (racing) return;
  const level = SERIES.findIndex(s => s.id === id), ready = loadTrack(level);
  ready.catch(() => {});
  await pullAway();
  try { await ready; } catch (error) {
    console.warn(error);
    backFromTrack();
    return toast('The race could not load. Check your connection and try again.', 'error', 6000);
  }
  fetchWin();
  const race = quickConfig(1), result = await runTrack({...race, startSlots: null, seriesId: id, timeOfDay: winTime, fieldSize: 2, aiEntries: race.aiEntries.slice(0, 1), finishDistance: 1200, braking: true, raceRules: {crashes: false, damage: false}});
  if (result?.position === 1) await winMoment(lookOf(rides[0], rules), level, result);
  backFromTrack();
}

function backFromTrack() {
  racing = false;
  document.body.classList.remove('racing');
  // A race that never started leaves the room standing with its cars driven off, so they are put back fresh.
  scene?.park([], {instant: true});
  drawScreen();
  dressStage({instant: true});
  darken(false, 500);
}

// Split Screen ends back in the tunnel: the photo and what next on the left, each player's race over their own car.
const MEDAL = ['gold', 'silver', 'bronze'];
const fact = (label, value, tone = '') => `<div class="${tone}"><dt>${label}</dt><dd>${value}</dd></div>`;
function splitResult(mine, first, photo, average) {
  const canvas = photo?.canvas || null;
  if (canvas) { canvas.className = ''; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The finish line'); }
  here.result = {
    title: `Player ${first.i + 1} ${first.position === 1 ? 'Wins' : 'Finished Ahead'}`,
    line: [seriesOf(rules).name, RACE_LENGTHS.find(l => l.id === rules.raceLength)?.label, DIFFICULTIES.find(d => d.id === rules.difficulty)?.name].filter(Boolean).map(esc).join(' &middot; '),
    photo: canvas,
    cards: mine.map(r => ({id: `p${r.i + 1}`, tone: 'card', html: `<b>Player ${r.i + 1}</b>
      <dl class="race">${fact('Finish', r.dnf ? 'Out' : place(r.position), `big ${r.dnf ? '' : MEDAL[r.position - 1] || ''}`)}${fact('Start', r.start ? place(r.start) : '&ndash;')}</dl>
      <dl class="season">${fact('Wins', tally.wins[r.i])}${fact('Average', average(r))}${fact('Points', tally.points[r.i])}</dl>`})),
  };
  here.tab = 'result';
  racing = false;
  document.body.classList.remove('racing');
  drawScreen(true);
  dressStage({instant: true});
  darken(false, 500);
  $('#screen').focus({preventScroll: true});
}

const finishRows = (list, name) => list.map(r => `<li class="${name(r).tone}"><span>${r.position}</span><b>${name(r).text}</b><span>${r.dnf ? '<em>Out</em>' : ''}</span><span>#${esc(carNumberKey(r.number))}</span></li>`).join('');

async function quickResult({order, photo, facts, time}, players) {
  const series = seriesOf(rules);
  tally.races++;
  const mine = order.filter(r => r.isPlayer).map(r => ({...r, i: r.entrantId === 'player2' ? 1 : 0, start: facts.startingPositions?.[r.entrantId]})).sort((a, b) => a.i - b.i);
  for (const r of mine) {
    tally.places[r.i].push(r.position);
    tally.last[r.i] = r.position;
    if (r.position === 1) tally.wins[r.i]++;
    tally.points[r.i] += r.dnf ? 0 : series.points[r.position - 1] || 0;
  }
  const solo = players === 1, first = mine.reduce((a, b) => a.position < b.position ? a : b), average = r => (tally.places[r.i].reduce((sum, n) => sum + n, 0) / tally.races).toFixed(1).replace('.0', '');
  if (!solo) return splitResult(mine, first, photo, average);
  if (first.position === 1) await winMoment(lookOf(rides[0], rules), SERIES.indexOf(series), {order, time});
  const name = r => r.isPlayer ? {tone: solo || r === order.find(x => x.position === first.position) ? 'me' : 'ours', text: solo ? 'You' : r.entrantId === 'player2' ? 'Player 2' : 'Player 1'} : {tone: '', text: esc(r.label)};
  const wanted = ask({kind: 'wide result quick', over: esc(series.name), title: solo ? first.position === 1 ? 'Race Winner' : `Finished ${place(first.position)}` : `Player ${first.i + 1} ${first.position === 1 ? 'Wins' : 'Finished Ahead'}`,
    body: `<div class="split"><div><figure class="photo"></figure>${solo
      ? tiles([tile('Started', mine[0].start ? place(mine[0].start) : '&ndash;'), tile('Wins', `${tally.wins[0]}<small> of ${tally.races}</small>`), tile('Average', average(mine[0]))])
      : `<table class="duel"><thead><tr><th></th><th>Finish</th><th>Start</th><th>Wins</th><th>Average</th><th>Points</th></tr></thead><tbody>${mine.map(r => `<tr><th scope="row">Player ${r.i + 1}</th><td>${place(r.position)}</td><td>${r.start ? place(r.start) : '&ndash;'}</td><td>${tally.wins[r.i]}</td><td>${average(r)}</td><td>${tally.points[r.i]}</td></tr>`).join('')}</tbody></table>`}</div>
      <ol class="finish" aria-label="Results">${finishRows(order.slice(0, 10), name)}${finishRows(mine.filter(r => r.position > 10).map(m => order.find(r => r.position === m.position)), name)}</ol></div>`,
    buttons: [['again', 'Race Again'], ['setup', 'Change Setup', true], ['menu', 'Main Menu', true]], out: 'setup'});
  if (photo?.canvas) { Object.assign(photo.canvas, {className: ''}).setAttribute('role', 'img'); photo.canvas.setAttribute('aria-label', 'The finish line'); $('#moment .photo').append(photo.canvas); } else $('#moment .photo').remove();
  // The results fade in over the dark, and the dark goes once they cover it.
  await Promise.race([wanted, settled($('#moment'))]);
  darken(false, 180);
  const answer = await wanted;
  if (answer === 'again') {
    await darken(true, 200);
    $('#moment').close();
    const next = await runTrack(quickConfig(players));
    return next ? quickResult(next, players) : backFromTrack();
  }
  racing = false;
  document.body.classList.remove('racing');
  if (answer === 'menu') location.hash = ''; else { drawScreen(); dressStage({instant: true}); }
  await leaveMoment();
}
