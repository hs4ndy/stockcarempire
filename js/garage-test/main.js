// Boots the page. The screens work straight away; the 3D shop arrives behind them,
// and everything still works if it never does.
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js';
const careers = [], slots = [], loads = {}, LISTS = '.rows, .scroll, .scroller, .people, .paint, .tiers';
const inPreview = new URLSearchParams(location.search).has('preview');
// The Version 1.0 Preview shows its own cars. On its own, this page keeps the game's.
const CAR_SCRIPTS = inPreview ? ['js/race3d.js', 'js/race3d/cars.js', 'js/preview/cars.js'] :
  ['assets/cars/body-finishes.js', 'assets/cars/hood-logo-meshes.js', 'assets/cars/racing-stripes.js', 'js/race3d.js', 'js/race3d/cars.js'];
const carModels = (level, maker = game?.maker) => inPreview ? carFiles(level, [maker]) : [level ? 'assets/cars/stock-car-model.js' : 'assets/cars/legacy-stock-car-model.js'];
let scene = null, racing = false, shownCash = null, cashFrame = 0;

const fetchAhead = files => files.forEach(href => document.head.append(Object.assign(document.createElement('link'), {rel: 'preload', as: 'script', href: fileAt(href)})));
// Files arrive in any order, so a room never waits behind a bigger file. inTurn is for scripts that build on each other.
const load = (src, inTurn) => loads[src] ||= new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), {src: fileAt(src), async: !inTurn, onload: () => { loads[src].done = true; done(); }, onerror: () => { loads[src] = null; script.remove(); fail(new Error(`Could not load ${src}`)); }});
  document.head.append(script);
});
// A file that never answers counts as one that failed, so nothing waits on it for good.
const within = (work, time) => Promise.race([work, new Promise((_, fail) => setTimeout(() => fail(new Error('This took too long to load.')), time))]);
// Lets the page answer a click and draw itself between two heavy steps.
const breathe = () => new Promise(done => setTimeout(done));

// ── Drawing the page ─────────────────────────────────────
function drawScreen(turn) {
  closePicker();
  const screen = $('#screen'), held = screen.contains(document.activeElement) && document.activeElement.dataset.key;
  const scrolled = turn ? [] : [...screen.querySelectorAll(LISTS)].map(e => e.scrollTop);
  screen.innerHTML = PANELS[shop.place]();
  document.body.classList.toggle('tv', onTV());
  screen.classList.remove('turn');
  if (turn) { void screen.offsetWidth; screen.classList.add('turn'); }
  if (held) {
    const same = screen.querySelector(`[data-key="${CSS.escape(held)}"]`);
    (same && !same.disabled ? same : screen).focus({preventScroll: true});
  }
  frameBoard();
  screen.querySelectorAll(LISTS).forEach((e, i) => { if (scrolled[i]) e.scrollTop = scrolled[i]; });
  const picked = turn ? screen.querySelector('tr.me, .rows [aria-pressed="true"]') : null, list = picked?.closest('.scroll, .rows');
  if (list) list.scrollTop = picked.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2 + picked.offsetHeight / 2;
  drawDock();
}

// Turning what you are looking at, changing floor, and the test control for trophy counts.
function drawDock() {
  const solo = roomOf() === 'showroom', inRoom = shop.place === 'trophies' && shop.tab.trophies === 'case' && !solo, floors = trophyFloors();
  document.body.dataset.view = roomOf();
  showTag(null);
  $('#turner').hidden = !inBooth() && !solo;
  $('#floors').hidden = !inRoom || floors < 2;
  $('#floors output').textContent = `Floor ${shop.floor + 1} of ${floors}`;
  $('#floors [data-floor="-1"]').disabled = shop.floor === 0;
  $('#floors [data-floor="1"]').disabled = shop.floor >= floors - 1;
  $('#stock').hidden = !inRoom;
  for (const button of $('#stock').querySelectorAll('button')) button.setAttribute('aria-pressed', button.dataset.stock === shop.stock);
}

// Without the TV, the table's rows share the height of the page.
function frameBoard() {
  const scroll = $('.board .scroll');
  if (scroll) document.body.style.setProperty('--row', `${clamp(Math.floor((scroll.clientHeight - 36) / scroll.querySelectorAll('tbody tr').length), 27, 36)}px`);
}

// The name of the trophy under the pointer.
function showTag(at, text) {
  const tag = $('#tag');
  tag.hidden = !at;
  if (!at) return;
  tag.innerHTML = text;
  tag.style.transform = `translate(${clamp(at.x, 90, innerWidth - 90)}px, ${at.y - 12}px) translate(-50%, -100%)`;
}

function drawBar() {
  const root = document.documentElement.style, nav = $('#places'), color = teamColor(), unread = sponsorUnread(), save = $('.corner [data-act="save"]');
  root.setProperty('--team', color);
  root.setProperty('--team-ink', inkOn(color));
  nav.innerHTML ||= Object.entries(PLACES).map(([id, name]) => `<a href="#${id}">${name}<span class="count" hidden></span></a>`).join('');
  for (const link of nav.children) {
    if (link.hash === '#' + shop.place) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  const badge = nav.querySelector('[href="#sponsors"] .count');
  badge.hidden = !unread;
  badge.textContent = unread;
  nav.querySelector('[aria-current]')?.scrollIntoView({block: 'nearest', inline: 'center'});
  const unsaved = currentSlot === null || shop.unsaved;
  save.classList.toggle('waiting', unsaved);
  save.setAttribute('aria-label', unsaved ? 'Save, not saved yet' : 'Save');
  $('#levels').innerHTML = SHOP_NAMES.map((name, i) => `<button type="button" data-level="${i}" aria-pressed="${i === shop.level}">${name[0].toUpperCase() + name.slice(1)}</button>`).join('') +
    `<button type="button" data-last${isSeasonOver() || game.season.raceIndex === game.season.calendar.length - 1 ? ' disabled' : ''}>Last Race</button>`;
  document.body.dataset.place = shop.place;
  document.body.dataset.view = roomOf();
  document.title = `${PLACES[shop.place]} | ${inPreview ? PREVIEW_NAME : 'Race Shop Test'}`;
  drawCash();
}

function drawCash() {
  const out = $('#cash'), from = shownCash, to = game.money, box = out.parentElement;
  cancelAnimationFrame(cashFrame);
  shownCash = to;
  box.classList.remove('up', 'down');
  if (from === null || from === to || stillness.matches) { out.textContent = fmt$(to); return; }
  const start = performance.now();
  box.classList.add(to > from ? 'up' : 'down');
  const step = now => {
    const t = clamp((now - start) / 520, 0, 1), k = 1 - (1 - t) ** 3;
    out.textContent = fmt$(Math.round(from + (to - from) * k));
    if (t < 1) cashFrame = requestAnimationFrame(step); else setTimeout(() => box.classList.remove('up', 'down'), 500);
  };
  step(start);
}

const say = text => { $('#said').textContent = ''; requestAnimationFrame(() => { $('#said').textContent = text; }); };

// ── Moving around ────────────────────────────────────────
// What you can take hold of and turn: the car in the paint booth, or the trophy in its own room.
const heldItem = () => oldCar() ? ['guest', 0] : inBooth() ? ['car', shop.pick.garage] : roomOf() === 'showroom' ? ['show', scene.rooms.trophyroom.picked] : [null];

// Stands the camera where the screen wants it, fetching the room first if this is the first visit.
async function stand(instant) {
  const room = roomOf(), token = stand.token = {}, old = oldCar(), body = old ? carModels(oldCarLevel(old), old.maker || game.maker) : [];
  if (room === 'showroom' && !scene.rooms.trophyroom?.keys.length) { shop.solo = false; drawScreen(); return stand(instant); }
  if (room === 'showroom') scene.showTrophy(scene.rooms.trophyroom.picked);
  const here = () => scene.rooms[room] && body.every(src => loads[src]?.done);
  if (!here()) {
    // The old view goes dark while the room is on its way, and a lost connection gets more tries.
    $('#shop').classList.add('waiting');
    for (let tries = 0; !here(); tries++) {
      try { await Promise.all(body.map(src => load(src))); if (!scene?.rooms[room]) { await load(`assets/shop/${room}.js`); await scene?.annex(room); } } catch (error) {
        if (tries === 4) { if (stand.token === token) $('#shop').classList.remove('waiting'); console.warn('That room could not load.', error); return; }
        await new Promise(done => setTimeout(done, 700 * (tries + 1)));
      }
      if (stand.token !== token || !scene?.data) return;
    }
  }
  $('#shop').classList.remove('waiting');
  scene.centered = narrow.matches;
  if (room === 'trophyroom') fillRoom();
  // Picking another car while in the paint booth swaps the car on the stand.
  const showing = old ? 'guest' : room === 'paintbooth' ? shop.pick.garage : null, swap = room === 'paintbooth' && scene.here === scene.rooms.paintbooth && scene.onShow !== showing;
  scene.onShow = showing;
  if (old) scene.showGuest(oldCarLook(old));
  if (swap) scene.dress();
  const buying = shop.place === 'garage' && shop.tab.garage === 'buy';
  scene.showGhost(buying ? Math.min(game.cars.length, bayCount() - 1) : null, carClassId());
  scene.travel(room, shopView(), {instant});
  scene.hold(...heldItem());
}
const look = instant => { if (scene?.data && !racing) stand(instant); };

// Every place opens on its first page. keep is the one a button asked for by name.
function freshPlaces(keep) {
  for (const id of Object.keys(shop.tab)) if (id !== keep) shop.tab[id] = FIRST_TABS[id];
  shop.pick = {...freshPicks(), garage: keep ? shop.pick.garage : 0};
  Object.assign(shop, {find: {name: '', sort: 'skill', role: 'all'}, cups: {kind: 'all', series: 'all'}, floor: 0, solo: false, top: null});
}

function show(place, {instant, focus, again} = {}) {
  if (!Object.hasOwn(PLACES, place)) return;
  const changed = shop.place !== place || again;
  shop.place = place;
  shop.note = '';
  if (changed) {
    Object.assign(tvNames, {over: null, focus: null});
    freshPlaces(show.keep && place);
    show.keep = false;
    if (place === 'sponsors') readOffers();
  }
  drawBar();
  drawScreen(changed);
  if (changed && place === 'trophies' && scene?.data) loadTrophies();
  if (changed && place === 'standings') paintSigns(['board']);
  look(instant);
  if (focus) $('#screen').focus({preventScroll: true});
  if (changed && narrow.matches) scrollTo({top: 0});
}

function visit(place) {
  if (location.hash === '#' + place) show(place, {focus: true});
  else { visit.focus = true; location.hash = place; }
}

// Everything at once, for when a race or a season has changed the whole career.
function redrawAll() {
  drawBar();
  drawScreen(true);
  if (!scene?.data) return;
  parkCars();
  paintSigns();
  look(true);
}

// Opening a place from the keyboard moves on to its screen; the mouse stays where it is.
$('#places').addEventListener('click', e => {
  const link = e.target.closest('a');
  if (!link) return;
  // The place you are already in goes back to its first page.
  if (link.hash === '#' + shop.place) { e.preventDefault(); return show(shop.place, {again: true, focus: !e.detail}); }
  if (e.detail) return;
  e.preventDefault();
  visit(link.hash.slice(1));
});

addEventListener('hashchange', () => {
  const place = location.hash.slice(1);
  if (!Object.hasOwn(PLACES, place)) return;
  show(place, {focus: visit.focus});
  visit.focus = false;
});

// ── Doing things ─────────────────────────────────────────
async function act(name, value) {
  shop.note = '';
  const did = await ACTIONS[name](value) || '', jump = did.match(/^go (\w+)/);
  if (did === 'nothing') return;
  if (jump && jump[1] !== shop.place) { show.keep = true; return visit(jump[1]); }
  const said = did.match(/said (\w+)/);
  if (said) say(said[1]);
  drawBar();
  drawScreen(/turn|^go/.test(did));
  if (/focus/.test(did)) $('#screen .acts .pill')?.focus({preventScroll: true});
  if (!scene?.data) return;
  if (/cars|paint/.test(did)) parkCars();
  if (/paint/.test(did)) paintSigns();
  else if (/signs/.test(did)) paintSigns(['banner']);
  paintSigns(shop.place === 'standings' ? ['screen', 'board'] : ['screen']);
  if (/view|^go/.test(did)) look();
  if (/cup/.test(did)) scene.showCup();
}

$('#screen').addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (button) act(button.dataset.act, button.dataset.value);
});

// Names, numbers and colors show on the car as you change them.
$('#screen').addEventListener('input', e => {
  const field = e.target;
  if (field.id === 'number') {
    const value = field.value.replace(/\D/g, '');
    if (field.value !== value) field.value = value;
    const done = value ? setCarNumber(pickedCar().id, value) : {ok: false, msg: ''};
    field.setAttribute('aria-invalid', String(!done.ok));
    $('#screen .note').textContent = done.ok ? '' : done.msg;
    if (done.ok) { parkCars(); drawBar(); }
  }
  if (field.id === 'find-name') {
    shop.find.name = field.value;
    const wanted = field.value.trim().toLowerCase();
    for (const item of document.querySelectorAll('#screen [data-name]')) item.hidden = !item.dataset.name.includes(wanted);
  }
  if (field.dataset.mix) {
    ACTIONS[field.dataset.mix](field.value);
    cancelAnimationFrame(field.frame);
    field.frame = requestAnimationFrame(() => { parkCars(); drawBar(); });
  }
});

$('#screen').addEventListener('change', e => {
  const field = e.target;
  if (PICKS[field.id]) PICKS[field.id](field.value);
  if (field.dataset.mix) { drawScreen(); paintSigns(); }
  if (field.id === 'car-name') { renameCar(pickedCar().id, field.value); drawScreen(); }
});

// Left and right move between tabs, the way tab lists work everywhere else.
$('#screen').addEventListener('keydown', e => {
  const tab = e.target.closest('[role="tab"]');
  if (e.key === 'Enter' && e.target.matches('#car-name, #number')) return e.target.blur();
  if (!tab || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const next = e.key === 'ArrowRight' ? tab.nextElementSibling : tab.previousElementSibling;
  if (!next) return;
  next.focus();
  act('tab', next.dataset.value);
});

addEventListener('keydown', e => {
  // Keys still held from the race as it ends (steering, braking) never skip the drive home; any other fresh press does.
  // While the race itself or a show on a stage is on screen its keys are its own, so Enter can press its Next.
  if (racing && (window._r3d || $('.reveal'))) return;
  if (racing) { if (!e.repeat && !['Tab', 'Shift', 'a', 'd', 's', 'w', 'c', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key.length === 1 ? e.key.toLowerCase() : e.key) && !$('#moment').open) { e.preventDefault(); scene?.stop('launch', true); } return; }
  if (document.querySelector('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); shop.note = ''; return openSaves(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = e.target.matches('input, select');
  if (!typing && /^[1-7]$/.test(e.key)) visit(Object.keys(PLACES)[e.key - 1]);
  const rows = {ArrowUp: -1, ArrowDown: 1, PageUp: 2 - TV_ROWS, PageDown: TV_ROWS - 2, Home: -999, End: 999}[e.key];
  if (rows && onTV()) { e.preventDefault(); return moveBoard(rows); }
  if (e.key === 'Escape') { if (typing) e.target.blur(); else if (shop.place === 'garage' && shop.tab.garage !== 'cars') act('backToCars'); else if (shop.solo) act('unsolo'); else if (shop.place === 'trophies' && shop.pick.trophy) act('trophy', shop.pick.trophy); else visit('dashboard'); }
});

// ── The TV ───────────────────────────────────────────────
function moveBoard(by) {
  if (!scrollBoard(by)) return;
  paintSigns(['board']);
  // The names moved, so the pointer may be on a different one now.
  if (pointer) overName(pointer);
}

// The driver whose name is under the pointer, read from where it lands on the TV.
let pointer = null;
const nameUnder = e => {
  if (!onTV() || e.target !== scene.canvas) return null;
  const box = $('#shop').getBoundingClientRect();
  return nameAt(scene.signAt(scene.data.anchors.board[0], e.clientX - box.left, e.clientY - box.top));
};
function lightName(how, id) {
  if (tvNames[how] === id) return;
  tvNames[how] = id;
  if (onTV()) paintSigns(['board']);
}
function overName(e) {
  pointer = e;
  const id = e && nameUnder(e);
  lightName('over', id);
  if (onTV()) scene.canvas.style.cursor = id ? 'pointer' : '';
}
document.documentElement.addEventListener('pointerleave', () => overName(null));

// Tabbing through the names lights each one on the TV, and Enter opens it.
$('#screen').addEventListener('focusin', e => {
  const button = e.target.closest('[data-act="driver"]');
  if (!button || !onTV() || !button.matches(':focus-visible')) return;
  showRow(button.dataset.value);
  tvNames.focus = button.dataset.value;
  paintSigns(['board']);
});
$('#screen').addEventListener('focusout', () => lightName('focus', null));

// ── Turning what you picked ──────────────────────────────
let grip = null, press = null, dragged = false;
addEventListener('pointermove', e => {
  if (!scene?.data || racing) return;
  if (!grip) {
    if (e.pointerType !== 'mouse') return;
    scene.point(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    overCup(e);
    return overName(e);
  }
  if (grip.board) {
    const rows = Math.trunc((grip.y - e.clientY) / grip.tall);
    if (rows) { overName(null); grip.y -= rows * grip.tall; moveBoard(rows); }
    return;
  }
  if (!grip.moved && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) < 6) return;
  if (!grip.moved) {
    grip.moved = true;
    $('#shop').classList.add('turning');
    try { $('#shop').setPointerCapture(grip.id); } catch {}
  }
  scene.turn((e.clientX - grip.x) * .009, (e.clientY - grip.y) * .006);
  Object.assign(grip, {x: e.clientX, y: e.clientY});
});

// Only the trophies, and the drivers' names on the TV, can be pointed at and picked. Nothing else in the 3D rooms can.
const cupUnder = e => {
  if (!scene?.data || shop.place !== 'trophies' || shop.tab.trophies !== 'case' || shop.solo || e.target !== scene.canvas) return -1;
  const box = $('#shop').getBoundingClientRect();
  return scene.cupAt(e.clientX - box.left, e.clientY - box.top, shop.floor);
};
function overCup(e) {
  const i = cupUnder(e), at = scene.lightCup(i), t = at && trophyOrder()[i];
  scene.canvas.style.cursor = at ? 'pointer' : '';
  showTag(at, t && `<b>${esc(trophyName(t))}</b>${t.race ? `Race ${t.race}, Year ${t.year}` : `Year ${t.year}`}`);
}

// Drag to turn what you picked, and the wheel to move closer.
$('#shop').addEventListener('pointerdown', e => {
  if (e.button !== 0 || !e.isPrimary || !scene?.data) return;
  dragged = false;
  press = e;
  if (scene.held) grip = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false};
  else if (onTV()) grip = {board: true, y: e.clientY, tall: scene.frameOf(scene.data.anchors.board[0], shopView()).h / (TV_ROWS + 4)};
});
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, e => {
  // A drag across the shelves is not a click on the trophy where it ends.
  dragged = !!press && Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > 6;
  grip = press = null;
  $('#shop').classList.remove('turning');
});
let rolled = 0;
$('#shop').addEventListener('wheel', e => {
  if (onTV() && !e.ctrlKey) {
    e.preventDefault();
    rolled += e.deltaMode ? e.deltaY * 34 : e.deltaY;
    const rows = Math.trunc(rolled / 34);
    rolled -= rows * 34;
    if (rows) moveBoard(rows);
    return;
  }
  if (!scene?.held || narrow.matches || e.ctrlKey) return;
  e.preventDefault();
  scene.zoom(-Math.sign(e.deltaY) * Math.min(.06, Math.abs(e.deltaY) * .0006));
}, {passive: false});

$('#turner').addEventListener('click', e => {
  const way = e.target.closest('[data-turn]')?.dataset.turn;
  if (!way || !scene?.held) return;
  if (way === 'reset') scene.rest();
  else if (way === 'in' || way === 'out') scene.ease('zoom', way === 'in' ? .15 : -.15);
  else scene.ease('turn', way === 'left' ? -.6 : .6);
});

// A click anywhere skips the drive out of the shop.
$('#shop').addEventListener('click', async e => {
  if (racing) return scene?.stop('launch', true);
  const name = dragged ? null : nameUnder(e);
  if (name) return openDriver(name);
  const i = dragged ? -1 : cupUnder(e);
  if (i < 0) return;
  const {id} = trophyOrder()[i];
  if (id === shop.pick.trophy) return act('solo');
  if (!shownTrophies().some(t => t.id === id)) shop.cups = {kind: 'all', series: 'all'};
  await act('trophy', id);
  $('#screen .rows [aria-pressed="true"]')?.scrollIntoView({block: 'nearest'});
});

$('#floors').addEventListener('click', e => {
  const button = e.target.closest('[data-floor]');
  if (button && !button.disabled) act('floor', shop.floor + +button.dataset.floor);
});

// Test control: how many trophies stand in the trophy room.
$('#stock').addEventListener('click', e => {
  const button = e.target.closest('[data-stock]');
  if (button) act('stock', button.dataset.stock);
});

// ── The shop that grows ──────────────────────────────────
// The front of the new shop, with the doors you gained in team color.
function newShop(level) {
  const doors = SHOP_BAYS[level], had = SHOP_BAYS[level - 1], gap = 12, wide = 396 / doors - gap, color = teamColor();
  const bays = Array.from({length: doors}, (_, i) => {
    const x = 18 + i * (wide + gap), fresh = i >= had;
    return `<g stroke="none"><rect x="${x}" y="70" width="${wide}" height="82" rx="3" fill="${fresh ? color : '#c9cdd0'}"/>${[1, 2, 3, 4].map(k => `<rect x="${x}" y="${70 + k * 16.4 - .75}" width="${wide}" height="1.5" fill="#16191c" opacity=".55"/>`).join('')}</g>`;
  }).join('');
  return `<div class="prize"><svg viewBox="0 0 420 160" role="img" aria-label="${doors} bay shop"><path d="M4 152V24h412v128z" fill="#2c3135" stroke="none"/><path d="M0 152h420" stroke="#60676e" stroke-width="2"/>
    <text x="210" y="55" text-anchor="middle" fill="#f5f5f2" stroke="none" style="font:800 22px ${WIDE.replace(/"/g, "'")}">${esc(game.teamName.toUpperCase())}</text>${bays}</svg><p>${['Two', 'Three', 'Four'][level]}-bay race shop</p></div>`;
}

// Moves a career into the shop for its series. Resolves once the 3D room is ready.
function takeCareer(level, career, {dark, place, tab} = {}) {
  const token = takeCareer.token = {}, query = new URLSearchParams(location.search);
  game = careers[level] = career;
  shop.level = level;
  // A smaller series has fewer bays, so drivers of cars that no longer fit need another seat.
  for (const hire of game.hiredDrivers) if (game.cars.some(c => c.id === hire.carId && stored(c))) hire.carId = null;
  freshPlaces();
  shop.note = '';
  if (place) shop.place = place;
  if (tab) shop.tab[place] = tab;
  shownCash = null;
  query.set('shop', SHOP_NAMES[level]);
  history.replaceState(null, '', `?${query}#${shop.place}`);
  scrollTo({top: 0});
  drawBar();
  drawScreen(true);
  return scene ? openLevel(token, dark) : Promise.resolve();
}

// A fresh sample in the smallest shop.
function startOver(place = 'dashboard', tab) {
  currentSlot = null;
  if ($('#box').open) $('#box').close();
  return takeCareer(0, startSample(0), {place, tab});
}

function lightShop() {
  if (!scene?.data) return;
  if (scene.still) { scene.setLights(99, 1); scene.draw(); } else scene.lightUp();
}

// Test control: jump between the three sample careers, with the real reveal on the way up.
async function setLevel(level) {
  const up = level > shop.level;
  slots[shop.level] = currentSlot;
  currentSlot = careers[level] ? slots[level] ?? null : null;
  const ready = takeCareer(level, careers[level] || startSample(level), {dark: up, place: up ? 'dashboard' : shop.place});
  if (!up) return ready;
  await ask({title: `Welcome to the ${SERIES[level].name}`, body: newShop(level), buttons: [['open', 'Open the Shop']], out: 'open'});
  await ready;
  lightShop();
  await leaveMoment();
}

// Swap the room, then dress it: cars, signs, trophies.
async function openLevel(token, dark) {
  const name = SHOP_NAMES[shop.level], stage = scene, over = () => takeCareer.token !== token || scene !== stage;
  $('#shop').classList.remove('lit');
  try {
    await Promise.all([...carModels(shop.level).map(src => load(src)), load(`assets/shop/${name}.js`)]);
    if (over()) return;
    await stage.load(name);
    for (const step of [() => window.onShopLoaded?.(stage, name), paintSigns, parkCars]) {
      await breathe();
      if (over()) return;
      step();
    }
    await breathe();
    if (over()) return;
    if (dark) stage.darken(); else stage.setLights(99, 1);
    if (document.body.classList.contains('flat')) { document.body.classList.remove('flat'); drawScreen(); }
    if (shop.place === 'standings') { drawScreen(); paintSigns(['board']); }
    await stand(true);
    if (over()) return;
    // The first pictures can take a while to get ready, so they are drawn before the shop comes up.
    await stage.painted();
    if (over()) return;
    $('#shop').classList.add('lit');
    window.onShopLit?.(stage);
    if (shop.place === 'trophies') loadTrophies();
  } catch (error) { if (!over()) goFlat(error); }
}

// Without 3D: the same screens on a plain background. It may only have been missing for a moment (the graphics chip
// starting again, a file that did not arrive), so the shop is tried again a few times, a little later each time.
const FLAT_TRIES = [3, 6, 12, 30, 60];
function goFlat(error) {
  console.warn('Race shop is running without 3D.', error);
  const old = scene;
  scene = null;
  try { old?.dispose(); } catch {}
  document.body.classList.add('flat');
  $('#shop').classList.remove('lit');
  $('#shop').replaceChildren();
  shop.solo = false;
  if (shop.place) drawScreen();
  goFlat.tries = goFlat.tries || 0;
  if (goFlat.tries < FLAT_TRIES.length) bringShop(FLAT_TRIES[goFlat.tries++] * 1000);
}

$('#levels').addEventListener('click', async e => {
  const button = e.target.closest('button');
  if (!button || button.disabled || racing) return;
  if ('last' in button.dataset) { button.disabled = true; return toLastRace(); }
  if (+button.dataset.level === shop.level) return;
  const keyboard = !e.detail;
  await setLevel(+button.dataset.level);
  if (keyboard) $('#levels [aria-pressed="true"]').focus({preventScroll: true});
});

async function loadTrophies() {
  if (typeof SC_TROPHY_MODELS !== 'undefined') return;
  try { await load('assets/preview/trophies.js'); fillRoom(); } catch {}
}

// Sponsor art is large, so it arrives once the shop is up.
async function loadLogos() {
  try {
    await load(typeof HOOD_LOGOS === 'string' ? HOOD_LOGOS : 'assets/preview/race/hood-logos.js');
    if (!scene?.data) return;
    await load('js/hood-logos.js');
    await Promise.all([..._hoodLogoImages.values()].map(image => image.decode?.().catch(() => {})));
    // The hood is seen from a low angle here, which smears a logo without this.
    for (const id of _hoodLogoImages.keys()) hoodLogoTexture(id).anisotropy = 8;
    parkCars();
    if (oldCar()) look();
    paintSigns(['banner']);
  } catch {}
}

// A computer short of graphics memory, or one waking up, can take the 3D away. The shop is built again, rather than left
// blank, whatever is on top of it at the time. If it keeps happening the shop comes back in its lighter picture, and
// only after that does it go on without 3D for a while.
function shopLost(made) {
  if (scene !== made) return;
  const now = Date.now();
  shopLost.times = (shopLost.times || []).filter(t => now - t < 120000).concat(now);
  if (shopLost.times.length > 3) return goFlat(new Error('The graphics context was lost.'));
  console.warn('The race shop lost its 3D and is building it again.');
  scene = null;
  try { made.dispose(); } catch {}
  $('#shop').classList.remove('lit');
  $('#shop').replaceChildren();
  bringShop(1200);
}
// Opens the shop again in a moment, unless it is away for a race or has come back on its own by then.
function bringShop(wait) {
  clearTimeout(bringShop.timer);
  bringShop.timer = setTimeout(() => { if (!scene && !shopAway && !asleep) openShop(); }, wait);
}

// The shop is packed away while a race needs the graphics memory. openShop builds it again.
let shopAway = false;
function packShop() {
  const old = scene;
  shopAway = true;
  clearTimeout(bringShop.timer);
  openShop.run = null;
  scene = null;
  $('#shop').classList.remove('lit');
  try { old?.dispose(); } catch {}
}

// The browser can still be clearing up the last 3D view when the shop asks for its own, so it asks more than once.
async function makeStage(over) {
  for (let tries = 0; ; tries++) {
    try {
      const stage = new ShopScene($('#shop'));
      if (!stage.renderer.getContext().isContextLost()) return stage;
      stage.dispose();
      throw new Error('The graphics context was lost.');
    } catch (error) {
      $('#shop').replaceChildren();
      if (tries === 3) throw error;
      await new Promise(done => setTimeout(done, 400 * (tries + 1)));
      if (over()) return null;
    }
  }
}

async function openShop() {
  const run = openShop.run = {}, over = () => openShop.run !== run;
  shopAway = false;
  try {
    // Nothing else runs without the 3D library, so the rest downloads beside it but waits.
    const rest = [...carModels(shop.level), ...CAR_SCRIPTS, 'assets/shop/shared.js', `assets/shop/${SHOP_NAMES[shop.level]}.js`, 'js/garage-test/rooms.js', 'js/garage-test/scene.js'];
    fetchAhead(rest.filter(src => !loads[src]));
    await within(load(THREE_URL).then(() => Promise.all(rest.map(src => load(src, true)))), 60000);
    // The signs are painted in these, but a late font is no reason to keep the shop dark.
    await within(Promise.all(['800 40px "Archivo Wide"', '600 20px Barlow', '700 20px Barlow'].map(f => document.fonts.load(f))), 4000).catch(() => {});
    if (over()) return;
    const made = await makeStage(over);
    if (over()) { made?.dispose(); return; }
    try { scene?.dispose(); } catch {}
    scene = made;
    made.still = stillness.matches;
    if (raceGraphicsPreset() === 'low' || (shopLost.times || []).length > 1) made.setQuality('low');
    made.canvas.addEventListener('webglcontextlost', () => shopLost(made), {once: true});
    await openLevel(takeCareer.token, false);
    if (scene === made) goFlat.tries = 0;
  } catch (error) { if (!over()) goFlat(error); }
  // The other rooms come first, so they are there before you click.
  (window.requestIdleCallback || setTimeout)(async () => {
    const rooms = ['trophyroom', 'paintbooth'].map(room => `assets/shop/${room}.js`);
    // A slow computer only downloads them, and opens one when you go there.
    if (scene && raceGraphicsPreset() === 'low') for (const href of rooms) { if (!loads[href]) document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)})); }
    else if (scene) await Promise.allSettled(rooms.map(src => load(src)));
    loadLogos();
  });
}

let resized = 0;
addEventListener('resize', () => { cancelAnimationFrame(resized); resized = requestAnimationFrame(() => { if (scene) scene.centered = narrow.matches; if (shop.place !== 'standings') return; drawScreen(); paintSigns(['board']); }); });
stillness.addEventListener('change', () => { if (scene) scene.still = stillness.matches; });

function enterShop(level, career) {
  shop.level = level;
  game = careers[level] = career;
  shop.place = '';
  show(Object.hasOwn(PLACES, location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard');
  window.pageOpened?.();
  return openShop();
}

// A page the browser keeps behind another one gives its 3D memory back, and builds the shop again if you return.
let asleep = false;
addEventListener('pagehide', () => {
  if (!scene || racing) return;
  asleep = true;
  packShop();
});
addEventListener('pageshow', e => { if (e.persisted && asleep) { asleep = false; openShop(); } });
// Coming back to the page (a lid opened, another app closed), and now and then while it is open: a shop that should be
// there and is not, or whose 3D went without a word, is built again.
function checkShop() {
  if (document.hidden || shopAway || asleep || !shop.place) return;
  if (scene?.renderer?.getContext().isContextLost()) shopLost(scene);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  checkShop();
  if (!scene && document.body.classList.contains('flat') && !shopAway) { goFlat.tries = 0; bringShop(500); }
});
setInterval(checkShop, 3000);

// The Version 1.0 Preview opens the career you picked there. On its own, this page opens a sample.
const asked = Math.max(0, SHOP_NAMES.indexOf(new URLSearchParams(location.search).get('shop')));
if (inPreview) Promise.all(['js/preview/rims.js', 'js/preview/makers.js', 'js/preview/race.js', 'js/preview/playoffs.js', 'js/preview/career.js'].map(src => load(src, true))).catch(() => window.pageFailed());
else enterShop(asked, startSample(asked));
