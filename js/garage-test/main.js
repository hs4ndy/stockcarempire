// Boots the page. The screens work straight away; the 3D shop arrives behind them,
// and everything still works if it never does.
const PLACES = {race: 'Race', garage: 'Garage', team: 'Team', office: 'Office', sponsors: 'Sponsors', standings: 'Standings', trophies: 'Trophies'};
const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r134/three.min.js';
const CAR_SCRIPTS = ['assets/cars/body-finishes.js', 'assets/cars/hood-logo-meshes.js', 'assets/cars/racing-stripes.js', 'js/race3d.js', 'js/race3d/cars.js'];
const $ = selector => document.querySelector(selector);
const stillness = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 900px)');
const careers = [], loads = {};
let scene = null, racing = false, shownCash = null, cashFrame = 0;

const fetchAhead = files => files.forEach(href => document.head.append(Object.assign(document.createElement('link'), {rel: 'preload', as: 'script', href})));
const load = src => loads[src] ||= new Promise((done, fail) => {
  const script = Object.assign(document.createElement('script'), {src, async: false, onload: done, onerror: () => fail(new Error(`Could not load ${src}`))});
  document.head.append(script);
});

// ── Drawing the page ─────────────────────────────────────
function drawScreen(turn) {
  const screen = $('#screen'), held = screen.contains(document.activeElement) && document.activeElement.dataset.key;
  const scrolled = turn ? [] : [...screen.querySelectorAll('.rows, .scroll, .paint')].map(e => e.scrollTop);
  screen.innerHTML = PANELS[shop.place]();
  screen.classList.remove('turn');
  if (turn) { void screen.offsetWidth; screen.classList.add('turn'); }
  if (held) {
    const same = screen.querySelector(`[data-key="${CSS.escape(held)}"]`);
    (same && !same.disabled ? same : screen).focus({preventScroll: true});
  }
  frameBoard();
  screen.querySelectorAll('.rows, .scroll, .paint').forEach((e, i) => { if (scrolled[i]) e.scrollTop = scrolled[i]; });
  const picked = turn ? screen.querySelector('tr.me, .rows [aria-pressed="true"]') : null, list = picked?.closest('.scroll, .rows');
  if (list) list.scrollTop = picked.offsetTop - list.offsetTop - list.clientHeight / 2 + picked.offsetHeight / 2;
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
  style.setProperty('--row', `${clamp(Math.floor((scroll.clientHeight - 36) / rows), 25, 36)}px`);
}

function drawBar() {
  const car = playerCar(), root = document.documentElement.style;
  $('#plate').textContent = car.number;
  $('#team-name').textContent = game.teamName;
  root.setProperty('--team', car.color);
  root.setProperty('--team-ink', inkOn(car.color));
  $('#places').innerHTML ||= Object.entries(PLACES).map(([id, name]) => `<a href="#${id}">${name}</a>`).join('');
  for (const link of $('#places').children) {
    if (link.hash === '#' + shop.place) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  $('#places [aria-current]')?.scrollIntoView({block: 'nearest', inline: 'center'});
  $('#levels').innerHTML = SHOP_NAMES.map((name, i) => `<button type="button" data-level="${i}" aria-pressed="${i === shop.level}">${name[0].toUpperCase() + name.slice(1)}</button>`).join('');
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
function look(instant) {
  if (!scene?.data || racing) return;
  scene.centered = narrow.matches;
  const empty = shop.place === 'garage' && !game.cars[shop.pick.garage];
  scene.showGhost(empty ? shop.pick.garage : null, SERIES[game.currentSeries].carClass);
  scene.go(shopView(), {instant});
}

function show(place, {instant, focus} = {}) {
  if (!PLACES[place]) return;
  const changed = shop.place !== place;
  shop.place = place;
  shop.note = '';
  // Come in on the paperwork that needs an answer.
  if (changed && place === 'sponsors') shop.tab.sponsors = game.sponsorship.offers.length ? 'offers' : 'partners';
  drawBar();
  drawScreen(changed);
  if (changed && scene?.data) { if (place === 'sponsors') paintSigns(['banner']); if (place === 'trophies') loadTrophies(); shopTargets(); }
  look(instant);
  hover(null);
  if (focus) $('#screen').focus({preventScroll: true});
  if (changed && narrow.matches) scrollTo({top: 0});
}

function visit(place) {
  if (location.hash === '#' + place) show(place, {focus: true});
  else { visit.focus = true; location.hash = place; }
}

// Opening a place from the keyboard moves on to its screen; the mouse stays where it is.
$('#places').addEventListener('click', e => {
  if (e.detail || !e.target.hash) return;
  e.preventDefault();
  visit(e.target.hash.slice(1));
});

addEventListener('hashchange', () => {
  const place = location.hash.slice(1);
  if (!PLACES[place]) return;
  show(place, {focus: visit.focus});
  visit.focus = false;
});

// ── Doing things ─────────────────────────────────────────
function act(name, value) {
  if (name === 'race') return goRacing();
  shop.note = '';
  const did = ACTIONS[name](value) || '', jump = did.match(/^go (\w+)/);
  if (jump) return visit(jump[1]);
  const said = did.match(/said (\w+)/);
  if (said) say(said[1]);
  if (/cars|paint/.test(did)) parkCars();
  if (/paint/.test(did)) paintSigns();
  drawBar();
  drawScreen();
  if (/signs/.test(did) || (name === 'deal' && shop.tab.sponsors === 'offers')) paintSigns(['banner', 'plate', 'print']);
  if (name === 'trophy') { fillShelf(); scene?.showCup(shop.pick.trophies % scene.data.anchors.trophies.length); }
  if (scene?.data) { paintSigns(['screen']); shopTargets(); }
  if (/view|cars/.test(did)) look();
}

$('#screen').addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (button) act(button.dataset.act, button.dataset.value);
});

// Car number: checked as you type, painted on the car as soon as it is valid.
$('#screen').addEventListener('input', e => {
  if (e.target.id !== 'number') return;
  const field = e.target, value = field.value.replace(/\D/g, '');
  if (field.value !== value) field.value = value;
  const done = value ? setCarNumber(pickedCar().id, value) : {ok: false, msg: ''};
  field.setAttribute('aria-invalid', String(!done.ok));
  $('#screen .note').textContent = done.ok ? '' : done.msg;
  if (done.ok) { parkCars(); paintSigns(['print']); drawBar(); }
});

// Left and right move between tabs, the way tab lists work everywhere else.
$('#screen').addEventListener('keydown', e => {
  const tab = e.target.closest('[role="tab"]');
  if (!tab || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const next = e.key === 'ArrowRight' ? tab.nextElementSibling : tab.previousElementSibling;
  if (!next) return;
  next.focus();
  act('tab', next.dataset.value);
});

addEventListener('keydown', e => {
  if (racing) { if (!['Tab', 'Shift'].includes(e.key) && !$('#moment').open) { e.preventDefault(); scene.stop('launch', true); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const typing = e.target.matches('input');
  if (!typing && /^[1-7]$/.test(e.key)) visit(Object.keys(PLACES)[e.key - 1]);
  if (e.key === 'Escape') { if (typing) e.target.blur(); else visit('race'); }
});

// ── Pointing at the shop ─────────────────────────────────
let pointed = null;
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
  tag.style.transform = `translate(${Math.round(clamp(at.x - tag.offsetWidth / 2, 12, innerWidth - tag.offsetWidth - 12))}px, ${Math.round(clamp(at.y - 44, 84, innerHeight - 60))}px)`;
}

addEventListener('pointermove', e => {
  if (!scene?.data || racing || e.pointerType !== 'mouse') return;
  scene.point(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  const target = e.target.closest?.('#shop') && !scene.motions.has('camera') ? scene.hit(e.clientX, e.clientY) : null;
  if (target?.id !== pointed?.id) hover(target);
});

$('#shop').addEventListener('click', e => {
  if (!scene?.data) return;
  if (racing) return scene.stop('launch', true);
  if (scene.motions.has('camera')) scene.stop('camera', true);
  scene.paint();
  const target = scene.hit(e.clientX, e.clientY);
  if (!target) return;
  if (target.place === 'race' && shop.place === 'race') return goRacing();
  if (target.pick !== undefined) {
    if (target.place === 'garage') shop.tab.garage = shop.place === 'garage' ? shop.tab.garage : 'cars';
    if (target.place === 'team') shop.tab.team = 'crew';
    if (target.place === 'trophies') shop.tab.trophies = 'case';
    if (target.place === 'sponsors') shop.tab.sponsors = game.sponsorship.offers.some(o => o.id === target.pick) ? 'offers' : 'partners';
    if (target.place === shop.place) return act({garage: 'bay', team: 'crew', sponsors: 'deal', trophies: 'trophy'}[target.place], target.pick);
    shop.pick[target.place] = target.pick;
  }
  visit(target.place);
});

// ── Full-screen moments and boxes ────────────────────────
function moment({title, text = '', prize = '', button, then}) {
  const box = $('#moment');
  box.className = 'moment';
  box.innerHTML = `${headline(title).replace('<h1', '<h1 id="moment-title"')}${text ? `<p>${text}</p>` : ''}${prize ? `<div class="prize">${prize}</div>` : ''}<button type="button" class="pill">${button}</button>`;
  const leave = () => {
    box.classList.add('leave');
    then?.();
    // The button that opened this is gone or covered by now, so focus goes to the main action.
    setTimeout(() => { box.close(); ($('#screen .go') || $('#screen')).focus({preventScroll: true}); }, stillness.matches ? 0 : 480);
  };
  box.querySelector('.pill').addEventListener('click', leave, {once: true});
  box.oncancel = e => { e.preventDefault(); if (!box.classList.contains('leave')) leave(); };
  box.showModal();
}

function goRacing() {
  if (racing) return;
  racing = true;
  hover(null);
  const end = () => moment({title: currentRace().trackName, text: 'The race would start here.', button: 'Back to Shop', then: () => {
    racing = false;
    document.body.classList.remove('racing');
    if (scene?.data) { scene.afterLaunch(); look(true); }
  }});
  if (!scene?.data || scene.still) return end();
  document.body.classList.add('racing');
  scene.stop('camera', true);
  scene.launch(end);
}

const choice = (name, key, options) => `<div class="choice"><span id="set-${key}">${name}</span><div class="segments" role="group" aria-labelledby="set-${key}">${options.map(([value, label, on]) =>
  `<button type="button" data-set="${key}" data-value="${value}" aria-pressed="${on}">${label}</button>`).join('')}</div></div>`;

function openBox(html) {
  const box = $('#box');
  box.innerHTML = html + '<button type="button" class="pill calm" data-shut>Close</button>';
  if (!box.open) box.showModal();
}

function openSettings() {
  openBox(`<h2 id="box-title">Settings</h2>${choice('Camera', 'glide', [['1', 'Glide', shop.glide], ['', 'Cut', !shop.glide]])}${
    choice('Graphics', 'quality', [['high', 'High', scene?.quality !== 'low'], ['low', 'Low', scene?.quality === 'low']])}`);
}

$('#box').addEventListener('click', e => {
  const set = e.target.closest('[data-set]');
  if (e.target === e.currentTarget || e.target.closest('[data-shut]')) return $('#box').close();
  if (!set) return;
  if (set.dataset.set === 'glide') { shop.glide = !!set.dataset.value; if (scene) scene.still = !shop.glide; }
  if (set.dataset.set === 'quality' && scene) { scene.auto = false; scene.setQuality(set.dataset.value); }
  openSettings();
  $(`#box [data-set="${set.dataset.set}"][data-value="${set.dataset.value}"]`).focus();
});

$('.corner').addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (button?.dataset.act === 'settings') openSettings();
  if (button?.dataset.act === 'save') openBox('<h2 id="box-title">Save</h2><p>This is a test career, so it is not saved.</p>');
});

// ── The shop that grows ──────────────────────────────────
// The front of the new shop, with the doors you gained in team color.
function shopFront(level) {
  const doors = SHOP_BAYS[level], had = SHOP_BAYS[level - 1], gap = 12, wide = 396 / doors - gap, color = playerCar().color;
  const bays = Array.from({length: doors}, (_, i) => {
    const x = 18 + i * (wide + gap), fresh = i >= had;
    return `<g stroke="none"><rect x="${x}" y="70" width="${wide}" height="82" rx="3" fill="${fresh ? color : '#c9cdd0'}"/>${[1, 2, 3, 4].map(k => `<rect x="${x}" y="${70 + k * 16.4 - .75}" width="${wide}" height="1.5" fill="#16191c" opacity=".55"/>`).join('')}</g>`;
  }).join('');
  return `<svg viewBox="0 0 420 160" role="img" aria-label="${doors} bay shop"><path d="M4 152V24h412v128z" fill="#2c3135" stroke="none"/><path d="M0 152h420" stroke="#60676e" stroke-width="2"/>
    <text x="210" y="55" text-anchor="middle" fill="#f5f5f2" stroke="none" style="font:800 22px ${WIDE.replace(/"/g, "'")}">${esc(game.teamName.toUpperCase())}</text>${bays}</svg>`;
}

const BAY_WORDS = ['Two', 'Three', 'Four'];

async function setLevel(level, {reveal} = {}) {
  const from = shop.level, token = setLevel.token = {};
  shop.level = level;
  game = careers[level] ||= startSample(level);
  Object.assign(shop.pick, {garage: 0, tier: 1, team: 'player', sponsors: null, trophies: 0, hire: null});
  shop.note = '';
  shownCash = null;
  scrollTo({top: 0});
  const query = new URLSearchParams(location.search);
  query.set('shop', SHOP_NAMES[level]);
  history.replaceState(null, '', `?${query}${location.hash}`);
  hover(null);
  const ready = reveal && scene ? openLevel(token, true) : null;
  if (reveal) {
    shop.place = 'race';
    history.replaceState(null, '', `?${query}#race`);
    moment({title: `${SERIES[level - 1].name} Champion`, prize: `${shopFront(level)}<p>${BAY_WORDS[level]}-bay race shop</p>`, button: 'Open the Shop', then: async () => {
      await ready;
      if (scene?.data && setLevel.token === token && !scene.still) scene.lightUp(); else if (scene?.data) scene.setLights(99, 1), scene.draw();
    }});
  }
  drawBar();
  drawScreen(true);
  if (!reveal && scene) await openLevel(token, false);
}

// Swap the room, then dress it: cars, signs, trophies.
async function openLevel(token, dark) {
  const name = SHOP_NAMES[shop.level];
  $('#shop').classList.remove('lit');
  try {
    await Promise.all([load(shop.level ? 'assets/cars/stock-car-model.js' : 'assets/cars/legacy-stock-car-model.js'), load(`assets/shop/${name}.js`)]);
    if (setLevel.token !== token) return;
    await scene.load(name);
    if (setLevel.token !== token) return;
    paintSigns();
    parkCars();
    fillShelf();
    shopTargets();
    if (dark) scene.darken();
    look(true);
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

$('#levels').addEventListener('click', e => {
  const button = e.target.closest('[data-level]');
  if (!button || +button.dataset.level === shop.level) return;
  const level = +button.dataset.level;
  setLevel(level, {reveal: level > shop.level}).then(() => { if (!$('#moment').open) $('#levels [aria-pressed="true"]')?.focus({preventScroll: true}); });
});

async function loadTrophies() {
  if (typeof SC_TROPHY_MODELS !== 'undefined') return;
  try { await load('assets/trophies/trophy-models.js'); fillShelf(); } catch {}
}

// Sponsor art is large, so it arrives once the shop is up.
async function loadLogos() {
  try {
    await load('assets/sponsors/hood-logos.js');
    await load('js/hood-logos.js');
    await Promise.all([..._hoodLogoImages.values()].map(image => image.decode?.().catch(() => {})));
    if (!scene?.data) return;
    // The hood is seen from a low angle here, which smears a logo without this.
    for (const id of _hoodLogoImages.keys()) hoodLogoTexture(id).anisotropy = 8;
    parkCars();
    paintSigns(['banner']);
  } catch {}
}

async function openShop() {
  const token = setLevel.token;
  try {
    // Nothing else runs without the 3D library, so the rest downloads beside it but waits.
    const rest = [shop.level ? 'assets/cars/stock-car-model.js' : 'assets/cars/legacy-stock-car-model.js', ...CAR_SCRIPTS, 'assets/shop/shared.js', `assets/shop/${SHOP_NAMES[shop.level]}.js`, 'js/garage-test/scene.js'];
    fetchAhead(rest);
    await load(THREE_URL);
    await Promise.all(rest.map(load));
    await Promise.all(['800 40px "Archivo Wide"', '600 20px Barlow', '700 20px Barlow'].map(f => document.fonts.load(f)));
    scene = new ShopScene($('#shop'));
  } catch (error) { return goFlat(error); }
  scene.still = stillness.matches || !shop.glide;
  scene.canvas.addEventListener('webglcontextlost', () => goFlat(new Error('The graphics context was lost.')), {once: true});
  await openLevel(setLevel.token || token, false);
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
