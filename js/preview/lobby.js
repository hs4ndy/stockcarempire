// The multiplayer lobby. The game's own network code (js/lan.js) does all the work;
// the functions it calls to draw its screens are replaced here, so cars stand in the tunnel instead.
const lobby = {page: 'door', name: '', code: '', nameNote: '', codeNote: '', status: '', busy: false, draft: null, car: null};
var carStudio = null;   // js/lan.js holds a race back while this is set

const myProfile = () => lanLoadProfile();
// Your first car gets its own paint, so a new lobby is not a row of red cars.
if (!localStorage.getItem(LAN_PROFILE_KEY)) { lobby.fresh = true; lanSaveProfile({car: {...BLANK_CAR, number: String(randInt(2, 99)), color: pick(PAINT_COLORS)}}); }
// Until you have painted it yourself, it also steps aside for anyone already wearing that color.
function freshPaint() {
  if (!lobby.fresh || lan.racing) return;
  lobby.fresh = false;
  const worn = lan.players.filter(p => p.id !== lan.selfId).map(p => p.car.color), free = PAINT_COLORS.filter(c => !worn.includes(c));
  if (lanIsHost() || !worn.includes(lan.car.color) || !free.length) return;
  lan.studioCar = {...lan.car, color: pick(free)};
  lanStudioSaved();
}
// What the shared race and car pages change while you are here: a copy, until you press Save.
function lobbyDraft() { return lobby.draft || (typeof lan !== 'undefined' && lan ? lan.settings : typeof lanLoadProfile === 'function' ? myProfile().settings : rules); }
function lobbyCar() { return lobby.car; }

// ── Where everyone parks ─────────────────────────────────
// You are in front on your own screen. Everyone else keeps the same order around you.
const lineUp = () => [...lan.players].sort((a, b) => (b.id === lan.selfId) - (a.id === lan.selfId));
const lightOf8 = p => p.id === lan.hostId || !p.ready ? 'on' : 'ready';
// Closer for a few cars, further back as the lobby fills.
function lobbyView(n) {
  const [back, up, at] = n < 2 ? [10.2, 1.75, .6] : n < 4 ? [10.6, 1.9, .1] : n < 6 ? [12.3, 2.25, -1] : [13.2, 2.5, -2];
  return {eye: [n < 2 ? -1.5 : 0, up, back], at: [0, .78, at], fov: narrow.matches ? 34 : 36, shift: 0};
}

PLANS.online = () => {
  if (!lan) {
    // Your own car, with seven places waiting.
    const car = lobby.car || myProfile().car;
    return {set: myProfile().settings, cars: [{id: 'me', car, spot: GRID[0]}], boxes: GRID.map((spot, i) => ({spot, light: i ? 'open' : 'on'})), hold: -1, view: {eye: [-3.4, 1.9, 10.6], at: [.1, .72, .4], fov: 36, shift: .17}};
  }
  const who = lineUp(), painting = lobby.page === 'car', setting = lobby.page === 'rules';
  return {set: lobbyDraft(), hold: painting ? 0 : -1, boxes: GRID.map((spot, i) => ({spot, light: who[i] ? lightOf8(who[i]) : 'open'})),
    cars: who.map((p, i) => ({id: p.id, car: p.id === lan.selfId && lobby.car ? lobby.car : p.car, spot: GRID[i], light: lightOf8(p)})),
    view: painting ? PAINT : setting ? {...lobbyView(who.length), shift: .17} : lobbyView(who.length)};
};

NAMES.online = () => !lan || lobby.page !== 'lobby' ? [] : lineUp().map(p => {
  const me = p.id === lan.selfId, host = p.id === lan.hostId, ready = p.ready && !host && !lan.racing, racingNow = lanRacerIds().includes(p.id);
  return {id: p.id, tone: `${me ? 'you' : ''}${ready ? ' ready' : ''}`, html: `<b>${esc(p.name)}</b>${[me && 'You', host && 'Host', racingNow && 'Racing'].filter(Boolean).map(t => `<span>${t}</span>`).join('')}${ready ? `${icon('check')}<span class="sr">Ready</span>` : ''}`};
});

// ── Screens ──────────────────────────────────────────────
const field = (id, label, value, note, more) => `<label class="field"><span>${label}</span><input id="${id}" data-key="${id}" type="text" autocomplete="off" spellcheck="false" value="${esc(value)}" aria-invalid="${!!note}" ${more}${lobby.busy ? ' disabled' : ''}></label><p class="note" role="alert">${esc(note)}</p>`;

SCREENS.online = () => {
  if (!lan) return {panel: `${backHome()}${pageTitle('Multiplayer')}
    <form class="door" data-form="create">${field('who', 'Your name', lobby.name || myProfile().name, lobby.nameNote, `maxlength="${LAN_NAME_MAX}"`)}<button type="submit" class="pill go" data-key="create"${lobby.busy ? ' disabled' : ''}>Create Lobby</button></form>
    <form class="door join" data-form="join">${field('code', 'Lobby code', lobby.code, lobby.codeNote, 'maxlength="5" autocapitalize="characters" class="number"')}<button type="submit" class="pill go calm" data-key="join"${lobby.busy ? ' disabled' : ''}>Join Lobby</button></form>
    ${lobby.status ? `<p class="status" role="status">${esc(lobby.status)}${lobby.busy ? '<button type="button" data-act="stopJoin" data-key="stop">Cancel</button>' : ''}</p>` : ''}`};
  const saver = act => `<div class="acts">${pill(act, 'Save')}${pill('closeDrawer', 'Cancel', {calm: true})}</div>`;
  if (lobby.page === 'rules') return {room: 'drawer', panel: `${pageTitle('Race Settings')}${racePage(lobbyDraft())}${saver('saveRules')}`};
  if (lobby.page === 'car') return {room: 'drawer', panel: `${pageTitle('Your Car')}${carPage(lobby.car, lan.settings)}${noteLine()}${saver('saveCar')}`};
  return {room: 'lobby', panel: lobbyPanel(), start: lobbyStart()};
};

// The code at the top left, and your own two buttons at the bottom left.
const lobbyPanel = () => `<header class="code-plate"><h1><span>Lobby code</span><b aria-label="${[...lan.code].join(' ')}">${lan.code}</b></h1><button type="button" class="pill calm small" data-act="copyCode" data-key="copy">${lobby.copied ? `${icon('check')}Copied` : `${icon('copy')}Copy`}</button><p>${lan.players.length} of ${LAN_MAX_DRIVERS}</p></header>
  <div class="mine">${pill('paintCar', 'Customize Car', {calm: true, off: lan.racing})}${pill('leave', 'Leave', {calm: true})}</div>`;

// The next race, with the one button that matters right under it.
function lobbyStart() {
  const guests = lan.players.filter(p => p.id !== lan.hostId), ready = guests.filter(p => p.ready).length, all = ready === guests.length, host = lanIsHost(), me = lanMe();
  const now = lanSettingsSummary(lan.settings), card = `<img src="assets/preview/series-${now.series.id}.webp" width="720" height="450" alt=""><span><b>${now.series.name}</b><small>${[now.difficulty, `${now.length} length`, now.wrecks === 'On' && 'Crashes', now.damage === 'On' && 'Damage'].filter(Boolean).join(', ')}</small></span>`;
  const word = lan.racing ? 'A race is running' : guests.length ? `${ready} of ${guests.length} ready` : '';
  return `${host ? `<button type="button" class="race-card" data-act="openRules" data-key="rules" aria-label="Change race settings. ${now.series.name}, ${now.difficulty}"${lan.racing ? ' disabled' : ''}>${card}${icon('settings')}</button>` : `<div class="race-card">${card}</div>`}
    ${word ? `<p class="ready-count"><span>${word}</span>${host && guests.length && !all && !lan.racing ? '<button type="button" data-act="force" data-key="force">Force Start</button>' : ''}</p>` : ''}
    ${host ? bigButton('startLobby', 'Start Race', {off: lan.racing || !all}) : bigButton('ready', me?.ready ? 'Not Ready' : 'Ready Up', {calm: me?.ready, off: lan.racing, pressed: !!me?.ready})}`;
}

// ── What the buttons do ──────────────────────────────────
function shut() { lobby.page = 'lobby'; lobby.draft = lobby.car = carStudio = null; here.note = ''; }
Object.assign(DO, {
  async copyCode() {
    try { await navigator.clipboard.writeText(lan.code); } catch { return toast(`Tell the other drivers to type ${lan.code}.`); }
    lobby.copied = true;
    say('Copied');
    drawScreen();
    setTimeout(() => { lobby.copied = false; if (lan && lobby.page === 'lobby' && !racing) drawScreen(); }, 2000);
  },
  leave() { lanLeaveLobby(); },
  ready() { lanToggleReady(); },
  startLobby() { lanStartRace(); },
  force() { lanForceStart(); },
  stopJoin() { lanCancelJoin(); },
  openRules() { lobby.page = 'rules'; lobby.draft = structuredClone(lan.settings); drawScreen(true); dressStage(); },
  saveRules() {
    const settings = lanCleanSettings(lobby.draft);
    shut();
    // Nobody is ready for a race they have not seen.
    if (JSON.stringify(settings) !== JSON.stringify(lan.settings)) { lanSaveProfile({settings}); lan.settings = settings; for (const p of lan.players) p.ready = false; }
    drawScreen(true);
    dressStage();
    lanBroadcastLobby();
  },
  paintCar() { lobby.page = 'car'; lobby.car = {...lan.car}; carStudio = {}; drawScreen(true); dressStage(); },
  saveCar() {
    lobby.fresh = false;
    if (!normalizeCarNumber($('#number').value)) { here.note = CAR_NUMBER_RULE; return drawScreen(); }
    if (lanNumberTaken(lobby.car.number, lan.selfId)) { here.note = LAN_NUMBER_TAKEN; return drawScreen(); }
    lan.studioCar = {...lobby.car};
    lanMe().car = lanCleanCar(lobby.car);
    shut();
    lanStudioSaved();
    drawScreen(true);
    dressStage();
  },
  closeDrawer() { shut(); drawScreen(true); dressStage(); },
});
function lobbyEscape() { if (lobby.page === 'lobby') lanLeaveLobby(); else DO.closeDrawer(); }

$('#screen').addEventListener('input', e => {
  if (e.target.id === 'who') { lobby.name = e.target.value; lobby.nameNote = ''; }
  if (e.target.id === 'code') { e.target.value = lobby.code = SCENet.normalizeCode(e.target.value).slice(0, 5); lobby.codeNote = ''; }
});

async function lobbySubmit(form) {
  const name = lanCleanName(lobby.name || myProfile().name), joining = form.dataset.form === 'join';
  lobby.nameNote = name ? '' : 'Enter a name.';
  lobby.codeNote = joining && name && !LAN_CODE_PATTERN.test(lobby.code) ? 'Lobby codes are 5 characters.' : '';
  if (lobby.nameNote || lobby.codeNote) { drawScreen(); return $(lobby.nameNote ? '#who' : '#code').focus(); }
  lanSaveProfile({name});
  if (joining) return lanJoin(lobby.code, name);
  lobby.busy = true;
  lobby.status = '';
  drawScreen();
  const open = await lanCreateLobby(name, myProfile().settings);
  lobby.busy = false;
  if (open) lanShowView('lobby'); else drawScreen();
}

// ── Where js/lan.js reports to ───────────────────────────
const careerArchiveEscape = esc, openCarStudio = () => DO.paintCar();
const showScreen = name => { if (name === 'intro') { const was = onTrack || racing; leaveTrack(); if (was) backFromTrack(); } };
function openIntroPanel() { shut(); if (here.at === 'online') { drawScreen(true); dressStage(); } }
function closeCarStudio() { if (lobby.page === 'car') shut(); }

function lanFieldError(id, message) { lobby[id.startsWith('lan-name') ? 'nameNote' : 'codeNote'] = message; drawScreen(); }
function lanSplashStatus(message, tone) { if (tone === 'error') { lobby.status = ''; lobby.codeNote = message; } else lobby.status = message; if (!lan && !racing) drawScreen(); }
function lanSetSplashBusy(busy) { lobby.busy = busy; if (!lan) drawScreen(); }
function lanSurface() { return $('#screen'); }
function lanCloseSurface() {
  shut();
  // The results box reopens if it is closed without an answer, so it is let go of first.
  const box = $('#moment');
  if (box.open) { box.onclick = box.oncancel = box.onclose = null; box.close(); }
  if ($('#box').open) $('#box').close();
}
function lanRenderLobby() { if (lan && !racing && !$('#moment').open) { lobby.status = lobby.code = ''; refresh(); freshPaint(); } }
function lanUpdateLobby() { if (lan && !racing) refresh(); }
function lanRefreshStatus() {}

// Someone came, left, changed car or got ready. An open drawer is left alone.
function refresh() { if (here.at !== 'online') return; if (lobby.page === 'lobby' || lobby.page === 'door') { lobby.page = 'lobby'; const fresh = document.body.dataset.at !== 'lobby'; drawScreen(fresh); } dressStage(); warmTrack(); }

// The race files come while you wait, so the start is quick for everyone.
function warmTrack() { if (warmTrack.series === lan.settings.fieldSize) return; warmTrack.series = lan.settings.fieldSize; loadTrack(SERIES.indexOf(lanSeries())).catch(() => { warmTrack.series = null; }); }

// In a race the game's own message box is used; everywhere else it is the preview's.
const trackDialog = gameDialog;
gameDialog = (message, initial, entry, labels = {}) => {
  if (onTrack) return trackDialog(message, initial, entry, labels);
  if ($('#box').open) $('#box').close();
  if (labels.notice) { openBox(`${heading(esc(labels.title))}<p>${esc(message)}</p>`); return Promise.resolve(true); }
  return sure({title: labels.title || labels.confirm, text: message, yes: labels.confirm});
};

// ── Racing together ──────────────────────────────────────
// Everyone pulls away, then the real race loads. The host waits for all of them before the lights.
const engineRace = launch3DRace;
launch3DRace = (config, done) => config.lan ? lobbyRace(config, done) : engineRace(config, done);
async function lobbyRace(config, done) {
  const session = lan, id = session.race?.id, still = () => lan === session && session.race?.id === id;
  const ready = loadTrack(SERIES.findIndex(s => s.id === config.seriesId));
  ready.catch(() => {});
  await pullAway();
  try { await ready; } catch (error) { console.warn(error); if (still()) { lanQuitRace(id); toast('The race could not load. Check your connection and try again.', 'error', 6000); } return; }
  if (!still()) return;
  closeStage();
  enterTrack();
  engineRace(config, done);
  frames(4).then(() => darken(false));
}

async function lanRenderResults() {
  const data = lan?.results, session = lan;
  if (!data) return lanShowView('lobby');
  const set = lanCleanSettings(data.settings), mine = data.results.find(r => r.h === lan.selfId), people = data.results.filter(r => r.h);
  const line = r => `<li class="${r.h === lan.selfId ? 'me' : r.h ? 'ours' : ''}"><span>${r.pos}</span><b>${esc(r.name)}</b><span>${r.dnf ? '<em>Out</em>' : ''}</span><span>#${esc(r.num)}</span></li>`;
  drawScreen();
  await ask({kind: 'wide result quick', over: esc(lanSeries(set).name), title: !mine ? 'Race Over' : mine.pos === 1 ? 'Race Winner' : `Finished ${place(mine.pos)}`, buttons: [['lobby', 'Back to Lobby']], out: 'lobby',
    body: `<div class="split"><div>${title('Drivers')}<ol class="finish" aria-label="Drivers">${people.map(line).join('')}</ol></div><div>${title('Top 10')}<ol class="finish" aria-label="Top 10">${data.results.slice(0, 10).map(line).join('')}</ol></div></div>`});
  if (lan !== session || lan?.race) return;
  lan.view = 'lobby';
  drawScreen();
  dressStage();
  await leaveMoment();
}
