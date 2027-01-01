// The main menu, the screens behind it, and moving between them.
const MODES = {career: 'Career', quick: 'Quick Race', split: 'Split Screen', online: 'Party'};
const ONLINE_SCRIPTS = ['js/race3d.js', 'js/dialogs.js', 'js/vendor/trystero.js', 'js/net/transport.js', 'js/preview/door.js', 'js/net/lan-link.js', 'js/lan.js', 'js/preview/lobby.js'];
const career = {tab: 'new', team: '', driver: '', car: '', difficulty: DEFAULT_DIFFICULTY};
let aimed = kept('mode') in MODES ? kept('mode') : 'career';

const backHome = (text = 'Main Menu') => `<a class="back" href="#" data-key="back">${icon('back')}${text}</a>`;
const bigButton = (act, text, {calm, off, pressed} = {}) => `<button type="button" class="pill go ${calm ? 'calm' : ''}" data-act="${act}" data-key="${act}"${off ? ' disabled' : ''}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${text}</button>`;

// ── Screens ──────────────────────────────────────────────
// Each gives the panel on the left, and the button that starts things at the bottom right.
const SCREENS = {
  menu: () => ({panel: `<h1 class="logo"><span>Stock Car</span> Empire</h1>
    <nav class="modes" aria-label="Main menu"><i class="plate" aria-hidden="true"></i>${Object.entries(MODES).map(([id, name]) => `<a href="#${id}" data-mode="${id}" data-key="mode-${id}" class="${id === aimed ? 'on' : ''}">${name}</a>`).join('')}</nav>
    <div class="ends"><button type="button" data-act="notes" data-key="notes">Preview Notes</button><button type="button" data-act="about" data-key="about">About</button><button type="button" data-act="premierIntro" data-key="premierIntro">Premier Intro Preview</button><button type="button" data-act="offseason" data-key="offseason">Offseason Preview</button><button type="button" data-act="premierChampion" data-key="premierChampion">Premier Championship Preview</button><button type="button" data-act="chase" data-key="chase">Chase Preview</button><button type="button" data-act="elimination" data-key="elimination">Elimination Preview</button><button type="button" data-act="winPage" data-key="winPage">Win Test</button><span>${PREVIEW_NAME}</span></div>`}),

  quick: () => ({panel: `${backHome()}${pageTitle('Quick Race')}${tabRow([['race', 'Race Settings', 'settings'], ['0', 'Customize Car', 'paint']])}${here.tab === 'race' ? racePage(rules) : carPage(rides[0], rules)}${noteLine()}`, start: bigButton('startRace', 'Start Race')}),

  split: () => here.tab === 'result' ? {panel: splitResultPanel()}
    : inBooth() ? {panel: `<button type="button" class="back" data-act="tab" data-value="race" data-key="back-setup">${icon('back')}Split Screen</button>${pageTitle(`Player ${+here.tab + 1} Car`)}${carPage(rides[+here.tab], rules)}${noteLine()}`}
    // After a race the setup comes back to the results, so there is no way out to the menu from here.
    : here.result ? {panel: `${pageTitle('Split Screen')}${racePage(rules)}${noteLine()}`, start: bigButton('results', 'Return to Race Menu')}
    : {panel: `${backHome()}${pageTitle('Split Screen')}${racePage(rules)}${noteLine()}`, start: bigButton('startRace', 'Start Race')},

  career() {
    const saves = getSaveMeta().map((m, i) => m && {...m, i}).filter(Boolean).sort((a, b) => b.savedAt - a.savedAt);
    if (!saves.length && career.tab === 'load') career.tab = 'new';
    const pages = {
      load: () => `<ul class="rows" aria-label="Careers">${saves.map(m => row({act: 'openCareer', value: m.i, name: esc(m.teamName), small: `${esc(m.series)}, Year ${m.year}`, end: plural(m.wins, 'win')})).join('')}</ul>`,
      new: () => `<form class="founding" id="founding" autocomplete="off">${[['team', 'Team name', 40], ['driver', 'Driver name', 30], ['car', 'First car&rsquo;s name', 30]].map(([id, name, max]) => `<label class="field"><span>${name}</span><input id="${id}" data-key="${id}" data-career="${id}" type="text" maxlength="${max}" value="${esc(career[id])}"></label>`).join('')}
        <div class="field"><span>Difficulty</span>${segments('Difficulty', 'careerDifficulty', DIFFICULTIES.filter(d => d.id !== 'allout').map(d => [d.id, d.name, d.id === career.difficulty]))}</div>${noteLine()}<button type="submit" class="pill go" data-key="found">Start Career</button></form>`,
      import: () => `<div class="founding"><input type="file" id="careerFile" accept=".json,application/json" hidden tabindex="-1">${noteLine()}<button type="button" class="pill go" data-act="importPick" data-key="import">Choose Career File</button></div>`,
      fame: famePage,
      sample: () => `<div class="paint"><div class="cards">${SERIES.map((s, i) => `<button type="button" class="card" data-act="sample" data-value="${SHOP_NAMES[i]}" data-key="sample-${i}"><img src="assets/preview/series-${s.id}.webp" width="720" height="450" alt=""><b>${s.name}</b><small>Year ${SHOP_SAMPLES[i].year}</small></button>`).join('')}</div></div>`,
    };
    return {panel: `${backHome()}${pageTitle('Career')}<div class="tabs" role="tablist" aria-label="Career">${[saves.length && ['load', 'Continue'], ['new', 'New Career'], ['import', 'Import Career'], ['sample', 'Sample Careers'], ['fame', 'Hall of Fame']].filter(Boolean).map(([id, name]) => `<button type="button" role="tab" data-act="careerTab" data-value="${id}" data-key="career-${id}" aria-selected="${career.tab === id}">${name}</button>`).join('')}</div>${pages[career.tab]()}`};
  },

  win: () => ({room: 'career', panel: `${backHome()}${pageTitle('Win Test')}<div class="paint"><div class="cards">${SERIES.map((s, i) => `<button type="button" class="card" data-act="winTest" data-value="${s.id}" data-key="win-${i}"><img src="assets/preview/series-${s.id}.webp" width="720" height="450" alt=""><b>${s.name}</b></button>`).join('')}</div>
    <section class="coat line"><h2>Time</h2>${segments('Time of day', 'winTime', RACE_TIMES.map(([id, name]) => [id, name, id === winTime]))}</section></div>`}),

  // Party draws itself once its files are here.
  online: () => ({panel: `${backHome()}${pageTitle('Party')}`}),
};

function drawScreen(turn) {
  closePicker();
  const screen = $('#screen'), start = $('#start'), held = document.activeElement?.closest('#screen, #start') && document.activeElement.dataset.key, was = screen.querySelector('.paint')?.scrollTop;
  const {panel, start: button = '', room} = SCREENS[here.at]();
  screen.innerHTML = panel;
  if (here.result?.photo) screen.querySelector('.photo')?.append(here.result.photo);
  if (start.drawn !== button) { start.drawn = button; start.innerHTML = button; }
  start.hidden = !button;
  Object.assign(document.body.dataset, {at: room || here.at});
  document.title = here.at === 'menu' ? `${PREVIEW_NAME} | Stock Car Empire` : `${MODES[here.at] || 'Win Test'} | ${PREVIEW_NAME}`;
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

// After a Split Screen race: the finish, then race again, change the setup, or go.
function splitResultPanel() {
  return `${pageTitle(here.result.title, here.result.line)}
    ${here.result.photo ? '<figure class="photo"></figure>' : ''}
    <div class="again">${bigButton('again', 'Race Again')}${bigButton('setup', 'Change Setup', {calm: true})}${bigButton('menu', 'Main Menu', {calm: true})}</div>`;
}

// ── Moving around ────────────────────────────────────────
async function goTo(at, {first} = {}) {
  if (!Object.hasOwn(SCREENS, at)) at = 'menu';
  if (here.at === at && !first) return;
  Object.assign(here, {at, tab: 'race', note: '', result: null});
  clearTally();
  if (at in MODES) { aimed = at; keep('mode', at); }
  if (at !== 'menu') document.body.classList.remove('opening');
  if (at === 'career') { career.tab = localStorage.getItem('careerTab') || (getSaveMeta().some(Boolean) ? 'load' : 'new'); localStorage.removeItem('careerTab'); }
  showBack(aimed);
  drawScreen(true);
  if (!first) (at === 'menu' ? $(`.modes [data-mode="${aimed}"]`) : $('#screen')).focus({preventScroll: true});
  scrollTo({top: 0});
  if (at === 'online') await openOnline();
  if (here.at === at) dressStage();
}

// Party's files come down quietly once the menu is up, so opening Party is quick on a slow connection.
addEventListener('load', () => setTimeout(fetchLater, 4000, ONLINE_SCRIPTS), {once: true});
async function openOnline() {
  try { await Promise.all(ONLINE_SCRIPTS.map(src => load(src, true))); if (here.at === 'online') drawScreen(); }
  catch (error) { console.warn(error); here.note = ''; toast('Party could not load. Check your connection and try again.', 'error', 6000); }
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
  tab(value) { here.tab = value; paintAt = 'paint'; here.note = ''; drawScreen(true); dressStage(); },
  series(value) { activeRules().fieldSize = +value; saveSetup(); drawScreen(); dressStage(); },
  difficulty(value) { activeRules().difficulty = value; saveSetup(); drawScreen(); },
  raceLength(value) { activeRules().raceLength = value; saveSetup(); drawScreen(); },
  time(value) { activeRules().time = raceTime(value); saveSetup(); drawScreen(); },
  startMode(value) { const set = activeRules(); set.start = {...startOf(set), mode: value}; startShown = false; saveSetup(); drawScreen(); if (value === 'pos') $('#startAt')?.focus(); },
  partyExperience(value) { activeRules().experience = value; drawScreen(); },
  aiDrivers() { const set = activeRules(); set.ai = set.ai === false; drawScreen(); },
  rule(key) { const set = activeRules(); set.rules = {...set.rules, [key]: set.rules[key] === false}; saveSetup(); drawScreen(); },
  color(value) { changeCar('color', value); drawScreen(); dressStage(); },
  stripeColor(value) { changeCar('stripeColor', value); drawScreen(); dressStage(); },
  numberColor(value) { changeCar('numberColor', value); drawScreen(); dressStage(); },
  paintSide(value) { paintAt = value; here.note = ''; drawScreen(); dressStage(); },
  maker(value) { changeCar('maker', value); drawScreen(); dressStage(); },
  rims(value) { changeCar('rims', value); drawScreen(); dressStage(); },
  rimColor(value) { changeCar('rimColor', value); drawScreen(); dressStage(); },
  rimFinish(value) { changeCar('rimFinish', value); drawScreen(); dressStage(); },
  stripes() { changeCar('stripes', !activeCar().stripes); drawScreen(); dressStage(); },
  startRace() { startRace(); },
  again() { startRace(); },
  setup() { here.tab = 'race'; here.note = ''; drawScreen(true); dressStage(); },
  results() { here.tab = 'result'; here.note = ''; drawScreen(true); dressStage(); },
  menu() { location.hash = ''; },

  careerTab(value) { career.tab = value; here.note = ''; drawScreen(true); },
  careerDifficulty(value) { career.difficulty = value; drawScreen(); },
  openCareer(value) { openCareer(`slot=${value}`); },
  sample(value) { openCareer(`sample=${value}`); },
  premierIntro() { openCareer('sample=challenger&intro'); },
  offseason() { openCareer('sample=premier&offseason'); },
  premierChampion() { openCareer('sample=premier&champion'); },
  chase() { openCareer('sample=premier&playoffs=chase'); },
  elimination() { openCareer('sample=premier&playoffs=elimination'); },
  winPage() { location.hash = 'win'; },
  winTime(value) { winTime = raceTime(value); drawScreen(); },
  winTest(value) { winTest(value); },

  options() { openOptions(); },
  notes() { openBox(`${heading('Preview Notes')}<div class="reading" tabindex="0">${PREVIEW_NOTES.map(([name, list]) => `<h3>${name}</h3><ul>${list.map(line => `<li>${line}</li>`).join('')}</ul>`).join('')}</div>`, {wide: true}); },
  fame(value) { career.fame = +value; drawScreen(); },
  importPick() { $('#careerFile').value = ''; $('#careerFile').click(); },
  about() { openBox(`${heading('About')}<div class="reading" tabindex="0">${ABOUT}</div>`, {wide: true}); },
};

document.addEventListener('click', e => {
  const button = e.target.closest('#screen [data-act], #start [data-act], .corner [data-act], #names [data-act]');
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
$('#screen').addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'founding') foundCareer(); });

// Left and right move between tabs. Up and down move between ways to play.
$('#screen').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'number') return e.target.blur();
  const tab = e.target.closest('[role="tab"]'), next = tab && {ArrowRight: tab.nextElementSibling, ArrowLeft: tab.previousElementSibling}[e.key];
  if (next) { next.focus(); next.click(); }
});
addEventListener('keydown', e => {
  if (racing) { if (!onTrack && !e.repeat && scene?.motions.has('launch') && !['Tab', 'Shift'].includes(e.key)) { e.preventDefault(); scene.stop('launch', true); } return; }
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  if (here.at === 'menu') {
    const by = {ArrowDown: 1, ArrowUp: -1}[e.key], links = [...document.querySelectorAll('.modes a')];
    if (by) { e.preventDefault(); links[(Object.keys(MODES).indexOf(aimed) + by + links.length) % links.length].focus(); }
    else if (e.key === 'Enter' && document.activeElement === document.body) location.hash = aimed;
  } else if (e.key === 'Escape') {
    if (e.target.matches?.('input')) e.target.blur();
    else if (here.at === 'online' && typeof lan !== 'undefined' && lan) lobbyEscape();
    else if (here.tab !== 'race' && here.at !== 'career') DO.tab('race');
    else if (here.at === 'split' && here.result) DO.results();
    else location.hash = '';
  }
});
$('#shop').addEventListener('click', () => { if (racing && !onTrack) scene?.stop('launch', true); });

// ── Settings and about ───────────────────────────────────
// Blurring the stage behind the card is heavy work for a slow computer, so Low darkens it instead.
window.onGraphics = () => document.body.classList.toggle('low', raceGraphicsPreset() === 'low');
function openOptions() {
  window.onGraphics();
  openBox(heading('Settings') + displayPage(), {wide: true, kind: 'format'});
}
openSettings = openOptions;

// What the game is, for the About box.
const ABOUT = `<p>Stock Car Empire is a stock car racing game where you are the driver and the owner. You race the cars yourself and run the team that builds them.</p>
<h3>Career</h3>
<p>Start in the Grassroots Cup with $50,000 and one car in a small shop. Win races, sign sponsors, hire drivers and staff, and upgrade your cars to move up to the Challenger Series and then the Premier Cup Series. Your shop and your Trophy Room grow as you win.</p>
<h3>Quick Race</h3>
<p>Pick a series, a difficulty, a race length and a time of day, and race.</p>
<h3>Split Screen</h3>
<p>Two players race each other on one computer.</p>
<h3>Party</h3>
<p>Make a lobby, share its code, and race up to 8 friends online.</p>`;

// ── Preview Notes ────────────────────────────────────────
// What each build of the preview changed, newest first. The real game's changelog stays with the real game.
const PREVIEW_NOTES = [
  ['Version 1.0 Preview 73', ['Races on High and Max run about twice as fast on a slow computer, with the same driving.', 'On a computer that cannot hold 30 frames a second, such as a Chromebook, High and Max now lower the sharpness by themselves, only as far as they need to. Any other computer shows them as before.']],
  ['Version 1.0 Preview 72', ['A week of offseason between seasons. Begin Offseason runs the ceremonies, then you have the week to get ready before you press Begin Season.', 'Sponsors whose deals ended offer to extend, and new ones call for your open spots.', 'In the offseason you can negotiate with any sponsor for more money or more seasons. A bar shows the Chance of Acceptance. After three refusals they walk away.', 'Manufacturer offers are in the offseason week, and you can decide later.', 'Offseason Preview, at the bottom of the menu, opens the Premier sample at the end of its season.']],
  ['Version 1.0 Preview 71', ['Races run a little faster and draw less, with the same look and the same driving.', 'Winning a race downloads less.']],
  ['Version 1.0 Preview 70', ['On All-Out the other drivers race harder: they pass and block more, fit into smaller gaps and lean on you.', 'With Reactive, the other drivers can start wrecks on their own.']],
  ['Version 1.0 Preview 69', ['Victory Lane has the same time of day as the race you won. Fireworks are only for the Premier Series, at dusk and at night.', 'New fans and photographers in Victory Lane.', 'The newspaper shows a photo from Victory Lane when you win.', 'Win Test has a time of day.']],
  ['Version 1.0 Preview 68', ['Winning a race takes you to Victory Lane, with the trophy on your car and pylons that shoot sparks into the air. It gets bigger with every series.']],
  ['Version 1.0 Preview 67', ['A new scene when you win a race: your car writes its number on the track in tire rubber. Every series has its own.', 'Win Test on the main menu shows the scene for any series after a very short race.', 'Car lights are decals now and never light up.', 'Side mirrors are gone from every car.', 'The arms of the trophies on championship banners connect to the cup.']],
  ['Version 1.0 Preview 66', ['Retired Cars in the Garage shows the car you pick, in its own paint, rims and number, with the body it raced in. You can turn it and zoom in.']],
  ['Version 1.0 Preview 65', ['The Party lobby\'s race ticket is on the left side of the screen.']],
  ['Version 1.0 Preview 64', ['A red cut line in the Premier standings shows who would make the Chase or the playoffs during the regular season.', 'The schedule shows the Chase and playoff races in green, with a line where they begin.']],
  ['Version 1.0 Preview 63', ['A new Party lobby: everything is in one race ticket on the right, and the cars have the rest of the screen.', 'Every driver in the lobby has a number plate in their car\'s colors, which turns green when they are ready.']],
  ['Version 1.0 Preview 62', ['Wider tracks: 5 lanes on Beginner, the original 4 and a bit on Amateur and Semi-Pro, and 4 on Pro and All-Out.', 'On Max, the rays from the track lights stay steady as you drive past them.']],
  ['Version 1.0 Preview 61', ['The track is wider on easy difficulties and narrower on hard ones: 5 lanes on Beginner, 4 on Amateur, 3 and a half on Semi-Pro, 3 on Pro, and 3 thinner lanes on All-Out.', 'New Party lobby: the next race, your buttons and Start Race are together in one bar under the cars.', 'In Party only the host can change Race Experience. Graphics are still your own.', 'The mirror is brighter at Sunset.', 'Your car no longer flashes while the camera circles it after a win.']],
  ['Version 1.0 Preview 60', ['Dusk on Max is now a real dusk, with a dark sky, an orange horizon and the first stars.', 'The track lights on Max shine real rays of light through the haze at dusk and night.', 'Max always draws at full sharpness and never lowers it.']],
  ['Version 1.0 Preview 59', ['On Max, sparks only come from real hits, and big crashes now throw a fireball, a huge shower of sparks and thick smoke.', 'The lines off the spoiler are longer and easier to see, and run close over the car behind.']],
  ['Version 1.0 Preview 58', ['The manufacturer now has its own place above Paint and Rims in Quick Race, Split Screen and Party.']],
  ['Version 1.0 Preview 57', ['No one can steer until the countdown is over, in every race.', 'In Party the host picks the Race Experience in Race Settings, and every player sees the same crashes.', 'Max has far fewer sparks, and sunset is much darker so you can see the track.', 'The air off the spoiler on Max is now a short, faint, straight line that shows only now and then.', 'Smoke on Max no longer hides your own car.']],
  ['Version 1.0 Preview 56', ['New Race Experience in Settings, under Display: Standard keeps races as they are, and Reactive changes how crashes and contact look.', 'Reactive has eight kinds of crashes and saves, picked by what really happened, from a long slide to a rare liftoff.', 'Reactive adds motion blur and camera shake when you hit the wall or another car, and a camera that leans more when you turn.', 'Both cost the same time in a crash, so no one gains or loses places.']],
  ['Version 1.0 Preview 55', ['New Max graphics in Settings, under Display: real skies, sun rays, glow, tire smoke, more sparks, air off the spoiler and full grandstands much farther away.', 'Seats and people in the grandstands fade in instead of popping in, on every graphics setting.', 'The pale patches in far grandstands are gone.']],
  ['Version 1.0 Preview 54', ['Settings is now one wide card with a section for Racing, Championship, Display and Career.', 'The race shop no longer comes back black, and the camera and cars no longer jump on the way to and from the track.', 'Change Championship Format only shows on the Season page when you can change it.']],
  ['Version 1.0 Preview 53', ['Season Review and Awards Night now close every Grassroots and Challenger season too, win or lose.']],
  ['Version 1.0 Preview 52', ['Every Premier season now ends with the Season Review and Awards Night, even when you do not win the championship.', 'New scenes in the Elimination Style playoffs: one for moving on to the next round, and one for being eliminated.']],
  ['Version 1.0 Preview 51', ['Make The Chase or the Elimination Style playoffs and your car gets its green spoiler in a new scene.', 'In the playoffs the Dashboard shows which race of the round is next, and how far you are above or below the cut.', 'The Season page opens on the playoffs while you are in them, and the Elimination boxes mark your rivals.', 'Your spoiler stays green everywhere, not just in races.']],
  ['Version 1.0 Preview 50', ['Change the championship format from the Season page.', 'Minor bug fixes.']],
  ['Version 1.0 Preview 49', ['Careers now stay saved after you close the browser or restart the computer.', 'New Regular Season trophy.']],
  ['Version 1.0 Preview 48', ['Skipped races now include every rival, even when you run a full team of cars.']],
  ['Version 1.0 Preview 47', ['Three ways to win the Premier Series, at the bottom of Settings when you race it on All-Out: Full Season Points, The Chase and Elimination Style.', 'The Chase: after race 26 the top 16, 12 or 10 start over five points apart, and the most points after the last ten races wins.', 'Elimination Style: 16 drivers become 12, then 8, then 4, and the best of the four in the last race wins.', 'Lead the standings after race 26 with either one and you win the new Regular Season trophy.', 'Playoff drivers have green names on the race leaderboard and green spoilers, and the Season page shows the Chase Standings or the Elimination boxes.', 'Chase Preview and Elimination Preview on the menu start one race before the playoffs.']],
  ['Version 1.0 Preview 46', ['Fixed cars missing in Quick Race, and Split Screen and Party losing the garage.', 'A new car drops in when you switch manufacturers.']],
  ['Version 1.0 Preview 45', ['The Calder Phenom and the Vander Cheetah traded bodies. The Phenom now has the round nose and the full-width taillight, and the Cheetah has the square nose and square lights.']],
  ['Version 1.0 Preview 44', ['Three manufacturers now build the cars. Premier: Stratton Venom, Calder Phenom and Vander Cheetah. Challenger: Calder Pursuit and Stratton Liberty. Grassroots: Calder Annex. The Phenom, Cheetah and Liberty are new, each with its own front and back.', 'No car is better than another. Stratton has 1% more raw speed, Calder gets 2% more out of the draft, and Vander has half of each.', 'When a season ends, the other manufacturers offer to pay your team to switch. Accept one, or stay with yours. You keep your manufacturer when you move up.', 'Pick your car in Quick Race, Split Screen and Party. Your rivals race every model too.']],
  ['Version 1.0 Preview 43', ['Rims in the paint booth: Glossy black, Polished silver, or Colored in any color you like, glossy or matte. The camera moves in on the wheel while you choose.', 'They show everywhere your car does: the shop, every race, and to everyone in a Party.', 'Every car now starts on glossy black rims.']],
  ['Version 1.0 Preview 42', ['Every 3D model was checked up close and cleaned up. On all three cars the tires no longer poke through the hood, every light sits inside its lamp, and the windows, window net, spoiler and bumpers have clean edges.', 'The race shops, paint booth, tunnel and trophy room lost their black wall seams, broken-looking wheel hubs and dashed floor reflections.', 'The handles on the cup trophies meet the cup cleanly.', 'In the Premier Cup reveal the cover falls smoothly and the spoiler no longer shows through it.']],
  ['Version 1.0 Preview 41', ['The championship banners are much smaller, so they no longer take over the shop.']],
  ['Version 1.0 Preview 40', ['Championship banners carry the champion driver\'s name under the team name, and a title won by one of your teammates hangs a banner too. The banners are bigger to fit it.', 'The Garage is one page: your bays side by side along the top, and the picked car\'s Overview, Upgrades and Paint Booth right under them. Picking another car keeps the page you are on, and the camera goes to its bay.', 'An empty bay is where you buy your next car.', 'Repair sits beside the car\'s condition, and the big red buttons are gone from the Garage.', 'Switch to Car is now Drive This Car, and cars no longer move between bays.']],
  ['Version 1.0 Preview 39', ['Enter presses Next on the finish of a career race, so the keyboard alone gets you through the results, the news and back to the shop.', 'Import Career turns away a career file whose money or ratings are not real numbers, and cuts names that are too long. Before, a changed file could leave a career showing $NaN for good.', 'An address ending in a word like #constructor opens the menu or the Dashboard instead of a blank page.', 'Upgrades says how many of a tier\'s slots are used, Team says how many drivers and staff are available, and Finances shows a cost of nothing as a plain $0.', 'Byron Hill, a Race Mechanic, is rated 79 instead of 99, in line with his pay and discount.', 'The newspaper\'s Next sits on its own strip under the story, never over the words.']],
  ['Version 1.0 Preview 38', ['The championship banners hang where no ceiling light crosses them, in every shop and however many titles you have.']],
  ['Version 1.0 Preview 37', ['Every championship you win hangs a banner from the shop\'s ceiling: your team\'s color and name, a trophy, the series and the year, trimmed in bronze for the Grassroots Cup, silver for the Challenger Series and gold for the Premier Cup. They hang in order, oldest first, and a long career fills a second row.', 'After the Premier Cup postseason the new banner is raised into place.']],
  ['Version 1.0 Preview 36', ['Win the Premier Cup and Begin Postseason runs four ceremonies: Season Review, with every race and the title race; Awards Night; the Champion\'s Check with the season payout; and the Champions Edition of The Stock Car Times, with a photo from the celebration.']],
  ['Version 1.0 Preview 35', ['UI size in Settings: Small, Full or Large, everywhere in the preview. Small fits more on Chromebook screens.', 'The camera always glides between places; the Glide and Cut setting is gone.', 'Fonts always arrive: one that fails to download is fetched again until it comes, and the shop\'s signs are painted again in it.']],
  ['Version 1.0 Preview 34', ['Win the Premier Cup and a celebration plays after the last race: your car on a stage, the championship trophy rising out of the floor, and gold, silver and team-color confetti.', 'Premier Championship Preview on the menu puts you at the last Premier race with a 100-point lead.']],
  ['Version 1.0 Preview 33', ['After you look at a trophy up close, the shop opens again after your next race. Before, it stayed frozen on shut doors and no page could be opened until the page was loaded again.']],
  ['Version 1.0 Preview 32', ['Medium runs about twice as fast and is made for Chromebooks too.', 'No more white screens: the page stays dark between screens, and the host pressing Next while others race no longer runs the Chromebook out of graphics memory. If the 3D is lost, it comes back.', 'Changing series in a lobby is lighter.', 'Party asks for the microphone again if Allow runs out, and tells you if a lobby was found but couldn\'t be connected to.', 'Career opens even from a wrong address.']],
  ['Version 1.0 Preview 31', ['Party lobbies stay open and easy to join, however long they have been up. The host\'s screen stays on, a driver who loses connection comes back by themselves, and your name is no longer taken when you rejoin.', 'The picture at the back of the lobby is the finish of the last race.', 'Press a driver\'s stats to put them away. Show Stats is gone.', 'Finish photos have the right colors.']],
  ['Version 1.0 Preview 30', ['Races run much smoother on slow computers, Split Screen most of all.', 'The game no longer uses more memory after every race.', 'Careers open sooner and with shorter freezes. If one can\'t load, you get Try Again and Main Menu instead of a black screen.']],
  ['Version 1.0 Preview 29', ['Party asks for your microphone when you create or join a lobby. Choosing Allow lets devices on school Wi-Fi find each other. It turns off right away and nothing is recorded.']],
  ['Version 1.0 Preview 28', ['Party: if the host leaves as a race is starting, you go back to the menu instead of a black screen. A new lobby starts without the last one\'s stats, and the winner\'s confetti matches their car.', 'Career: two drivers can no longer end up in one car, changing bays leaves stored cars in storage, and the car you race is never said to need a driver. A rival with your car\'s number takes a new one and keeps it.', 'Retiring from racing shows its news story. Loading another career puts the tutorial card away. The shop tells you if a save did not go through.', 'The track lights no longer glow over the mirror at Dusk and Night. Escape on Change Setup in Split Screen goes back to the results.']],
  ['Version 1.0 Preview 27', ['The preview opens straight to the menu.']],
  ['Version 1.0 Preview 24', ['About now tells you what Stock Car Empire is: Career, Quick Race, Split Screen and Party.']],
  ['Version 1.0 Preview 23', ['Faster on Chromebooks and slower computers. Races load less than half as much, the pictures and fonts are lighter, and the site keeps its files so the next visit is quicker.', 'Chromebooks and slower computers start on Low graphics unless you have picked one. On Low and Medium, cars far away are drawn as one piece, the mirror draws less, and the picture gets a little softer when the computer falls behind, so the race stays smooth.', 'Party files start loading on the main menu, and a lobby gets a full minute to be found.', 'The winner always gets the confetti and the camera turning around their car, in every mode, even on computers set to reduce motion.', 'Party: Next takes you straight back to the lobby. Nobody waits for anyone; the race carries on for whoever is still out there.', 'Party: Show Stats in the lobby opens the last race\'s results, and pressing a driver\'s name shows their finish, start, wins, average and points over their car.']],
  ['Version 1.0 Preview 22', ['Switch to Car in a car\'s Overview: you take that car, and its driver, if it has one, takes the car you were in.', 'Pick a car\'s bay in its Overview. A car already in that bay moves to the one it left.', 'A key still held from the race, like steering as it ends, no longer skips the drive home.', 'A teammate who leaves when you move to another series is no longer listed in your new standings under your team name.', 'Violet for stripes.']],
  ['Version 1.0 Preview 21', ['The car haulers are built again from the ground up: painted sides with a polished rub rail and stripe, polished corner posts, your team name and three red lights across the back, round tail lights, reflective tape, an underride bar, mud flaps, and two axles of real dual wheels with polished rims and lug nuts. Inside: aluminum walls, tie-down rails, ceiling lights and cabinets at the far end. Shut, the ramp is a painted back door.', 'Nothing on the haulers flickers any more.', 'A car\'s reflection and shadow fade away as it leaves the shop floor and come back as it drives down, so no reflection shows while the car is up in its hauler.']],
  ['Version 1.0 Preview 20', ['Trophies you filter out in the Trophy Room leave the shelves too, and come back when you clear the filter.', 'A car that sits out a race keeps its condition.', 'A car\'s reflection stays in the shop floor as it drives up into the hauler, and its shadow fades as it leaves the floor.', 'The hauler wheels no longer flicker when the cars come home.']],
  ['Version 1.0 Preview 19', ['Moving up from the Challenger Series to the Premier Cup Series now has its own moment. After Begin Off-Season the screen fades to black, your new Premier car waits under a cover on a dark stage, then the lights bang on as the cover is pulled off and the camera looks round the car in your colors.', 'Premier Intro Preview, at the bottom of the menu, opens the Challenger sample at the end of its season in the top three, ready for Begin Off-Season.']],
  ['Version 1.0 Preview 18', ['A driver whose place in the standings would take them to another series than yours leaves the team at the end of the season. Their car stays with you.', 'Sponsor banners with no sponsor show your team name.']],
  ['Version 1.0 Preview 17', ['Every car that races leaves through its own bay door into its own hauler, and comes home the same way. With a teammate, both doors open and both cars load up.', 'Every car keeps its own bay. Switching to another car no longer moves it, and only the bays of cars that race open on race day.', 'Repair all cars is always on the Dashboard list.']],
  ['Version 1.0 Preview 16', ['On All-Out, every upgrade on your cars counts for three quarters of what it does on Pro, so a fully built car no longer makes All-Out easy.']],
  ['Version 1.0 Preview 15', ['Moving up to a new series no longer ends on a black screen. The shop comes up in the bigger building.', 'Each race gives its graphics memory back as it closes, so a full season no longer wears the shop down.', 'The shop can no longer stay stuck after a race: if the trip home is held up, the results come anyway, and a step that fails is passed over.', 'Every series reads The Stock Car Times.', 'Cars you bring up to a new series start it at full health. Their race record stays.']],
  ['Version 1.0 Preview 14', ['The finish no longer says Podium for second and third.', 'The finish facts wrap instead of running under the Next button, at every screen size.', 'Party results show a table of every driver\'s race (finish, start, places gained, wins, average and points) beside the cars, with each driver\'s place over their car. Back in the lobby, each tag keeps that place until the next race.', 'Career has Import Career, for a career you exported.', 'After a career race, Next fades to black, then the shop opens, the hauler ramp comes down and your car backs into its bay before both doors close.', 'Then the shop blurs and the result comes up as a card: your place, your race and your money on the left, the top 10 on the right with you under it if you finished further back.', 'Next opens the race news as a page of the series\' newspaper, with the finish photo and, further down, the interview.', 'Sponsor offers, owner\'s calls and the other steps after a race come up as cards over the shop too.']],
  ['Version 1.0 Preview 13', ['Fixed the career getting stuck on the closed shop door after a race.', 'On race day the camera stays still while your car drives into the hauler. The ramp is the hauler door: it flips up behind the car, then the shop door closes and the race fades in. The menus fade away when you press Go to Race.', 'Every confirm box, like Quit Race, now matches the preview.', 'In Party the race keeps going after the finish, so the winner can celebrate. Everyone presses Next, sees Waiting for everyone, and then all go to the results together.', 'Party results stand in the tunnel like Split Screen, with each driver\'s name, finish, start, wins, average and points over their car.', 'Party hosts can turn AI drivers off, so only the players race.', 'New Starting Position setting in Quick Race, Split Screen and Party: Random, Finish POS (where you finished last race; random the first time) or Specific, where you type a place.']],
  ['Version 1.0 Preview 12', ['In Split Screen, ticker tape only falls in the winner\'s half.', 'Customize Car in Split Screen fades to black and back, with no picture in between.', 'In the career, the finance office window is now a big framed photo of your series.', 'On race day your car drives up a ramp into a hauler waiting outside the shop. The hauler door comes down, then the shop door.']],
  ['Version 1.0 Preview 11', ['In Split Screen, Change Setup comes back to the results with a big Return to Race Menu button, and no Main Menu link.', 'The keys before the green flag no longer have boxes around them.', 'Split Screen halves mirror each other: each player\'s leaderboard and numbers on their own side, Pause on the middle line.', 'Split Screen has one progress meter in the bottom middle again, Player 1 on top and Player 2 underneath.']],
  ['Version 1.0 Preview 10', ['When you finish, only your place stays on screen. Second is silver, third is bronze and the rest are white.', 'Cars keep bumping after the finish instead of passing through each other.', 'When you win, the other cars slow down sooner, so you drive on alone while the camera turns round your car.', 'The ticker tape is your car\'s color, with every third piece your stripe color.', 'The new finish is in Split Screen and Party too.', 'Split Screen cars are no longer squashed, and each half has its own leaderboard.', 'Split Screen results are back in the tunnel, with each player\'s race over their car.', 'Split Screen setup has a Customize Car button over each car, which opens the career paint booth.', 'The menu pictures show the new track lights.', 'The field on the right of the race screen is gone.']],
  ['Version 1.0 Preview 9', ['Track lights stand behind the grandstands and rise above their roofs.', 'Challenger and Premier grandstands have lights under the roof and the suites that light up the seats at Dusk and Night.', 'The track looks like real asphalt, and the cars shine less.', 'A new finish: your place on a plate over the track, and a winner\'s celebration with ticker tape.', 'No more white flash after a race.']],
  ['Version 1.0 Preview 8', ['Pick Midday, Sunset, Dusk or Night for Quick Race, Split Screen and Party. Career races pick one at random.', 'New lighting for every time of day, with real reflections on the cars.', 'Light poles along the track come on for Dusk and Night.', 'Cars are a little bigger next to the track.', 'The start has five lights.', 'Pausing before the start stops the lights.', 'A new race screen to match the menus.']],
  ['Version 1.0 Preview 7', ['New rims for every series.', 'Headlights and taillights no longer sink into the body.', 'Windows have black frames.', 'More trim on the back of Grassroots and Challenger cars.']],
  ['Version 1.0 Preview 6', ['Premier cars take after the old Premier car, with a new nose.', 'Premier cars have a diffuser that sticks out under the back.', 'The driver\'s window is open, with the window net in it.', 'Grassroots and Challenger numbers are back in the middle of the door.', 'Grassroots and Challenger sponsors are on the hood only.', 'No more stripes or dark patches on the paint.']],
  ['Version 1.0 Preview 5', ['New cars for all three series.', 'Grassroots cars are boxier, with a tall spoiler and wedge taillights.', 'Challenger cars have steel wheels and their own nose and tail.', 'Premier cars keep their look with a cleaner body, a diffuser and new wheels.', 'Every car has a window net, a mirror and its sponsor on the sides and back.']],
  ['Version 1.0 Preview 4', ['Career has a tutorial again. It is offered when you start a new career, walks through every place in the shop and ends with a practice race.', 'Hall of Fame moved from the Trophy Room to the Career page, beside Continue, New Career and Sample Careers.', 'Multiplayer is now called Party.', 'Quick Race and Split Screen have a large switch between Race Settings and your car.', 'A driver you cannot hire yet shows a gray Hire button with a lock. A reputation they need shows on their card.', 'The schedule says Cash Earned instead of Won.', 'This list replaces the changelog.']],
  ['Version 1.0 Preview 3', ['A bigger Party garage where no parking spaces touch.', 'Cars no longer get stuck while dropping in.', 'Create Lobby and Join Lobby ask for your name and code one step at a time.', 'Race Settings is labeled, and Ready Up turns from gray to green.', 'Settings, Save and Leave are named, see-through buttons.']],
  ['Version 1.0 Preview 2', ['A bigger Settings button with its name, on every menu.', 'Preview builds are numbered.']],
  ['Version 1.0 Preview', ['A new main menu, Quick Race, Split Screen, a lobby where cars drop in, and Career in the 3D race shop.']],
];

// ── Hall of Fame ─────────────────────────────────────────
const fameWord = rep => rep >= 80 ? 'Legend' : rep >= 60 ? 'Respected' : rep >= 40 ? 'Known' : rep >= 20 ? 'Rookie' : 'Unknown';
function famePage() {
  let list = [];
  try { list = [...getHallOfFame()].reverse(); } catch {}
  const r = list[career.fame] || list[0];
  if (!r) return '<p class="block">No retired drivers yet.</p>';
  return `<div class="fame"><ul class="rows" aria-label="Retired drivers">${list.map((x, i) => row({act: 'fame', value: i, pressed: x === r, lead: icon('cup'), name: esc(x.driverName), small: esc(x.teamName), end: plural(x.wins, 'win')})).join('')}</ul>` +
    tiles([tile('Wins', r.wins), tile('Titles', r.titles), tile('Seasons', r.seasons)]) +
    ledger([['Last season', `Year ${r.year}, ${esc(r.series)}`], ['Reputation', `${fameWord(r.reputation)}, ${Math.round(r.reputation)}`], ['Cash', fmt$(r.money)], ['Trophies', r.trophies?.length ?? 0], r.sponsors && ['Earned from sponsors', fmt$(r.sponsors.totalEarned)]]) +
    (r.vehicles?.length ? title('Cars') + `<ul class="rows" aria-label="Cars">${r.vehicles.map(c => row({lead: carPlate(c), name: esc(c.name), small: plural(c.races, 'race'), end: plural(c.wins, 'win')})).join('')}</ul>` : '') + '</div>';
}

// ── Career ───────────────────────────────────────────────
async function openCareer(which) {
  racing = true;
  await darken(true);
  // The career brings its own 3D, and a slow computer has no room for both.
  closeStage();
  location.href = `/garage-test.html?preview&${which}`;
}

// A file from Export Career always holds real numbers. One changed by hand could hold money that is not a number,
// which would load, show $NaN and never come right again, so it is turned away. Names are cut to what the boxes allow.
function soundCareer(c) {
  const count = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12, maybe = v => v === undefined || count(v);
  const fits = (v, max) => typeof v === 'string' ? v.slice(0, max) : v;
  if (typeof c.teamName !== 'string' || !count(c.money) || !['playerSkill', 'reputation', 'currentSeries', 'titles'].every(k => maybe(c[k]))) return false;
  if (typeof c.season !== 'object' || !c.cars.every(car => car && typeof car === 'object' && !Array.isArray(car)
    && ['speed', 'handling', 'reliability', 'condition', 'lifetimeHealth', 'wins', 'races', 'totalPoints'].every(k => maybe(car[k])))) return false;
  c.teamName = fits(c.teamName, 40); c.driverName = fits(c.driverName, 30);
  for (const car of c.cars) { car.name = fits(car.name, 30); car.number = fits(car.number, 2); }
  return true;
}

// The first free save slot, or the one you choose to replace. Nothing if you would rather not.
async function saveSlot() {
  const meta = getSaveMeta(), free = meta.findIndex(m => !m);
  if (free >= 0) return free;
  const picked = await choose({title: 'Replace a career?', label: 'Career', list: meta.map((m, i) => [String(i), `${esc(m.teamName)}, Year ${m.year}`]), yes: 'Replace'});
  return picked === null ? null : +picked;
}

// A career exported from the game or the race shop, put into a save slot and opened.
async function importCareer(file) {
  const fail = text => { here.note = text; drawScreen(); $('[data-act=importPick]')?.focus(); };
  let data;
  try { data = JSON.parse(await file.text()); } catch { return fail('This file is not a Stock Car Empire career.'); }
  const loaded = data?.format === 'stock-car-empire-career' ? data.career : data;
  if (!loaded?.teamName || !Array.isArray(loaded.cars) || !loaded.season || !soundCareer(loaded)) return fail('This file is not a Stock Car Empire career.');
  const slot = await saveSlot();
  if (slot === null) return;
  const before = localStorage.getItem(SLOT_PREFIX + slot);
  try { localStorage.setItem(SLOT_PREFIX + slot, JSON.stringify(loaded)); } catch { return fail('Could not save. Check that the browser has room and try again.'); }
  // The game's own loader checks the career and brings an older one up to date; then it is saved properly.
  if (!loadFromSlot(slot) || !saveToSlot(slot)) {
    if (before === null) localStorage.removeItem(SLOT_PREFIX + slot); else localStorage.setItem(SLOT_PREFIX + slot, before);
    currentSlot = null;
    return fail('This career could not be loaded.');
  }
  here.note = '';
  openCareer(`slot=${slot}`);
}
$('#screen').addEventListener('change', e => { const file = e.target.id === 'careerFile' && e.target.files?.[0]; if (file) importCareer(file); });

async function foundCareer() {
  const blank = [['team', 'Enter a team name.'], ['driver', 'Enter a driver name.'], ['car', 'Name your first car.']].find(([id]) => !career[id].trim());
  if (blank) { here.note = blank[1]; drawScreen(); return $(`#${blank[0]}`).focus(); }
  const slot = await saveSlot();
  if (slot === null) return;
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
  if (here.at === 'menu') fetchLater([THREE_URL, ...modelsOf(rules, [rides[0]]), ...CAR_SCRIPTS, ...STAGE_SCRIPTS]);
});
