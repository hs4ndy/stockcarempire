// Where a script is fetched from. Browsers were once told to go on using old copies of the car and room files, and an old
// car in new code broke the page. The mark gives those files an address no old copy has; vercel.json has them checked
// on every visit, so it never needs to change again.
const fileAt = src => /^assets\/(shop|preview)\/.+\.js$/.test(src) ? `${src}?live` : src;
// Downloads scripts for later, each once, without running them.
const fetched = new Set();
function fetchLater(files) {
  for (const src of files) if (!loads[src] && !fetched.has(src)) {
    fetched.add(src);
    document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(src)}));
  }
}

// Settings, save slots, driver details and the "are you sure" box. All of them use one dialog.
function openBox(html, {wide, shut = 'Close', kind = ''} = {}) {
  const box = $('#box'), held = box.open && document.activeElement?.dataset?.key, scrolled = box.scrollTop;
  box.className = `box ${wide ? 'wide' : ''} ${kind}`;
  box.innerHTML = html + (shut ? `<button type="button" class="pill calm shut" data-shut>${shut}</button>` : '');
  if (!box.open) { box.showModal(); box.scrollTop = 0; }
  else { box.scrollTop = scrolled; (held && box.querySelector(`[data-key="${CSS.escape(held)}"]`) || box.querySelector('button:not(:disabled)'))?.focus({preventScroll: true}); }
}

// ── Pull-down lists ──────────────────────────────────────
// Opens under its button, or above when there is no room. Works by mouse, touch and keyboard.
let menu = null;
function closePicker(back) {
  if (!menu) return;
  const {list, button} = menu;
  menu = null;
  list.remove();
  button.setAttribute('aria-expanded', 'false');
  button.removeAttribute('aria-controls');
  if (back) button.focus({preventScroll: true});
}

function openPicker(button) {
  closePicker();
  const options = JSON.parse(button.dataset.list), list = document.createElement('ul'), at = button.getBoundingClientRect();
  list.className = 'menu';
  list.id = 'picker-menu';
  list.tabIndex = -1;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', `${button.id}-name`);
  list.innerHTML = options.map(([value, text], i) => `<li role="option" id="option-${i}" aria-selected="${value === button.value}">${text}${value === button.value ? icon('check') : ''}</li>`).join('');
  (button.closest('dialog') || document.body).append(list);
  const below = innerHeight - at.bottom - 14, above = at.top - 14, tall = Math.min(list.scrollHeight, 340), up = below < tall && above > below;
  Object.assign(list.style, {left: `${at.left}px`, minWidth: `${at.width}px`, maxHeight: `${Math.min(tall, up ? above : below)}px`, ...(up ? {bottom: `${innerHeight - at.top + 6}px`} : {top: `${at.bottom + 6}px`})});
  if (at.left + list.offsetWidth > innerWidth - 12) list.style.left = `${Math.max(12, at.right - list.offsetWidth)}px`;
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-controls', list.id);
  menu = {list, button, options, on: 0};
  aimPicker(Math.max(0, options.findIndex(o => o[0] === button.value)));
  list.focus({preventScroll: true});
}

function aimPicker(i) {
  const {list, options} = menu;
  list.children[menu.on].classList.remove('on');
  menu.on = clamp(i, 0, options.length - 1);
  list.children[menu.on].classList.add('on');
  list.children[menu.on].scrollIntoView({block: 'nearest'});
  list.setAttribute('aria-activedescendant', `option-${menu.on}`);
}

function takeOption(i) {
  const {button, options} = menu, [value, text] = options[i], fresh = value !== button.value;
  closePicker(true);
  if (!fresh) return;
  button.value = value;
  button.firstElementChild.innerHTML = text;
  button.dispatchEvent(new Event('change', {bubbles: true}));
}

document.addEventListener('click', e => {
  const button = e.target.closest('.picker'), option = e.target.closest('.menu li');
  if (option && menu) takeOption([...menu.list.children].indexOf(option));
  else if (button) { if (menu?.button === button) closePicker(true); else openPicker(button); }
});
document.addEventListener('pointerdown', e => { if (menu && !e.target.closest('.menu') && e.target.closest('.picker') !== menu.button) closePicker(); });
document.addEventListener('pointermove', e => { const option = menu && e.target.closest?.('.menu li'); if (option && !option.classList.contains('on')) aimPicker([...menu.list.children].indexOf(option)); });
document.addEventListener('scroll', e => { if (menu && e.target !== menu.list) closePicker(); }, true);
addEventListener('resize', () => closePicker());
addEventListener('keydown', e => {
  if (!menu) {
    if (e.target.matches?.('.picker') && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); openPicker(e.target); }
    return;
  }
  const to = {ArrowDown: menu.on + 1, ArrowUp: menu.on - 1, Home: 0, End: 999, PageDown: menu.on + 8, PageUp: menu.on - 8}[e.key];
  if (e.key === 'Tab') return closePicker(true);
  if (e.key.length > 1 && to === undefined && !['Enter', 'Escape'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (to !== undefined) aimPicker(to);
  else if (e.key === 'Enter' || e.key === ' ') takeOption(menu.on);
  else if (e.key === 'Escape') closePicker(true);
  else {
    const words = [...menu.list.children].map(li => li.textContent.replace(/^\d+\. /, '').toLowerCase()), next = words.findIndex((w, i) => i > menu.on && w.startsWith(e.key.toLowerCase()));
    const found = next < 0 ? words.findIndex(w => w.startsWith(e.key.toLowerCase())) : next;
    if (found >= 0) aimPicker(found);
  }
}, true);

const heading = text => `<h2 id="box-title">${text}</h2>`;

// Resolves true only when the named button is pressed.
function sure({title, text, yes}) {
  const box = $('#box');
  openBox(`${heading(esc(title))}${text ? `<p>${esc(text)}</p>` : ''}<div class="answers"><button type="button" class="pill" data-yes>${yes}</button><button type="button" class="pill calm" data-no>Cancel</button></div>`, {shut: ''});
  box.querySelector('[data-no]').focus();
  return new Promise(done => {
    const finish = answer => { box.removeEventListener('click', click); box.removeEventListener('close', close); if (box.open) box.close(); done(answer); };
    const click = e => { if (e.target.closest('[data-yes]')) finish(true); else if (e.target.closest('[data-no]') || e.target === box) finish(false); }, close = () => finish(false);
    box.addEventListener('click', click);
    box.addEventListener('close', close);
  });
}

// Resolves with what was chosen from a list, or nothing.
async function choose({title, label, list, yes}) {
  const box = $('#box'), wait = sure({title, text: '', yes});
  box.querySelector('.answers').insertAdjacentHTML('beforebegin', select('choice', label, list, list[0][0]));
  const field = $('#choice');
  return await wait ? field.value : null;
}

// ── Settings ─────────────────────────────────────────────
// One wide card over the shop. The sections are on the left and one section at a time is on the right, so nothing
// scrolls. Every change counts at once.
// An option's fourth value locks that one button.
const choice = (name, act, options, {off, about = '', big} = {}) => `<div class="choice${big ? ' big' : ''}"><span>${name}${about ? `<small>${about}</small>` : ''}</span><div class="segments" role="group" aria-label="${name}">${options.map(([value, label, on, shut]) =>
  `<button type="button" data-act="${act}" data-value="${value}" data-key="${act}-${value}" aria-pressed="${!!on}"${off || shut ? ' disabled' : ''}>${label}</button>`).join('')}</div></div>`;
const locked = why => why ? `<p class="why">${icon('lock')}${why}</p>` : '';
const inPlayoffs = () => typeof playoffs === 'function' && !!playoffs();

// What racing on each difficulty is like, in plain words.
const DIFFICULTY_WORDS = {
  beginner: 'Slower rivals, and extra help catching the pack. The place to learn.',
  amateur: 'Rivals keep up with you. You have to use the draft to win.',
  semipro: 'Fast rivals who defend their spot. Crashes and car damage can happen from here up.',
  pro: 'Every rival is fast and gives you no room.',
  allout: 'The fastest rivals and almost no help. Expect to lose.',
};
function racingPage() {
  const now = game.difficulty || DEFAULT_DIFFICULTY, hard = ['semipro', 'pro', 'allout'].includes(now), rules = game.raceRules || {}, onOff = on => [['1', 'On', hard && on], ['', 'Off', !hard || !on]], needs = on => hard ? on : 'Needs Semi-Pro or harder';
  return `<div class="hard">${choice('Difficulty', 'difficulty', DIFFICULTIES.map(d => [d.id, d.name, d.id === now]), {off: inPlayoffs(), big: true})}
      <p class="picked"><span>${DIFFICULTY_WORDS[now] || ''}</span><b>${plural(game.winsByDifficulty?.[now] || 0, 'win')} on ${difficultyById(now).name}</b></p>${locked(inPlayoffs() && 'Locked until next season')}</div>
    ${choice('Race length', 'raceLength', RACE_LENGTHS.map(l => [l.id, l.label, l.id === raceLengthOption(game.raceLength).id]))}
    ${choice('Crashes', 'crashes', onOff(rules.crashes !== false), {off: !hard, about: needs('Hard contact can wreck you or a rival')})}
    ${choice('Car damage', 'damage', onOff(rules.damage !== false), {off: !hard, about: needs('Hits cost you repairs, and cars wear out for good')})}`;
}

// How the Premier title is decided. Only the Version 1.0 Preview has it (js/preview/playoffs.js).
const POINT_WORDS = {
  full: 'The most points at the end of the season wins.',
  chase: 'The top drivers start over after race 26. The most points in the last 10 races wins.',
  elimination: 'After race 26 the top 16 are cut to 12, 8, then 4. The best finish in the last race wins.',
};
function pointsChoice() {
  const lock = pointsLock(), now = pointSystem(), why = {series: game.currentSeries === 2 ? 'Needs All-Out difficulty' : 'Opens in the Premier Series on All-Out', season: 'Locked until next season'}[lock];
  return `${locked(why)}<ul class="rows formats" aria-label="Championship format">${POINT_SYSTEMS.map(([id, name]) => row({act: 'pointSystem', value: id, pressed: id === now, off: !!lock, name, small: POINT_WORDS[id], end: id === now ? icon('check') : '', attrs: lock && id === now ? ' class="on"' : ''})).join('')}</ul>${
    now === 'chase' ? choice('Drivers in The Chase', 'chaseField', CHASE_FIELDS.map(n => [n, `Top ${n}`, n === chaseField()]), {off: lock}) : ''}`;
}

// How the game looks on this computer. The preview's main menu has only this section.
// How big the words and buttons are is the preview's own (js/preview/look.js).
function displayPage() {
  const look = raceGraphicsPreset(), noMax = typeof canMax === 'function' && !canMax();
  // In a Party lobby everyone races on the host's Race Experience, so only the host can change it. Graphics are each player's own.
  const party = typeof lan !== 'undefined' && !!lan, shut = party && !canPickExperience(), feel = typeof raceExperience === 'function' && raceExperience();
  return choice('Graphics', 'graphics', GRAPHICS_PRESETS.map(g => [g, g[0].toUpperCase() + g.slice(1), g === look, g === 'max' && noMax]), {about: noMax ? 'Max does not work on this computer' : 'Pick Low if races stutter'}) +
    (feel ? choice('Race Experience', 'experience', [['standard', shut ? 'Standard' : 'Standard <i>(recommended)</i>', feel !== 'reactive'], ['reactive', 'Reactive', feel === 'reactive']], {off: shut, about: party ? 'The host picks for everyone' : 'Crashes, contact and camera'}) : '') +
    (typeof uiSize === 'function' ? choice('UI size', 'uiSize', [['small', 'Small'], ['full', 'Full'], ['large', 'Large']].map(([id, label]) => [id, label, id === uiSize()]), {about: 'Words, buttons and race readouts'}) : '');
}

const careerPage = () => {
  const line = (name, about, button) => `<div class="choice"><span>${name}<small>${about}</small></span>${button}</div>`;
  return line('Save or load', currentSlot === null ? '<span class="warn">Not saved yet</span>' : `Saved in Slot ${currentSlot + 1}`, pill('saves', 'Open Slots')) +
    line('Back up', 'Download this career as a file', pill('export', 'Export Career', {calm: true})) +
    line('Start over', 'Ends this career', pill('newCareer', 'New Career', {calm: true}));
};

const SETTINGS = [['racing', 'Racing', 'flag', racingPage], ['championship', 'Championship', 'cup', () => pointsChoice()], ['display', 'Display', 'screen', displayPage], ['career', 'Career', 'save', careerPage]];
const settingsPages = () => SETTINGS.filter(([id]) => id !== 'championship' || typeof pointSystem === 'function');
let settingsPage = 'racing', formatOnly = false;

// The same choice in a small window of its own, from the Season page.
function openFormat() {
  formatOnly = true;
  openBox(heading('Championship Format') + pointsChoice(), {kind: 'format', wide: true});
}
const redrawPoints = () => formatOnly ? openFormat() : openSettings();

function openSettings(page) {
  const pages = settingsPages();
  // Opened fresh, it starts at the first section.
  if (!$('#box').open) settingsPage = page || pages[0][0];
  formatOnly = false;
  const [, name, , draw] = pages.find(([id]) => id === settingsPage) || pages[0];
  openBox(`<div class="rail">${heading('Settings')}<div role="tablist" aria-label="Settings" aria-orientation="vertical">${pages.map(([id, label, mark]) =>
    `<button type="button" role="tab" id="set-${id}" data-act="section" data-value="${id}" data-key="section-${id}" aria-selected="${id === settingsPage}" aria-controls="set-page" tabindex="${id === settingsPage ? 0 : -1}">${icon(mark)}${label}</button>`).join('')}</div>
    <button type="button" class="pill calm" data-shut data-key="shut">Close</button></div>
    <section class="set" id="set-page" role="tabpanel" aria-labelledby="set-${settingsPage}"><h3>${name}</h3>${draw()}</section>`, {kind: 'settings', shut: ''});
}
// Up and down move between the sections.
$('#box').addEventListener('keydown', e => {
  const tab = e.target.closest('.rail [role="tab"]'), next = tab && {ArrowDown: tab.nextElementSibling || tab.parentElement.firstElementChild, ArrowUp: tab.previousElementSibling || tab.parentElement.lastElementChild}[e.key];
  if (next) { e.preventDefault(); next.focus(); next.click(); }
});

function setRule(key, on) {
  game.raceRules = {crashes: game.raceRules?.crashes !== false, damage: game.raceRules?.damage !== false, [key]: on};
  retireExhaustedCars();
  saveGame();
  openSettings();
}

// ── Save slots ───────────────────────────────────────────
function openSaves() {
  openBox(`${heading('Save or Load')}<ul class="slots">${getSaveMeta().map((m, i) => `<li class="${i === currentSlot ? 'on' : ''}"><p><b>Slot ${i + 1}</b>${m ? `<span>${esc(m.teamName)}, ${plural(m.wins, 'win')}</span><small>${esc(m.series)}, Year ${m.year}<br>${new Date(m.savedAt).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'})}</small>` : '<span>Empty</span>'}</p>
    <div>${pill('saveSlot', 'Save', {value: i, calm: i !== currentSlot})}${m ? pill('loadSlot', 'Load', {value: i, calm: true}) + pill('deleteSlot', 'Delete', {value: i, calm: true}) : ''}</div></li>`).join('')}</ul>${note()}`, {wide: true});
}

function exportCareer() {
  const backup = {format: 'stock-car-empire-career', version: 1, exportedAt: new Date().toISOString(), career: game};
  const name = game.teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60), url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'}));
  const link = Object.assign(document.createElement('a'), {download: `stock-car-empire-${name || 'career'}.json`, href: url});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// ── A driver's season ────────────────────────────────────
function openDriver(id) {
  const table = getStandings(), entry = table.find(e => e.id === id), {driver, team} = whoIs(entry), rival = (game.rivalries || []).includes(id);
  openBox(`${heading(esc(driver))}<p>${esc(team)}, ${SERIES[game.currentSeries].name}</p>${tiles([tile('Position', place(table.indexOf(entry) + 1), entry.isPlayer || entry.isTeamCar ? 'team' : ''), tile('Points', entry.points), tile('Wins', entry.wins)])}${
    ledger([['Races', entry.races], ['Top 5s', entry.top5], ['Top 10s', entry.top10], rival && ['Rival', 'They race you harder this season']])}${
    !entry.isPlayer && !entry.isTeamCar ? `<div class="acts">${pill('rivalry', rival ? 'End Rivalry' : 'Declare Rivalry', {value: id, calm: rival})}</div>` : ''}`);
}

const BOX_ACTIONS = {
  section(id) { settingsPage = id; openSettings(); },
  difficulty(id) { if (inPlayoffs()) return; game.difficulty = id; retireExhaustedCars(); saveGame(); openSettings(); },
  pointSystem(id) { if (!pointsLock()) { game.pointSystem = id; saveGame(); } redrawPoints(); },
  chaseField(n) { if (!pointsLock()) { game.chaseField = +n; saveGame(); } redrawPoints(); },
  raceLength(id) { game.raceLength = id; saveGame(); openSettings(); },
  crashes(on) { setRule('crashes', !!on); },
  damage(on) { setRule('damage', !!on); },
  async graphics(id) {
    if (id === 'max' && raceGraphicsPreset() !== 'max' && !await sure({title: 'Max Graphics', text: 'Are you sure you want to use Max graphics? This could run slow on lower- and mid-end devices.', yes: 'Accept'})) return openSettings('display');
    localStorage.setItem('sce_graphics_preset', id); if (scene) { scene.auto = false; scene.setQuality(id === 'low' ? 'low' : 'high'); } window.onGraphics?.(); openSettings('display');
  },
  experience(id) { if (typeof lan !== 'undefined' && lan) pickExperience(id); else localStorage.setItem('sce_race_experience', id); openSettings('display'); },
  uiSize(size) { setUiSize(size); openSettings(); },
  saves() { shop.note = ''; openSaves(); },
  export() { exportCareer(); },
  async newCareer() {
    if (!await sure({title: 'Start a new career?', text: currentSlot === null ? 'This career has not been saved and will be lost.' : `This deletes the career in Slot ${currentSlot + 1}. Other slots are kept.`, yes: 'New Career'})) return openSettings('career');
    if (currentSlot !== null) deleteSlot(currentSlot);
    startOver();
  },
  saveSlot(value) { const was = currentSlot; if (!saveToSlot(+value)) { currentSlot = was; shop.note = 'Could not save. Check that the browser has room and try again.'; } else { shop.note = ''; say('Saved'); } openSaves(); drawBar(); },
  async loadSlot(value) {
    if (!loadFromSlot(+value)) { shop.note = 'This career could not be loaded.'; return openSaves(); }
    $('#box').close();
    await takeCareer(game.currentSeries, game, {place: 'dashboard'});
  },
  async deleteSlot(value) {
    if (await sure({title: `Delete Slot ${+value + 1}?`, text: 'This cannot be undone.', yes: 'Delete'})) { deleteSlot(+value); if (currentSlot === +value) currentSlot = null; drawBar(); }
    openSaves();
  },
  hire(value) { act('hire', value); },
  rivalry(id) { const done = toggleRivalry(id); openDriver(id); drawScreen(); if (onTV()) paintSigns(['board']); if (!done.ok) say(done.msg); },
};

$('#box').addEventListener('click', e => {
  if (e.target.closest('[data-shut]') || (e.target === e.currentTarget && e.currentTarget.querySelector('[data-shut]'))) return $('#box').close();
  const button = e.target.closest('[data-act]');
  if (button && !button.disabled) BOX_ACTIONS[button.dataset.act](button.dataset.value);
});
// A worn-out car can retire when damage is switched on, so the shop is redrawn on the way out.
$('#box').addEventListener('close', () => { if (shop.place) { drawBar(); drawScreen(); if (shop.place === 'standings') paintSigns(['board']); if (game.pendingRetirementNotice) runMoments([retiredMoment]); } });

$('.corner').addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (button?.dataset.act === 'settings') openSettings();
  if (button?.dataset.act === 'save') { shop.note = ''; openSaves(); }
});
