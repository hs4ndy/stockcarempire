// Boots the page. The screens work straight away; the 3D shop arrives behind them,
// and everything still works if it never does.
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js';
const CAR_SCRIPTS = ['assets/cars/body-finishes.js', 'assets/cars/hood-logo-meshes.js', 'assets/cars/racing-stripes.js', 'js/race3d.js', 'js/race3d/cars.js'];
const careers = [], slots = [], loads = {}, LISTS = '.rows, .scroll, .scroller, .paint';
let scene = null, racing = false, shownCash = null, cashFrame = 0;

const fetchAhead = files => files.forEach(href => document.head.append(Object.assign(document.createElement('link'), {rel: 'preload', as: 'script', href})));
const load = src => loads[src] ||= new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), {src, async: false, onload: done, onerror: () => { loads[src] = null; script.remove(); fail(new Error(`Could not load ${src}`)); }});
  document.head.append(script);
});

// ── Drawing the page ─────────────────────────────────────
function drawScreen(turn) {
  const screen = $('#screen'), held = screen.contains(document.activeElement) && document.activeElement.dataset.key;
  const scrolled = turn ? [] : [...screen.querySelectorAll(LISTS)].map(e => e.scrollTop);
  screen.innerHTML = PANELS[shop.place]();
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
  $('#turner').hidden = !(shop.place === 'garage' && shop.tab.garage === 'paint') && !(shop.place === 'trophies' && shop.tab.trophies === 'case' && trophyShelf().length);
}

// The table sits exactly on the scoreboard in the shop.
function frameBoard() {
  const style = document.body.style, board = shop.place === 'standings' && $('.board');
  if (!board) return;
  if (scene?.data && !narrow.matches) {
    const f = scene.frameOf(scene.data.anchors.board[0], shopView('standings'));
    for (const key of ['x', 'y', 'w', 'h']) style.setProperty('--board-' + key, `${Math.round(f[key])}px`);
  }
  const scroll = board.querySelector('.scroll'), rows = scroll.querySelectorAll('tbody tr').length;
  style.setProperty('--row', `${clamp(Math.floor((scroll.clientHeight - 36) / rows), 27, 36)}px`);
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
  save.classList.toggle('waiting', currentSlot === null);
  save.setAttribute('aria-label', currentSlot === null ? 'Save, not saved yet' : 'Save');
  $('#levels').innerHTML = SHOP_NAMES.map((name, i) => `<button type="button" data-level="${i}" aria-pressed="${i === shop.level}">${name[0].toUpperCase() + name.slice(1)}</button>`).join('') +
    `<button type="button" data-last${isSeasonOver() || game.season.raceIndex === game.season.calendar.length - 1 ? ' disabled' : ''}>Last Race</button>`;
  document.body.dataset.place = shop.place;
  document.title = `${PLACES[shop.place]} | Race Shop Test`;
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
// What you can take hold of and turn: the car you picked, or the trophy you picked.
function heldItem() {
  if (shop.place === 'garage' && shop.tab.garage !== 'retired' && pickedCar()) return ['car', floorCars().findIndex(f => f.pick === shop.pick.garage)];
  if (shop.place === 'trophies' && shop.tab.trophies === 'case' && trophyShelf().length) return ['cup', shop.pick.trophies % scene.data.anchors.trophies.length];
  return [null];
}

function stand(instant) {
  scene.centered = narrow.matches;
  const buying = shop.place === 'garage' && shop.tab.garage !== 'retired' && !pickedCar();
  scene.showGhost(buying ? Math.min(shop.pick.garage, bayCount() - 1) : null, carClassId());
  scene.hold(...heldItem());
  scene.go(shopView(), {instant});
}
const look = instant => { if (scene?.data && !racing) stand(instant); };

function show(place, {instant, focus} = {}) {
  if (!PLACES[place]) return;
  const changed = shop.place !== place;
  shop.place = place;
  shop.note = '';
  if (changed) {
    shop.tab.race = 'home';
    shop.find.name = '';
    // Come in on the paperwork that needs an answer.
    if (place === 'sponsors') { shop.tab.sponsors = game.sponsorship.offers.length ? 'offers' : 'partners'; readOffers(); }
  }
  drawBar();
  drawScreen(changed);
  if (changed && scene?.data) { parkCars(); if (place === 'sponsors') paintSigns(['banner']); if (place === 'trophies') loadTrophies(); shopTargets(); }
  look(instant);
  hover(null);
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
  fillShelf();
  shopTargets();
  look(true);
}

// Opening a place from the keyboard moves on to its screen; the mouse stays where it is.
$('#places').addEventListener('click', e => {
  const link = e.target.closest('a');
  if (e.detail || !link) return;
  e.preventDefault();
  visit(link.hash.slice(1));
});

addEventListener('hashchange', () => {
  const place = location.hash.slice(1);
  if (!PLACES[place]) return;
  show(place, {focus: visit.focus});
  visit.focus = false;
});

// ── Doing things ─────────────────────────────────────────
async function act(name, value) {
  shop.note = '';
  const did = await ACTIONS[name](value) || '', jump = did.match(/^go (\w+)/);
  if (did === 'nothing') return;
  if (jump) return visit(jump[1]);
  const said = did.match(/said (\w+)/);
  if (said) say(said[1]);
  drawBar();
  drawScreen();
  if (did === 'focus') $('#screen .acts .pill')?.focus({preventScroll: true});
  if (!scene?.data) return;
  if (/cars|paint/.test(did)) parkCars();
  if (/paint/.test(did)) paintSigns();
  else if (/signs/.test(did)) paintSigns(['banner']);
  if (/shelf/.test(did)) { fillShelf(); scene.showCup(shop.pick.trophies % scene.data.anchors.trophies.length); }
  paintSigns(['screen']);
  shopTargets();
  if (/view|cars/.test(did)) look();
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
  if (field.id === 'car-name') { renameCar(pickedCar().id, field.value); drawScreen(); if (scene?.data) shopTargets(); }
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
  if (racing) { if (!['Tab', 'Shift'].includes(e.key) && !$('#moment').open) { e.preventDefault(); scene?.stop('launch', true); } return; }
  if (document.querySelector('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); shop.note = ''; return openSaves(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = e.target.matches('input, select');
  if (!typing && /^[1-7]$/.test(e.key)) visit(Object.keys(PLACES)[e.key - 1]);
  if (e.key === 'Escape') { if (typing) e.target.blur(); else visit('race'); }
});

// ── Pointing at the shop ─────────────────────────────────
let pointed = null, grip = null;
function hover(target) {
  if (pointed === target && !target) return;
  pointed = target;
  const tag = $('#tag');
  $('#shop').classList.toggle('pointing', !!target);
  tag.classList.toggle('on', !!target);
  scene?.data && scene.focusOn(target);
  if (!target) return;
  const mid = target.min.map((v, i) => (v + target.max[i]) / 2), at = scene.project([mid[0], target.max[1], mid[2]]);
  tag.textContent = target.name;
  tag.style.transform = `translate(${Math.round(clamp(at.x - tag.offsetWidth / 2, 12, innerWidth - tag.offsetWidth - 12))}px, ${Math.round(clamp(at.y - 44, 96, innerHeight - 60))}px)`;
}

addEventListener('pointermove', e => {
  if (!scene?.data || racing) return;
  if (grip) {
    if (!grip.moved && Math.abs(e.clientX - grip.from) < 6) return;
    if (!grip.moved) {
      grip.moved = true;
      hover(null);
      $('#shop').classList.add('turning');
      try { $('#shop').setPointerCapture(grip.id); } catch {}
    }
    scene.turn((e.clientX - grip.x) * .009);
    grip.x = e.clientX;
    return;
  }
  if (e.pointerType !== 'mouse') return;
  scene.point(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  const target = e.target.closest?.('#shop') && !scene.motions.has('camera') ? scene.hit(e.clientX, e.clientY) : null;
  if (target?.id !== pointed?.id) hover(target);
});

// Drag to turn what you picked, and the wheel to move closer.
$('#shop').addEventListener('pointerdown', e => {
  if (e.button === 0 && e.isPrimary && scene?.held) grip = {id: e.pointerId, from: e.clientX, x: e.clientX, moved: false};
});
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => {
  if (!grip) return;
  $('#shop').classList.remove('turning');
  // The click that ends a drag comes next, so this is cleared just after it.
  if (grip.moved) setTimeout(() => { grip = null; }); else grip = null;
});
$('#shop').addEventListener('wheel', e => {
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

$('#shop').addEventListener('click', e => {
  if (!scene?.data || grip?.moved) return;
  if (racing) return scene.stop('launch', true);
  if (scene.motions.has('camera')) scene.stop('camera', true);
  scene.paint();
  const target = scene.hit(e.clientX, e.clientY);
  if (!target) return;
  if (target.place === 'race' && shop.place === 'race') return isSeasonOver() ? offSeason() : shop.tab.race === 'home' ? act('weekend') : game.cars.length ? goRacing(false) : act('newCar');
  if (target.pick !== undefined) {
    if (target.place === 'garage' && (shop.place !== 'garage' || shop.tab.garage === 'retired')) shop.tab.garage = 'cars';
    if (target.place === 'trophies') shop.tab.trophies = 'case';
    if (target.place === 'sponsors') shop.tab.sponsors = game.sponsorship.offers.some(o => o.id === target.pick) ? 'offers' : 'partners';
    if (target.place === shop.place) return act({garage: 'bay', sponsors: 'deal', trophies: 'trophy'}[target.place], target.pick);
    shop.pick[target.place] = target.pick;
  }
  visit(target.place);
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
function takeCareer(level, career, {dark, place} = {}) {
  const token = takeCareer.token = {}, query = new URLSearchParams(location.search);
  game = careers[level] = career;
  shop.level = level;
  shop.pick = freshPicks();
  shop.note = '';
  shop.tab.race = 'home';
  if (place) shop.place = place;
  shownCash = null;
  query.set('shop', SHOP_NAMES[level]);
  history.replaceState(null, '', `?${query}#${shop.place}`);
  scrollTo({top: 0});
  hover(null);
  drawBar();
  drawScreen(true);
  return scene ? openLevel(token, dark) : Promise.resolve();
}

// A fresh sample in the smallest shop.
function startOver(place = 'race') {
  currentSlot = null;
  if ($('#box').open) $('#box').close();
  return takeCareer(0, startSample(0), {place});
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
  const ready = takeCareer(level, careers[level] || startSample(level), {dark: up, place: up ? 'race' : shop.place});
  if (!up) return ready;
  await ask({title: `Welcome to the ${SERIES[level].name}`, body: newShop(level), buttons: [['open', 'Open the Shop']], out: 'open'});
  await ready;
  lightShop();
  await leaveMoment();
}

// Swap the room, then dress it: cars, signs, trophies.
async function openLevel(token, dark) {
  const name = SHOP_NAMES[shop.level];
  $('#shop').classList.remove('lit');
  try {
    await Promise.all([load(shop.level ? 'assets/cars/stock-car-model.js' : 'assets/cars/legacy-stock-car-model.js'), load(`assets/shop/${name}.js`)]);
    if (takeCareer.token !== token) return;
    await scene.load(name);
    if (takeCareer.token !== token) return;
    paintSigns();
    parkCars();
    fillShelf();
    shopTargets();
    if (dark) scene.darken(); else scene.setLights(99, 1);
    stand(true);
    frameBoard();
    $('#shop').classList.add('lit');
    if (shop.place === 'trophies') loadTrophies();
  } catch (error) { goFlat(error); }
}

// No 3D on this machine: the same screens on a plain background.
function goFlat(error) {
  console.warn('Race shop is running without 3D.', error);
  try { scene?.dispose(); } catch {}
  scene = null;
  hover(null);
  document.body.classList.add('flat');
  $('#shop').replaceChildren();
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
  try { await load('assets/trophies/trophy-models.js'); fillShelf(); } catch {}
}

// Sponsor art is large, so it arrives once the shop is up.
async function loadLogos() {
  try {
    await load('assets/sponsors/hood-logos.js');
    if (!scene?.data) return;
    await load('js/hood-logos.js');
    await Promise.all([..._hoodLogoImages.values()].map(image => image.decode?.().catch(() => {})));
    // The hood is seen from a low angle here, which smears a logo without this.
    for (const id of _hoodLogoImages.keys()) hoodLogoTexture(id).anisotropy = 8;
    parkCars();
    paintSigns(['banner']);
  } catch {}
}

async function openShop() {
  const token = takeCareer.token;
  try {
    // Nothing else runs without the 3D library, so the rest downloads beside it but waits.
    const rest = [shop.level ? 'assets/cars/stock-car-model.js' : 'assets/cars/legacy-stock-car-model.js', ...CAR_SCRIPTS, 'assets/shop/shared.js', `assets/shop/${SHOP_NAMES[shop.level]}.js`, 'js/garage-test/scene.js'];
    fetchAhead(rest);
    await load(THREE_URL);
    await Promise.all(rest.map(load));
    await Promise.all(['800 40px "Archivo Wide"', '600 20px Barlow', '700 20px Barlow'].map(f => document.fonts.load(f)));
    scene = new ShopScene($('#shop'));
    scene.still = stillness.matches || !shop.glide;
    if (raceGraphicsPreset() === 'low') scene.setQuality('low');
    scene.canvas.addEventListener('webglcontextlost', () => goFlat(new Error('The graphics context was lost.')), {once: true});
    await openLevel(takeCareer.token || token, false);
  } catch (error) { goFlat(error); }
  (window.requestIdleCallback || setTimeout)(loadLogos);
}

let resized = 0;
addEventListener('resize', () => { cancelAnimationFrame(resized); resized = requestAnimationFrame(() => { if (scene) scene.centered = narrow.matches; frameBoard(); }); });
stillness.addEventListener('change', () => { if (scene) scene.still = stillness.matches || !shop.glide; });

const asked = SHOP_NAMES.indexOf(new URLSearchParams(location.search).get('shop'));
shop.level = Math.max(0, asked);
game = careers[shop.level] = startSample(shop.level);
shop.place = '';
show(PLACES[location.hash.slice(1)] ? location.hash.slice(1) : 'race');
openShop();
