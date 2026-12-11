// The main menu, the screens behind it, and moving between them.
const MODES = {career: 'Career', quick: 'Quick Race', split: 'Split Screen', online: 'Multiplayer'};
const ONLINE_SCRIPTS = ['js/race3d.js', 'js/dialogs.js', 'js/vendor/trystero.js', 'js/net/transport.js', 'js/net/lan-link.js', 'js/lan.js', 'js/preview/lobby.js'];
const career = {tab: 'new', team: '', driver: '', car: '', difficulty: DEFAULT_DIFFICULTY};
let aimed = kept('mode') in MODES ? kept('mode') : 'career';

const backHome = (text = 'Main Menu') => `<a class="back" href="#" data-key="back">${icon('back')}${text}</a>`;
const bigButton = (act, text, {calm, off, pressed} = {}) => `<button type="button" class="pill go ${calm ? 'calm' : ''}" data-act="${act}" data-key="${act}"${off ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${text}</button>`;

// ── Screens ──────────────────────────────────────────────
// Each gives the panel on the left, and the button that starts things at the bottom right.
const SCREENS = {
  menu: () => ({panel: `<h1 class="logo"><span>Stock Car</span> Empire</h1>
    <nav class="modes" aria-label="Main menu"><i class="plate" aria-hidden="true"></i>${Object.entries(MODES).map(([id, name]) => `<a href="#${id}" data-mode="${id}" data-key="mode-${id}" class="${id === aimed ? 'on' : ''}">${name}</a>`).join('')}</nav>
    <div class="ends"><button type="button" data-act="changes" data-key="changes">Changelog</button><button type="button" data-act="about" data-key="about">About</button><span>Version 1.0 Preview</span></div>`}),

  quick: () => ({panel: `${backHome()}${pageTitle('Quick Race')}${tabRow([['race', 'Race'], ['0', 'Car']])}${here.tab === 'race' ? racePage(rules) : carPage(rides[0], rules)}${noteLine()}`, start: bigButton('startRace', 'Start Race')}),

  split: () => ({panel: `${backHome()}${pageTitle('Split Screen')}${tabRow([['race', 'Race'], ['0', 'Player 1'], ['1', 'Player 2']])}${here.tab === 'race' ? racePage(rules) : carPage(rides[+here.tab], rules)}${noteLine()}`, start: bigButton('startRace', 'Start Race')}),

  career() {
    const saves = getSaveMeta().map((m, i) => m && {...m, i}).filter(Boolean).sort((a, b) => b.savedAt - a.savedAt);
    if (!saves.length && career.tab === 'load') career.tab = 'new';
    const pages = {
      load: () => `<ul class="rows" aria-label="Careers">${saves.map(m => row({act: 'openCareer', value: m.i, name: esc(m.teamName), small: `${esc(m.series)}, Year ${m.year}`, end: plural(m.wins, 'win')})).join('')}</ul>`,
      new: () => `<form class="founding" id="founding" autocomplete="off">${[['team', 'Team name', 40], ['driver', 'Driver name', 30], ['car', 'First car&rsquo;s name', 30]].map(([id, name, max]) => `<label class="field"><span>${name}</span><input id="${id}" data-key="${id}" data-career="${id}" type="text" maxlength="${max}" value="${esc(career[id])}"></label>`).join('')}
        <div class="field"><span>Difficulty</span>${segments('Difficulty', 'careerDifficulty', DIFFICULTIES.filter(d => d.id !== 'allout').map(d => [d.id, d.name, d.id === career.difficulty]))}</div>${noteLine()}<button type="submit" class="pill go" data-key="found">Start Career</button></form>`,
      sample: () => `<div class="paint"><div class="cards">${SERIES.map((s, i) => `<button type="button" class="card" data-act="sample" data-value="${SHOP_NAMES[i]}" data-key="sample-${i}"><img src="assets/preview/series-${s.id}.webp" width="720" height="450" alt=""><b>${s.name}</b><small>Year ${SHOP_SAMPLES[i].year}</small></button>`).join('')}</div></div>`,
    };
    return {panel: `${backHome()}${pageTitle('Career')}<div class="tabs" role="tablist" aria-label="Career">${[saves.length && ['load', 'Continue'], ['new', 'New Career'], ['sample', 'Sample Careers']].filter(Boolean).map(([id, name]) => `<button type="button" role="tab" data-act="careerTab" data-value="${id}" data-key="career-${id}" aria-selected="${career.tab === id}">${name}</button>`).join('')}</div>${pages[career.tab]()}`};
  },

  // Multiplayer draws itself once its files are here.
  online: () => ({panel: `${backHome()}${pageTitle('Multiplayer')}`}),
};

function drawScreen(turn) {
  closePicker();
  const screen = $('#screen'), start = $('#start'), held = document.activeElement?.closest('#screen, #start') && document.activeElement.dataset.key, was = screen.querySelector('.paint')?.scrollTop;
  const {panel, start: button = '', room} = SCREENS[here.at]();
  screen.innerHTML = panel;
  if (start.drawn !== button) { start.drawn = button; start.innerHTML = button; }
  start.hidden = !button;
  Object.assign(document.body.dataset, {at: room || here.at});
  document.title = here.at === 'menu' ? 'Version 1.0 Preview | Stock Car Empire' : `${MODES[here.at]} | Version 1.0 Preview`;
  screen.classList.remove('turn');
  if (turn) { void screen.offsetWidth; screen.classList.add('turn'); }
  else if (was) { const list = screen.querySelector('.paint'); if (list) list.scrollTop = was; }
  if (held) (document.querySelector(`#screen [data-key="${CSS.escape(held)}"]:not(:disabled), #start [data-key="${CSS.escape(held)}"]:not(:disabled)`) || screen).focus({preventScroll: true});
  if (here.at === 'menu') movePlate(true);
  drawNames();
}

// ── The main menu ────────────────────────────────────────
// Each way to play has its own picture, which fades in as you point at it.
function showBack(mode) {
  const box = $('#backs');
  let picture = box.querySelector(`[data-back="${mode}"]`);
  if (!picture) {
    picture = Object.assign(new Image(), {src: `assets/preview/menu-${mode}.webp`, alt: ''});
    picture.dataset.back = mode;
    box.append(picture);
  }
  (picture.decode?.() || Promise.resolve()).catch(() => {}).then(() => {
    if (showBack.now !== mode) return;
    for (const other of box.children) other.classList.toggle('on', other === picture);
  });
  showBack.now = mode;
}

function movePlate(now) {
  const link = $(`.modes [data-mode="${aimed}"]`), plate = $('.plate');
  if (!link) return;
  plate.classList.toggle('now', !!now);
  Object.assign(plate.style, {width: `${link.offsetWidth}px`, height: `${link.offsetHeight}px`, transform: `translate(${link.offsetLeft}px, ${link.offsetTop}px)`});
  for (const other of link.parentElement.querySelectorAll('a')) other.classList.toggle('on', other === link);
}

function aimMode(mode) {
  if (mode === aimed) return;
  aimed = mode;
  movePlate();
  showBack(mode);
}
$('#screen').addEventListener('pointerover', e => { const link = e.pointerType === 'mouse' && e.target.closest('[data-mode]'); if (link) aimMode(link.dataset.mode); });
$('#screen').addEventListener('focusin', e => { const link = e.target.closest('[data-mode]'); if (link) aimMode(link.dataset.mode); });

// ── Moving around ────────────────────────────────────────
async function goTo(at, {first} = {}) {
  if (!(at in SCREENS)) at = 'menu';
  if (here.at === at && !first) return;
  Object.assign(here, {at, tab: 'race', note: ''});
  clearTally();
  if (at !== 'menu') { aimed = at; keep('mode', at); document.body.classList.remove('opening'); }
  if (at === 'career') { career.tab = localStorage.getItem('careerTab') || (getSaveMeta().some(Boolean) ? 'load' : 'new'); localStorage.removeItem('careerTab'); }
  showBack(aimed);
  drawScreen(true);
  if (!first) (at === 'menu' ? $(`.modes [data-mode="${aimed}"]`) : $('#screen')).focus({preventScroll: true});
  scrollTo({top: 0});
  if (at === 'online') await openOnline();
  if (here.at === at) dressStage();
}

async function openOnline() {
  try { await Promise.all(ONLINE_SCRIPTS.map(src => load(src, true))); if (here.at === 'online') drawScreen(); }
  catch (error) { console.warn(error); here.note = ''; toast('Multiplayer could not load. Check your connection and try again.', 'error', 6000); }
}

addEventListener('hashchange', () => {
  const at = location.hash.slice(1) || 'menu';
  if (at === here.at) return;
  // The Back button leaves a race or a lobby the same way its own button would.
  if (typeof lan !== 'undefined' && lan) { history.replaceState(null, '', '#online'); if (!onTrack) lanLeaveLobby(); return; }
  if (racing) { if (onTrack) document.querySelector('#r3d-quit')?.click(); history.replaceState(null, '', `#${here.at}`); return; }
  if ($('#box').open) $('#box').close();
  goTo(at);
});

// ── Doing things ─────────────────────────────────────────
// What is being set up on this screen: your own race, or the lobby's.
const activeRules = () => here.at === 'online' ? lobbyDraft() : rules;
const activeCar = () => here.at === 'online' ? lobbyCar() : rides[+here.tab] || null;
const saveSetup = () => { if (here.at === 'online') return; keep('rules', rules); keep('rides', rides); };
const changeCar = (key, value) => { const car = activeCar(); car[key] = value; saveSetup(); };

const DO = {
  tab(value) { here.tab = value; here.note = ''; drawScreen(true); dressStage(); },
  series(value) { activeRules().fieldSize = +value; saveSetup(); drawScreen(); dressStage(); },
  difficulty(value) { activeRules().difficulty = value; saveSetup(); drawScreen(); },
  raceLength(value) { activeRules().raceLength = value; saveSetup(); drawScreen(); },
  rule(key) { const set = activeRules(); set.rules = {...set.rules, [key]: set.rules[key] === false}; saveSetup(); drawScreen(); },
  color(value) { changeCar('color', value); drawScreen(); dressStage(); },
  stripeColor(value) { changeCar('stripeColor', value); drawScreen(); dressStage(); },
  numberColor(value) { changeCar('numberColor', value); drawScreen(); dressStage(); },
  stripes() { changeCar('stripes', !activeCar().stripes); drawScreen(); dressStage(); },
  startRace() { startRace(); },

  careerTab(value) { career.tab = value; here.note = ''; drawScreen(true); },
  careerDifficulty(value) { career.difficulty = value; drawScreen(); },
  openCareer(value) { openCareer(`slot=${value}`); },
  sample(value) { openCareer(`sample=${value}`); },

  options() { openOptions(); },
  changes() { openReading('Changelog', 'changes'); },
  about() { openReading('About', 'about'); },
};

document.addEventListener('click', e => {
  const button = e.target.closest('#screen [data-act], #start [data-act], .corner [data-act]');
  if (button && !button.disabled && !racing) DO[button.dataset.act](button.dataset.value);
});

// Numbers and colors show on the car as you change them.
$('#screen').addEventListener('input', e => {
  const field = e.target;
  if (field.dataset.career) { career[field.dataset.career] = field.value; $('#screen .note').textContent = here.note = ''; return; }
  if (field.id === 'number') {
    const digits = field.value.replace(/\D/g, ''), number = normalizeCarNumber(digits);
    if (field.value !== digits) field.value = digits;
    field.setAttribute('aria-invalid', String(!number));
    $('#screen .note').textContent = here.note = number || !digits ? '' : CAR_NUMBER_RULE;
    if (number) { changeCar('number', number); dressStage(); }
  }
  if (field.dataset.mix) { changeCar(field.dataset.mix, field.value); cancelAnimationFrame(field.frame); field.frame = requestAnimationFrame(() => dressStage()); }
});
$('#screen').addEventListener('change', e => {
  const field = e.target;
  if (field.id === 'sponsor') { changeCar('hoodSponsorId', field.value); loadLogos(); dressStage(); }
  if (field.id === 'number') drawScreen();
  if (field.dataset.mix) drawScreen();
});
$('#screen').addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'founding') foundCareer(); else if (here.at === 'online') lobbySubmit(e.target); });

// Left and right move between tabs. Up and down move between ways to play.
$('#screen').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'number') return e.target.blur();
  const tab = e.target.closest('[role="tab"]'), next = tab && {ArrowRight: tab.nextElementSibling, ArrowLeft: tab.previousElementSibling}[e.key];
  if (next) { next.focus(); next.click(); }
});
addEventListener('keydown', e => {
  if (racing) { if (!onTrack && scene?.motions.has('launch') && !['Tab', 'Shift'].includes(e.key)) { e.preventDefault(); scene.stop('launch', true); } return; }
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  if (here.at === 'menu') {
    const by = {ArrowDown: 1, ArrowUp: -1}[e.key], links = [...document.querySelectorAll('.modes a')];
    if (by) { e.preventDefault(); links[(Object.keys(MODES).indexOf(aimed) + by + links.length) % links.length].focus(); }
    else if (e.key === 'Enter' && document.activeElement === document.body) location.hash = aimed;
  } else if (e.key === 'Escape') {
    if (e.target.matches?.('input')) e.target.blur();
    else if (here.at === 'online' && typeof lan !== 'undefined' && lan) lobbyEscape();
    else if (here.tab !== 'race' && here.at !== 'career') DO.tab('race');
    else location.hash = '';
  }
});
$('#shop').addEventListener('click', () => { if (racing && !onTrack) scene?.stop('launch', true); });

// ── Settings, changelog and about ────────────────────────
function openOptions() {
  const now = raceGraphicsPreset();
  openBox(`${heading('Settings')}${choice('Graphics', 'graphics', GRAPHICS_PRESETS.map(g => [g, g[0].toUpperCase() + g.slice(1), g === now]))}${choice('Camera', 'camera', [['1', 'Glide', shop.glide], ['', 'Cut', !shop.glide]])}`);
}
openSettings = openOptions;

// The words come from the game's own page, so they are never out of date.
async function openReading(name, panel) {
  let words = '<p>This could not be loaded. Check your connection and try again.</p>';
  try { words = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html').querySelector(`[data-panel="${panel}"] .modal-body`).innerHTML; } catch (error) { console.warn(error); }
  openBox(`${heading(name)}<div class="reading" tabindex="0">${words.replace(/<(\/?)h4/g, '<$1h3')}</div>`, {wide: true});
}

// ── Career ───────────────────────────────────────────────
async function openCareer(which) {
  racing = true;
  await darken(true);
  location.href = `garage-test.html?preview&${which}`;
}

async function foundCareer() {
  const blank = [['team', 'Enter a team name.'], ['driver', 'Enter a driver name.'], ['car', 'Name your first car.']].find(([id]) => !career[id].trim());
  if (blank) { here.note = blank[1]; drawScreen(); return $(`#${blank[0]}`).focus(); }
  const meta = getSaveMeta();
  let slot = meta.findIndex(m => !m);
  if (slot < 0) {
    const picked = await choose({title: 'Replace a career?', label: 'Career', list: meta.map((m, i) => [String(i), `${esc(m.teamName)}, Year ${m.year}`]), yes: 'Replace'});
    if (picked === null) return;
    slot = +picked;
  }
  currentSlot = null;
  newGame(career.team.trim(), career.driver.trim(), career.car.trim());
  Object.assign(game.cars[0], {color: '#c91f39', stripes: true});
  game.difficulty = career.difficulty;
  if (!saveToSlot(slot)) { currentSlot = null; here.note = 'Could not save. Check that the browser has room and try again.'; return drawScreen(); }
  openCareer(`slot=${slot}`);
}

// ── Start ────────────────────────────────────────────────
shop.place = '';
// Coming back with the browser's Back button starts fresh, so careers saved in between are listed.
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
let resized = 0;
addEventListener('resize', () => { cancelAnimationFrame(resized); resized = requestAnimationFrame(() => { movePlate(true); if (scene) scene.centered = narrow.matches; placeNames(); }); });
document.fonts.ready.then(() => movePlate(true));
document.body.classList.add('opening');
goTo(location.hash.slice(1) || 'menu', {first: true});
(window.requestIdleCallback || setTimeout)(() => {
  for (const mode of Object.keys(MODES)) new Image().src = `assets/preview/menu-${mode}.webp`;
  if (here.at === 'menu') fetchAhead([THREE_URL, modelOf(rules), ...CAR_SCRIPTS, ...STAGE_SCRIPTS]);
});
