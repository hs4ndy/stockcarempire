// Where a script is fetched from. Browsers were once told to go on using old copies of the car and room files, and an old
// car in new code broke the page. The mark gives those files an address no old copy has; vercel.json has them checked
// on every visit, so it never needs to change again.
const fileAt = src => /^assets\/(shop|preview)\/.+\.js$/.test(src) ? `${src}?live` : src;

// Settings, save slots, driver details and the "are you sure" box. All of them use one dialog.
function openBox(html, {wide, shut = 'Close'} = {}) {
  const box = $('#box'), held = box.open && document.activeElement?.dataset?.key, scrolled = box.scrollTop;
  box.className = `box ${wide ? 'wide' : ''}`;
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
const choice = (name, act, options, off) => `<div class="choice"><span>${name}</span><div class="segments" role="group" aria-label="${name}">${options.map(([value, label, on]) =>
  `<button type="button" data-act="${act}" data-value="${value}" data-key="${act}-${value}" aria-pressed="${!!on}"${off ? ' disabled' : ''}>${label}</button>`).join('')}</div></div>`;
// How big the words and buttons are. Only the Version 1.0 Preview has it (js/preview/look.js).
const uiSizeChoice = () => typeof uiSize === 'function' ? choice('UI size', 'uiSize', [['small', 'Small'], ['full', 'Full'], ['large', 'Large']].map(([id, label]) => [id, label, id === uiSize()])) : '';
// How the Premier title is decided. Only the Version 1.0 Preview has it (js/preview/playoffs.js).
const inPlayoffs = () => typeof playoffs === 'function' && !!playoffs();
let formatOnly = false;
function pointsChoice() {
  const lock = pointsLock(), now = pointSystem(), why = {series: '<small>Premier Series on All-Out</small>', season: '<small>Locked until next season</small>'}[lock] || '';
  return choice(`Championship${why}`, 'pointSystem', POINT_SYSTEMS.map(([id, label]) => [id, label, id === now]), lock) +
    (now === 'chase' ? choice('Chase field', 'chaseField', CHASE_FIELDS.map(n => [n, `Top ${n}`, n === chaseField()]), lock) : '');
}
// The same choice in a small window of its own, from the Season page.
function openFormat() {
  formatOnly = true;
  openBox(heading('Championship Format') + pointsChoice(), {wide: true});
}
const redrawPoints = () => formatOnly ? openFormat() : openSettings();
const slotWords = () => currentSlot === null ? '<span class="warn">Not saved yet</span>' : `Slot ${currentSlot + 1}`;

function openSettings() {
  formatOnly = false;
  const now = game.difficulty || DEFAULT_DIFFICULTY, hard = ['semipro', 'pro', 'allout'].includes(now), rules = game.raceRules || {}, look = raceGraphicsPreset();
  openBox(`${heading('Settings')}
    ${title('Difficulty', inPlayoffs() ? 'Locked until next season' : '')}<ul class="rows" aria-label="Difficulty">${DIFFICULTIES.map(d => row({act: 'difficulty', value: d.id, pressed: d.id === now, off: inPlayoffs() && d.id !== now, name: d.name, small: d.blurb, end: plural(game.winsByDifficulty?.[d.id] || 0, 'win')})).join('')}</ul>
    ${title('Racing')}
    ${choice('Race length', 'raceLength', RACE_LENGTHS.map(l => [l.id, l.label, l.id === raceLengthOption(game.raceLength).id]))}
    ${choice(`Contact crashes${hard ? '' : '<small>Semi-Pro and up</small>'}`, 'crashes', [['1', 'On', hard && rules.crashes !== false], ['', 'Off', !hard || rules.crashes === false]], !hard)}
    ${choice(`Vehicle damage${hard ? '' : '<small>Semi-Pro and up</small>'}`, 'damage', [['1', 'On', hard && rules.damage !== false], ['', 'Off', !hard || rules.damage === false]], !hard)}
    ${title('Display')}
    ${choice('Graphics', 'graphics', GRAPHICS_PRESETS.map(g => [g, g[0].toUpperCase() + g.slice(1), g === look]))}
    ${uiSizeChoice()}
    ${title('Career', slotWords())}
    <div class="answers">${pill('saves', currentSlot === null ? 'Save Career' : 'Save or Load')}${pill('export', 'Export Career', {calm: true})}${pill('newCareer', 'New Career', {calm: true})}</div>
    ${typeof pointSystem === 'function' ? title('Points System') + pointsChoice() : ''}`, {wide: true});
}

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
  difficulty(id) { if (inPlayoffs()) return; game.difficulty = id; retireExhaustedCars(); saveGame(); openSettings(); },
  pointSystem(id) { if (!pointsLock()) { game.pointSystem = id; saveGame(); } redrawPoints(); },
  chaseField(n) { if (!pointsLock()) { game.chaseField = +n; saveGame(); } redrawPoints(); },
  raceLength(id) { game.raceLength = id; saveGame(); openSettings(); },
  crashes(on) { setRule('crashes', !!on); },
  damage(on) { setRule('damage', !!on); },
  graphics(id) { localStorage.setItem('sce_graphics_preset', id); if (scene) { scene.auto = false; scene.setQuality(id === 'low' ? 'low' : 'high'); } window.onGraphics?.(); openSettings(); },
  uiSize(size) { setUiSize(size); openSettings(); },
  saves() { shop.note = ''; openSaves(); },
  export() { exportCareer(); },
  async newCareer() {
    if (!await sure({title: 'Start a new career?', text: currentSlot === null ? 'This career has not been saved and will be lost.' : `This deletes the career in Slot ${currentSlot + 1}. Other slots are kept.`, yes: 'New Career'})) return openSettings();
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
$('#box').addEventListener('close', () => { if (shop.place) { drawBar(); drawScreen(); if (game.pendingRetirementNotice) runMoments([retiredMoment]); } });

$('.corner').addEventListener('click', e => {
  const button = e.target.closest('[data-act]');
  if (button?.dataset.act === 'settings') openSettings();
  if (button?.dataset.act === 'save') { shop.note = ''; openSaves(); }
});
