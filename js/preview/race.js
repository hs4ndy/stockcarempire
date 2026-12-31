// Runs the game's own race inside a preview page, and puts the page back afterwards.
// The race engine and its styles are the real ones, loaded when they are first needed.
// The name shown on the menu and in the tab. Every new build of the preview counts up by one.
const PREVIEW_NAME = 'Version 1.0 Preview 70';
const TRACK_LOOKS = ['assets/preview/race/fonts.css', 'style.css', 'preview-race.css'];
// The time of day a race can be run at. Career races pick one at random.
const RACE_TIMES = [['midday', 'Midday'], ['sunset', 'Sunset'], ['dusk', 'Dusk'], ['night', 'Night']];
const raceTime = id => RACE_TIMES.some(([t]) => t === id) ? id : RACE_TIMES[0][0];
// A computer that has not picked its graphics starts on Low when it is a Chromebook or has little memory.
// Settings still changes it either way.
const slowComputer = /\bCrOS\b/.test(navigator.userAgent) || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 2;
const chosenGraphics = raceGraphicsPreset;
// Max is the preview's own (js/preview/max.js). It needs a picture in 16-bit light with smooth edges.
GRAPHICS_PRESETS.push('max');
const canMax = () => canMax.known ??= (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'), can = !!gl?.getExtension('EXT_color_buffer_float') || !!gl?.getExtension('EXT_color_buffer_half_float');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return can;
  } catch { return false; }
})();
raceGraphicsPreset = () => { try { if (localStorage.getItem('sce_graphics_preset')) return chosenGraphics(); } catch {} return slowComputer ? 'low' : chosenGraphics(); };

// The preview's own light copies (tools/pack_preview_race.py): pictures of the track surface and ground are only drawn on
// High graphics, so Low and Medium never download them.
const RACE_ART = 'assets/preview/race/', HOOD_LOGOS = RACE_ART + 'hood-logos.js';
const isMax = () => raceGraphicsPreset() === 'max';
// How crashes, contact and the camera feel, on any graphics (js/preview/reactive.js). In Party the host picks one for everyone.
const ownExperience = () => { try { return localStorage.getItem('sce_race_experience') === 'reactive' ? 'reactive' : 'standard'; } catch { return 'standard'; } };
const raceExperience = () => typeof lan !== 'undefined' && lan ? lan.settings.experience : ownExperience();
const trackScripts = (level, high = raceGraphicsPreset() === 'high' || isMax()) => [
  // Every maker's car of the series (js/preview/makers.js), put into the race by js/preview/cars.js.
  ...carFiles(level), `assets/track/${level ? '' : 'grassroots/'}track-model.js`, RACE_ART + (high ? `${level ? '' : 'grassroots-'}track-textures.js` : 'no-track-textures.js'),
  'assets/grandstands/grandstand-models.js', RACE_ART + 'environment-model.js', ...high ? [RACE_ART + 'environment-textures.js'] : [RACE_ART + 'seen.js', ...carFiles(level).map(src => src.replace('.js', '-far.js'))],
  'js/race3d.js', ...['graphics', 'world', 'cars', 'driving', 'ai', 'contact', 'cameras', 'hud', 'results', 'lan'].map(f => `js/race3d/${f}.js`), 'js/preview/cars.js', 'js/preview/track.js', 'js/preview/speed.js', 'js/preview/drivers.js', 'js/preview/field.js', 'js/preview/stands.js', 'js/preview/width.js', 'js/preview/rough.js', ...isMax() ? ['js/preview/max.js', 'js/preview/effects.js'] : [], ...raceExperience() === 'reactive' ? ['js/preview/reactive.js'] : [], 'js/dialogs.js',
];
let onTrack = false;

// The sponsor logos are one big file, used by the cars on show and in the race.
const loadLogoArt = () => load(HOOD_LOGOS).then(() => load('js/hood-logos.js'));
const loadLook = href => loads[href] ||= new Promise((done, fail) => document.head.append(Object.assign(document.createElement('link'), {rel: 'stylesheet', href, media: 'not all', className: 'track-look', onload: done, onerror: () => { loads[href] = null; fail(new Error(`Could not load ${href}`)); }})));
// Track files are big, so they start coming while you are still choosing.
const fetchTrack = level => { if (!fetchTrack[level]) { fetchTrack[level] = true; for (const href of [...trackScripts(level), HOOD_LOGOS, 'js/hood-logos.js']) if (!loads[href]) document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)})); } };
const loadTrack = level => load(THREE_URL).then(() => Promise.all([...TRACK_LOOKS.map(loadLook), ...trackScripts(level).map(src => load(src, true)), loadLogoArt()])).then(() => isMax() ? loadMaxSkies() : null);

// ── The dark between a page and the track ────────────────
const curtain = document.createElement('div');
curtain.id = 'curtain';
curtain.setAttribute('aria-hidden', 'true');
curtain.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#060708;opacity:0;pointer-events:none;';
document.body.append(curtain);
function darken(on, time = 320) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) time = 0;
  curtain.style.transition = `opacity ${time}ms`;
  void curtain.offsetWidth;
  curtain.style.opacity = on ? 1 : 0;
  return new Promise(done => setTimeout(done, time));
}

// ── The game's confirm boxes ─────────────────────────────
// The game asks in its own words under "Confirm Action". In the preview each box gets a plain title, and the
// question moves into the title where it fits. The look is in preview.css and preview-race.css.
const DIALOG_WORDS = [
  [/^Are you sure you want to quit this race/, 'Quit Race?', 'You will be classified last.', 'Quit Race', 'Keep Racing'],
  [/^End this race for everyone/, 'End Race?', 'Every driver goes back to the lobby.', 'End Race', 'Keep Racing'],
  [/^Leave this race/, 'Leave Race?', 'The AI takes over your car, and you go back to the lobby.', 'Leave Race', 'Keep Racing'],
  [/^Close this lobby/, 'Close Lobby?', 'Everyone in it will be disconnected.', 'Close Lobby', 'Stay'],
];
new MutationObserver(() => {
  const box = document.getElementById('game-dialog');
  if (!box || box.dataset.dressed) return;
  box.dataset.dressed = '1';
  const title = box.querySelector('h3'), text = box.querySelector('.modal-body p'), yes = box.querySelector('[type=submit]'), no = box.querySelector('#game-dialog-cancel');
  const words = text && DIALOG_WORDS.find(([match]) => match.test(text.textContent.trim()));
  if (words) {
    [, title.textContent, text.textContent] = words;
    if (yes && words[3]) yes.textContent = words[3];
    if (no && words[4]) no.textContent = words[4];
  } else if (title?.textContent === 'Confirm Action') title.textContent = 'Are you sure?';
}).observe(document.body, {childList: true});

// ── A race the browser takes the 3D away from ────────────
// A computer short of graphics memory can lose the race's 3D. It gets a few seconds to come back on its own; if it
// doesn't, the race is left the way Quit leaves it (in Party the AI takes your car), so the screen never stays dead.
// A Party host's race goes on unseen for the others, with the AI driving the host's car.
addEventListener('webglcontextlost', e => {
  const engine = window._r3d;
  if (!onTrack || !engine || engine._letGo || e.target !== engine.renderer?.domElement) return;
  console.warn('The race lost its 3D.');
  new Promise(done => { e.target.addEventListener('webglcontextrestored', () => done(true), {once: true}); setTimeout(done, 6000, false); })
    .then(back => { if (!back && window._r3d === engine && onTrack && !engine._letGo) raceLost(engine); });
}, true);
function raceLost(engine) {
  if (engine.lan?.role === 'host' && typeof backstage === 'function') {
    const car = engine.player, own = engine._updatePlayer;
    if (car && !car.finished && !car.dnf) {
      Object.assign(car, {isPlayer: false, lanHuman: false, lvx: 0, targetX: car.x, laneTimer: 0});
      engine._updatePlayer = function (dt) { if (this.player !== car) own.call(this, dt); };
    }
    return backstage();
  }
  const ask = window.gameConfirm;
  window.gameConfirm = async () => true;
  try { document.getElementById('r3d-quit')?.click(); } finally { setTimeout(() => { window.gameConfirm = ask; }); }
}

// ── Changing places ──────────────────────────────────────
function enterTrack() {
  if (onTrack) return;
  onTrack = true;
  document.body.insertAdjacentHTML('beforeend', '<div id="screen-game-race" class="screen"><div id="race-3d-container"></div></div>');
  swapLook();
  // The cars on show use these pictures in another color space, so the race draws its own.
  for (const picture of _r3dRoundelCache.values()) picture.dispose();
  _r3dRoundelCache.clear();
}

function leaveTrack() {
  if (!onTrack) return;
  onTrack = false;
  if (window._r3d) { try { window._r3d.destroy(); } catch {} window._r3d = null; }
  document.querySelector('#screen-game-race')?.remove();
  document.querySelector('#game-dialog-cancel')?.click();
  swapLook();
}

// The page's own sheets are set aside by their media, not switched off: a switched-off sheet loads again when it comes
// back, and until it has, the page after the race shows unstyled, white.
function swapLook() {
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    if (link.classList.contains('track-look')) { link.media = onTrack ? 'all' : 'not all'; continue; }
    link.dataset.media ??= link.media || 'all';
    link.media = onTrack ? 'not all' : link.dataset.media;
  }
  for (const part of document.body.children) {
    if (part === curtain || part.id === 'screen-game-race' || part.tagName === 'SCRIPT') continue;
    if (onTrack) part.style.setProperty('display', 'none', 'important'); else part.style.removeProperty('display');
  }
}

// A safety check: the page is never left with its own look switched off and nothing in its place.
setInterval(() => {
  if (onTrack && !document.getElementById('screen-game-race')) { onTrack = false; swapLook(); }
  else if (!onTrack && [...document.querySelectorAll('link[rel="stylesheet"]:not(.track-look)')].some(link => link.media === 'not all')) swapLook();
}, 2000);

const frames = count => new Promise(done => { const next = () => count-- > 0 ? requestAnimationFrame(next) : done(); next(); });
// Once a full-screen moment is open and done arriving, the dark over it can go.
async function settled(box, wait = 4000) {
  const until = performance.now() + wait;
  while (!box?.open && performance.now() < until) await frames(1);
  await frames(2);
  await Promise.all((box?.getAnimations?.() || []).map(a => a.finished.catch(() => {})));
}

// ── Winning ──────────────────────────────────────────────
// js/preview/win.js, in the dark between a race you won and what comes after it. Fetched while the race is run.
const WIN_FILES = ['js/preview/reveal.js', 'js/preview/win.js', 'assets/preview/trophies.js'];
const fetchWin = () => { for (const href of WIN_FILES) if (!loads[href]) document.head.append(Object.assign(document.createElement('link'), {rel: 'prefetch', as: 'script', href: fileAt(href)})); };
// words: who won and where, from a career. A career gets the picture for its newspaper back.
async function winMoment(look, level, {order, time}, words) {
  let show = null, photo = null;
  try {
    const slow = new Promise((_, fail) => setTimeout(() => fail(new Error('The win scene took too long to load.')), 15000)), font = document.fonts.load('800 200px "Archivo Wide"').catch(() => {});
    await Promise.race([Promise.all([loadTrack(level), ...WIN_FILES.map(src => load(src, true)), Promise.race([font, new Promise(done => setTimeout(done, 4000))])]), slow]);
    show = new Win({...look, classId: SERIES[level].carClass}, {still: stillness.matches, low: raceGraphicsPreset() === 'low', series: SERIES[level].id, time, board: (order || []).map(r => ({number: r.number})), ...words});
    await darken(false, 400);
    await show.done;
    await darken(true, 500);
    if (words) photo = show.photo();
  } catch (error) { console.warn(error); }
  show?.close();
  return photo;
}

// Drives one race. Resolves with the result, or nothing when you quit.
async function runTrack(config) {
  await darken(true);
  enterTrack();
  const time = config.timeOfDay || pick(RACE_TIMES)[0];
  return new Promise(done => {
    // Next fades the race to black; Quit leaves at once.
    // The race hands its graphics memory back at once rather than whenever the browser gets to it:
    // a season is 18 races, more than the number of 3D views a browser keeps.
    let canvas = null;
    const letGo = () => { try { (canvas.getContext('webgl2') || canvas.getContext('webgl'))?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} };
    const finish = async result => { await darken(true, result ? 420 : 0); leaveTrack(); letGo(); done(result); };
    launch3DRace({...config, timeOfDay: time, onQuit: () => finish(null)}, (position, order, photo, quit, facts = {}) => finish({position, order, photo, quit, facts, time}));
    canvas = document.getElementById('r3d-canvas');
    frames(4).then(() => darken(false));
  });
}
