// The multiplayer lobby. The game's own network code (js/lan.js) does all the work;
// the functions it calls to draw its screens are replaced here, so cars stand in the tunnel instead.
const lobby = {peek: new Set(), photo: null, page: 'door', step: '', name: null, code: '', nameNote: '', codeNote: '', status: '', busy: false, asking: null, refused: '', draft: null, car: null};
var carStudio = null;   // js/lan.js holds a race back while this is set
// The time of day travels with the other race settings, and every driver races at the same one.
const gameCleanSettings = lanCleanSettings, gameLaunchRace = lanLaunchRace;
// So do AI drivers (on or off), where the drivers start and the Race Experience, so every screen shows the same crashes.
lanCleanSettings = settings => ({...gameCleanSettings(settings), time: raceTime(settings?.time), ai: settings?.ai !== false, start: startOf(settings), experience: ['standard', 'reactive'].includes(settings?.experience) ? settings.experience : guesting() ? 'standard' : ownExperience(),
  // The host's track goes by difficulty (js/preview/width.js). A host on an older page does not say so.
  lanes: guesting() ? settings?.lanes === true : true});
const guesting = () => typeof lanJoining !== 'undefined' && !!lanJoining || typeof lan !== 'undefined' && lan?.role === 'guest';
let lobbyTime = RACE_TIMES[0][0];
// The grid is kept, so the results can say where each driver started.
lanLaunchRace = (field, settings, ...rest) => { lobbyTime = raceTime(settings?.time); lobby.field = field; return gameLaunchRace(field, settings, ...rest); };

// With AI off only the drivers race. Where they start follows the Starting Position setting; the AI fill the rest at random.
const partyRoom = set => set?.ai === false ? lan.players.length : Math.max(seriesOf(set).fieldSize, lan.players.length);
// Each driver's rims and maker go along with the rest of their car.
const gameCleanCar = lanCleanCar, ownParts = car => ({...rimsOf(car), maker: makerOf(car)});
lanCleanCar = car => ({...gameCleanCar(car), ...ownParts(car)});
const gameBuildField = lanBuildField;
lanBuildField = () => {
  const set = lan.settings, all = gameBuildField().map(e => e.h ? {...e, a: {...e.a, ...ownParts(lan.players.find(p => p.id === e.h)?.car)}} : e), entries = set.ai === false ? all.filter(e => e.h) : all, people = entries.filter(e => e.h);
  const slots = wishSlots(entries.length, startWishes(set, people.map(e => lan.results?.results.find(r => r.h === e.h)?.pos || null)));
  const free = lanShuffle([...entries.keys()].filter(s => !slots.includes(s)));
  entries.forEach(e => { const mine = slots[people.indexOf(e)]; e.s = mine ?? free.shift(); });
  return entries;
};

// Nobody waits for anyone. Next takes a driver straight back to the lobby; the results reach everyone as soon as every
// driver is home. The host's race runs on, out of sight, for as long as someone is still out there celebrating, and
// a driver who never presses Next is waited for a minute.
const gameMessage = lanMessage;
lanMessage = (from, type, data) => {
  if (type === 'photo' && from === lan.hostId) return photoCame(data);
  if (type === 'photo-please') return lanPlayer(from) && sendPhoto(from);
  if (lan.lost && from === lan.hostId) { if (type === 'welcome') return backIn(data); if (type === 'reject') return lanLobbyClosed(LAN_REJECTIONS[data?.reason] || 'The host could not add you again.'); }
  if (type !== 'race-next') return gameMessage(from, type, data);
  if (!lanIsHost() || !lanPlayer(from) || lan.race?.id !== data?.raceId) return;
  (lan.race.nexted ||= new Set()).add(from);
  lanBroadcastLobby();
  window._r3d?._lanCheckComplete();
};
// A driver back in the lobby is no longer racing, and gets no more of the race.
const gameRacers = lanRacerIds, gameRaceGuests = lanRaceGuests, home = id => lan?.race?.nexted?.has(id);
lanRacerIds = () => gameRacers().filter(id => !home(id));
lanRaceGuests = () => gameRaceGuests().filter(id => !home(id));
function allNext() {
  const race = lan?.race;
  if (!race) return true;
  if ([lan.selfId, ...lanRaceGuests()].every(id => race.nexted?.has(id))) return true;
  race.home ||= setTimeout(() => { if (lan?.race === race) { race.nexted = {has: () => true}; window._r3d?._lanCheckComplete(); } }, 60000);
  return false;
}

// A slow computer can take a while to reach the matchmaking networks and find the host, so a lobby not found in the
// first half minute is looked for a while longer before you are told.
const gameJoinFailed = lanJoinFailed;
lanJoinFailed = (message, reason) => {
  const joining = lanJoining, said = message;
  // A device that kept its address to itself may be why, along with a wrong code.
  if (!reason && joining && String(message).startsWith('Lobby ')) {
    // Heard from the lobby but never got through: the addresses, not the code. Never heard: the code, or the matchmaking.
    if (tries.heard && !tries.connected) message = `Found lobby ${joining.code}, but this device couldn't connect to it. Choose Allow for the microphone on every device in the lobby, then try again.`;
    else if (lobby.refused) message = `Lobby ${joining.code} could not be found. Check the code, allow the ${lobby.refused} from the icon in the address bar, then try again.`;
  }
  if (reason || !joining || joining.longer || !String(message).startsWith('Lobby ') && !String(message).startsWith('Found ')) return gameJoinFailed(message, reason);
  joining.longer = true;
  partyDoor.freshen();
  lanSplashStatus(tries.heard ? `Found lobby ${joining.code}. Still connecting…` : `Still looking for lobby ${joining.code}…`);
  joining.timer = setTimeout(() => { if (lanJoining === joining) lanJoinFailed(said, reason); }, 30000);
};

// ── A lobby that stays open ──────────────────────────────
// The lobby only changes when someone does something, so nothing is sent or drawn again on a timer.
lanHostPing = () => {};
// The host keeps it easy to find (js/preview/door.js), and a screen that stays on keeps the device from going to sleep.
const gameWire = lanWire;
lanWire = () => {
  gameWire();
  const session = lan;
  if (session.role === 'host') partyDoor.keep(() => racing);
  else session.off.push(session.link.on('device-join', ({deviceId}) => { if (lan === session && session.lost && deviceId === session.hostId) helloAgain(); }));
  stayAwake();
  keepAddress();
};
let awake = null;
async function stayAwake() {
  if (!lan || document.hidden || (awake && !awake.released)) return;
  try { awake = await navigator.wakeLock.request('screen'); if (!lan) awake.release(); } catch {}
}
document.addEventListener('visibilitychange', stayAwake);

// A driver whose connection drops gets the lobby back by itself, with the same car and stats.
const gameDeviceLeft = lanDeviceLeft, HOLD = 45000;
lanDeviceLeft = id => {
  const session = lan;
  if (lanIsHost() || id !== session.hostId || session.lost) return gameDeviceLeft(id);
  session.lost = {ask: setInterval(helloAgain, 3000), look: setTimeout(partyDoor.freshen, 5000), end: setTimeout(() => { if (lan === session) gameDeviceLeft(id); }, HOLD)};
  session.racing = false;
  if (session.race) { session.race = null; lanTearDownRace(); }
  refresh();
};
function helloAgain() { if (lan?.lost && lan.link.has(lan.hostId)) lan.link.send('hello', {v: LAN_PROTOCOL, game: LAN_GAME_VERSION, name: lan.name, car: lan.car}, lan.hostId); }
function foundHost(session) { const {ask, look, end} = session.lost || {}; clearInterval(ask); clearTimeout(look); clearTimeout(end); session.lost = null; }
function backIn(data) {
  foundHost(lan);
  lan.settings = lanCleanSettings(data.settings);
  lanApplyLobby(data.lobby);
  lanRenderLobby();
}

// A device that went away without a word still holds its name. The host checks it is there before turning someone away.
const gameHostHello = lanHostHello;
lanHostHello = (from, data) => {
  const session = lan, holder = !lanPlayer(from) && session.players.find(p => p.id !== session.selfId && lanSameName(p.name, data.name)), asked = session.asked ||= new Set();
  const admit = () => {
    const known = lanPlayer(from);
    gameHostHello(from, data);
    if (!known && lanPlayer(from)) sendPhoto(from);
  };
  if (!holder) return admit();
  if (asked.has(from)) return;
  asked.add(from);
  Promise.race([session.link.ping(holder.id).then(() => true), new Promise(done => setTimeout(done, 2500))]).catch(() => false).then(there => {
    asked.delete(from);
    if (lan !== session) return;
    if (!there && lanPlayer(holder.id)) lanRemovePlayer(holder.id);
    admit();
  });
};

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
// Your own car is the same one before, in and after a lobby, so it stays put while the others come and go.
const standId = p => p.id === lan.selfId ? 'me' : p.id;
const lightOf8 = p => p.id === lan.hostId || !p.ready ? 'on' : 'ready';
// Closer for a few cars, further back as the lobby fills.
function lobbyView(n) {
  const [back, up, at] = n < 2 ? [10.2, 1.75, .6] : n < 4 ? [12.2, 2.1, .1] : n < 6 ? [15.6, 2.7, -1.2] : [16.4, 3.1, -2.4];
  // A squarer screen sees wider, so the cars at the sides stay in view.
  const square = narrow.matches ? 1.3 : clamp(1.72 / (innerWidth / innerHeight), 1, 1.36);
  return {eye: [n < 2 ? -1.5 : 0, up, back], at: [0, .78, at], fov: 2 * Math.atan(Math.tan(Math.PI / 10) * (n < 2 ? 1 : square)) * 180 / Math.PI, shift: 0};
}
// Closer together than in the tunnel's own order, since the ticket takes the left side of the screen.
const PARKED = [[0, 3, -.20], [-3.75, .9, .12], [3.75, .9, -.28], [-7.2, -1.6, .20], [7.3, -1.7, -.32], [-2, -6.2, .06], [2, -6.2, -.20], [-7.7, -8, .26]];
// How much of the screen is right of the ticket, from 0 to 1, and a view that fits every car in it.
const openSpace = () => { const ticket = $('.ticket'); return ticket && !narrow.matches ? 1 - ticket.getBoundingClientRect().right / innerWidth : 1; };
function besideTicket(n) {
  const open = openSpace();
  if (open === 1) return lobbyView(n);
  // Where the camera stands and looks. It is centered on the cars that are here, and opens until the last fender fits.
  const [back, up, at, middle] = [[10.4, 1.75, .6, 0], [12, 2, .4, -1.5], [12.8, 2.3, .3, 0], [14.6, 2.8, -.3, -1.1], [15.6, 3.1, -.6, 0]][n - 1] || [17, 4.3, -1.6, 0];
  const reach = Math.max(...PARKED.slice(0, n).map(([x, z]) => (Math.abs(x - middle) + 1.75) / (back - z - 2)));
  return {eye: [n < 2 ? -1.5 : middle, up, back], at: [middle, .7, at], fov: 2 * Math.atan(Math.max(reach / (innerWidth / innerHeight) / open, Math.tan(Math.PI / 10) * .9)) * 180 / Math.PI, shift: (1 - open) / 2};
}

PLANS.online = () => {
  if (!lan) {
    // Your own car, with seven places waiting.
    const car = lobby.car || myProfile().car;
    return {set: myProfile().settings, cars: [{id: 'me', car, spot: GRID[0]}], boxes: GRID.map((spot, i) => ({spot, light: i ? 'open' : 'on'})), hold: -1, view: {eye: [-3.4, 1.9, 10.6], at: [.1, .72, .4], fov: 36, shift: .17}};
  }
  const who = lineUp(), painting = lobby.page === 'car', setting = lobby.page === 'rules';
  return {set: lobbyDraft(), hold: painting ? 0 : -1, boxes: PARKED.map((spot, i) => ({spot, light: who[i] ? lightOf8(who[i]) : 'open'})),
    cars: who.map((p, i) => ({id: standId(p), car: p.id === lan.selfId && lobby.car ? lobby.car : p.car, spot: PARKED[i], light: lightOf8(p)})),
    view: painting ? paintView() : setting ? {...lobbyView(who.length), shift: .17} : besideTicket(who.length)};
};

// Each driver's last place, in medal colors, on their tag until the next race.
const lastPlace = p => { const r = lobby.last?.[p.id]; return r ? `<i class="last ${r.medal}">${finishWord(r)}</i>` : ''; };
NAMES.online = () => !lan || lobby.page !== 'lobby' ? [] : lineUp().map(p => {
  const me = p.id === lan.selfId, host = p.id === lan.hostId, ready = p.ready && !host && !lan.racing, racingNow = lanRacerIds().includes(p.id);
  // A driver with races in this lobby has a name you can press for their stats, which stand over their car like Split Screen's. Pressing anywhere on them puts them away.
  const stats = !racingNow && statsOf(p.id), go = open => `<button type="button" class="peek" data-act="peek" data-value="${esc(p.id)}" data-key="peek-${esc(p.id)}" aria-expanded="${open}">`;
  if (stats && lobby.peek.has(p.id)) return {id: standId(p), tone: 'card', html: `${go(true)}<b>${esc(p.name)}</b></button>
    <dl class="race">${fact('Finish', stats.finish, `big ${stats.medal}`)}${fact('Start', stats.start)}</dl>
    <dl class="season">${fact('Wins', stats.wins)}${fact('Average', stats.average)}${fact('Points', stats.points)}</dl>`};
  const tag = `${racingNow ? '' : lastPlace(p)}<b>${esc(p.name)}</b>${[me && 'You', host && 'Host', racingNow && 'Racing'].filter(Boolean).map(t => `<span>${t}</span>`).join('')}${ready ? `${icon('check')}<span class="sr">Ready</span>` : ''}`;
  return {id: standId(p), tone: `${me ? 'you' : ''}${ready ? ' ready' : ''}${stats ? ' pressable' : ''}`, html: stats ? `${go(false)}${tag}</button>` : tag};
});
// One driver's last race in this lobby, and their wins, average and points across it.
function statsOf(id) {
  const t = lan?.book?.[id];
  if (!t?.places.length) return null;
  const r = lobby.last?.[id];
  return {finish: r ? finishWord(r) : '&ndash;', medal: r?.medal || '', start: r?.from ? place(r.from) : '&ndash;', wins: t.wins, points: t.points,
    average: (t.places.reduce((a, b) => a + b, 0) / t.places.length).toFixed(1).replace('.0', '')};
}

// ── Screens ──────────────────────────────────────────────
const field = (id, label, value, note, more) => `<label class="field"><span>${label}</span><input id="${id}" data-key="${id}" type="text" autocomplete="off" spellcheck="false" value="${esc(value)}" aria-invalid="${!!note}" ${more}${lobby.busy ? ' disabled' : ''}></label><p class="note" role="alert">${esc(note)}</p>`;

SCREENS.online = () => {
  if (!lan) return {panel: `${backHome()}${pageTitle('Party')}<div class="door">${pill('createLobby', 'Create Lobby')}${pill('joinLobby', 'Join Lobby', {calm: true})}</div>`};
  const saver = act => `<div class="acts">${pill(act, 'Save')}${pill('closeDrawer', 'Cancel', {calm: true})}</div>`;
  if (lobby.page === 'rules') return {room: 'drawer', panel: `${pageTitle('Race Settings')}${racePage(lobbyDraft())}${saver('saveRules')}`};
  if (lobby.page === 'car') return {room: 'drawer', panel: `${pageTitle('Your Car')}${carPage(lobby.car, lan.settings)}${noteLine()}${saver('saveCar')}`};
  return {room: 'lobby', panel: ticket()};
};

// The lobby is a race ticket on the left: the code to share on its stub, then the race, every driver's number and the
// button that starts it. The cars have the rest of the screen.
function ticket() {
  const guests = lan.players.filter(p => p.id !== lan.hostId), ready = guests.filter(p => p.ready).length, all = ready === guests.length, host = lanIsHost(), me = lanMe();
  const set = lan.settings, now = lanSettingsSummary(set), {mode, pos} = startOf(set), off = lan.racing || !!lan.lost;
  const facts = [['Difficulty', now.difficulty], ['Length', now.length], ['Time', RACE_TIMES.find(([id]) => id === raceTime(set.time))[1]], ['Crashes', now.wrecks], ['Damage', now.damage], ['Experience', set.experience === 'reactive' ? 'Reactive' : 'Standard'],
    set.ai === false && ['AI Drivers', 'Off'], mode !== 'random' && ['Start', mode === 'pos' ? place(+pos) : 'Finish POS']].filter(Boolean);
  const word = lan.lost ? 'Reconnecting&hellip;' : lan.racing ? 'A race is running' : guests.length ? `${ready} of ${guests.length} ready` : '';
  return `<div class="ticket"><header class="stub"><div><button type="button" class="back" data-act="leave" data-key="leave">${icon('back')}Leave</button></div>
      <div class="code"><h1>Lobby code</h1><button type="button" class="copy" data-act="copyCode" data-key="copy">${lobby.copied ? `${icon('check')}Copied` : `${icon('copy')}Copy`}</button><p aria-label="${[...lan.code].join(' ')}">${[...lan.code].map(c => `<b>${c}</b>`).join('')}</p></div></header>
    <div class="body"><section class="event" aria-label="Next race"><img src="assets/preview/series-${now.series.id}.webp" width="720" height="450" alt=""><h2>${now.series.name}</h2></section>
    <dl>${facts.map(([label, value]) => fact(label, value)).join('')}</dl>
    <div class="mine">${host ? pill('openRules', 'Race Settings', {calm: true, off}) : ''}${pill('paintCar', 'Customize Car', {calm: true, off})}</div>
    ${numberPlates()}
    ${word ? `<p class="ready-count" role="status"><span>${word}</span>${host && guests.length && !all && !lan.racing ? '<button type="button" data-act="force" data-key="force">Force Start</button>' : ''}</p>` : ''}
    ${host ? bigButton('startLobby', 'Start Race', {off: off || !all}) : `<button type="button" class="pill go ready-up${me?.ready ? ' on' : ''}" data-act="ready" data-key="ready"${off ? ' disabled' : ''}>${me?.ready ? `${icon('check')}Ready` : 'Ready Up'}</button>`}</div></div>`;
}
// A place for each of the eight drivers, outlined like the boxes the cars stand in: a number in its car's own colors,
// green once its driver is ready.
function numberPlates() {
  const was = lobby.plates || {}, who = lineUp(), light = p => lan.racing ? 'on' : lightOf8(p);
  lobby.plates = Object.fromEntries(who.map(p => [p.id, light(p)]));
  return `<ol class="plates" aria-label="${who.length} of ${LAN_MAX_DRIVERS} drivers">${Array.from({length: LAN_MAX_DRIVERS}, (_, i) => {
    const p = who[i];
    if (!p) return '<li></li>';
    const lit = light(p) === 'ready', fresh = !was[p.id] ? ' new' : lit && was[p.id] !== 'ready' ? ' lit' : '';
    const {color, numberColor = '#f2f3e9'} = p.car, ink = contrast(color, numberColor) < 1.6 ? inkOn(color) : numberColor;
    return `<li class="${lit ? 'ready' : 'on'}${fresh}" style="--car:${esc(color)};--ink:${esc(ink)}"><b aria-hidden="true">${esc(p.car.number)}</b><span class="sr">${esc(p.name)}${lit ? ', ready' : ''}</span>${lit ? icon('check') : ''}</li>`;
  }).join('')}</ol>`;
}

// ── What the buttons do ──────────────────────────────────
// New settings for the next race, from the host. Nobody is ready for a race they have not seen.
function useRules(settings) {
  if (JSON.stringify(settings) === JSON.stringify(lan.settings)) return;
  lanSaveProfile({settings});
  lan.settings = settings;
  for (const p of lan.players) p.ready = false;
}
// The Race Experience is the same for the whole lobby: the host's pick, here or in Race Settings, and never during a race.
const canPickExperience = () => lanIsHost() && !lan.racing;
function pickExperience(experience) {
  if (!canPickExperience()) return;
  if (lobby.draft) lobby.draft.experience = experience;
  useRules(lanCleanSettings({...lan.settings, experience}));
  drawScreen();
  lanBroadcastLobby();
}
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
  // The other cars' sponsors come from a file that may still be on its way.
  startLobby() { loadLogoArt().then(() => { if (lan) lanStartRace(); }, () => toast('The race could not load. Check your connection and try again.', 'error', 6000)); },
  force() { lanForceStart(); },
  createLobby() { askFor('create'); },
  joinLobby() { askFor('code'); },
  openRules() { lobby.page = 'rules'; lobby.draft = structuredClone(lan.settings); drawScreen(true); dressStage(); },
  saveRules() {
    if (startBad(lobby.draft)) { startShown = true; drawScreen(); return $('#startAt')?.focus(); }
    const settings = lanCleanSettings(lobby.draft);
    shut();
    useRules(settings);
    drawScreen(true);
    dressStage();
    lanBroadcastLobby();
  },
  paintCar() { lobby.page = 'car'; paintAt = 'paint'; lobby.car = {...lan.car}; carStudio = {}; drawScreen(true); dressStage(); },
  saveCar() {
    lobby.fresh = false;
    if ($('#number') && !normalizeCarNumber($('#number').value)) { here.note = CAR_NUMBER_RULE; return drawScreen(); }
    if (lanNumberTaken(lobby.car.number, lan.selfId)) { paintAt = 'paint'; here.note = LAN_NUMBER_TAKEN; return drawScreen(); }
    lan.studioCar = {...lobby.car};
    lanMe().car = lanCleanCar(lobby.car);
    shut();
    lanStudioSaved();
    drawScreen(true);
    dressStage();
  },
  closeDrawer() { shut(); drawScreen(true); dressStage(); },
  peek(id) {
    if (!lobby.peek.delete(id)) lobby.peek.add(id);
    drawNames();
    // Stats that open over another driver's stats put those away.
    const card = who => $(`#names .card [data-value="${CSS.escape(who)}"]`)?.closest('li').getBoundingClientRect(), mine = card(id);
    const under = mine ? [...lobby.peek].filter(who => { const other = who !== id && card(who); return other && other.left < mine.right && mine.left < other.right && other.top < mine.bottom && mine.top < other.bottom; }) : [];
    if (under.length) { under.forEach(who => lobby.peek.delete(who)); drawNames(); }
    $(`#names [data-key="peek-${CSS.escape(id)}"]`)?.focus({preventScroll: true});
  },
});
function lobbyEscape() { if (lobby.page === 'lobby') lanLeaveLobby(); else DO.closeDrawer(); }

// ── Creating and joining ─────────────────────────────────
// One question at a time, in a box over the page: your name to create; the code, then your name, to join.
const ASKS = {
  create: {name: 'Create Lobby', yes: 'Create', no: 'Cancel'},
  code: {name: 'Join Lobby', yes: 'Continue', no: 'Cancel'},
  name: {name: 'Join Lobby', yes: 'Join', no: 'Back'},
};
function askFor(step) { Object.assign(lobby, {step, nameNote: '', codeNote: '', status: ''}); drawAsk(); }
function drawAsk() {
  const box = $('#box'), ask = ASKS[lobby.step], {busy, status} = lobby;
  if (!ask || lan) return;
  const held = box.open && document.activeElement?.id, code = lobby.step === 'code';
  openBox(`<form class="asking" autocomplete="off" novalidate>${heading(ask.name)}
    ${code ? field('code', 'Lobby code', lobby.code, lobby.codeNote, 'maxlength="5" autocapitalize="characters" class="number"') : field('who', 'Your name', lobby.name ?? myProfile().name, lobby.nameNote, `maxlength="${LAN_NAME_MAX}"`)}
    ${status ? `<p class="status" role="status">${esc(status)}</p>` : ''}
    <div class="answers"><button type="submit" class="pill"${busy ? ' disabled' : ''}>${ask.yes}</button><button type="button" class="pill calm" data-no${busy && !lobby.asking && lobby.step === 'create' ? ' disabled' : ''}>${busy ? 'Cancel' : ask.no}</button></div></form>`, {shut: ''});
  const input = box.querySelector('input:not(:disabled)'), to = (held && document.getElementById(held)) || input;
  if (to && !to.disabled) { to.focus(); if (to === input) input.setSelectionRange(input.value.length, input.value.length); } else box.querySelector('[data-no]').focus();
}
function closeAsk() { if (!lobby.step) return; lobby.step = ''; if ($('#box').open) $('#box').close(); }

$('#box').addEventListener('input', e => {
  const note = e.target.closest('.asking')?.querySelector('.note');
  if (!note) return;
  if (e.target.id === 'who') { lobby.name = e.target.value; lobby.nameNote = ''; }
  if (e.target.id === 'code') { e.target.value = lobby.code = SCENet.normalizeCode(e.target.value).slice(0, 5); lobby.codeNote = ''; }
  note.textContent = '';
  e.target.setAttribute('aria-invalid', 'false');
});
$('#box').addEventListener('submit', e => { if (e.target.matches('.asking')) { e.preventDefault(); answer(); } });
$('#box').addEventListener('click', e => {
  if (!lobby.step || !e.target.closest('[data-no]')) return;
  if (lobby.busy) stopJoin(); else if (lobby.step === 'name') askFor('code'); else closeAsk();
});
$('#box').addEventListener('cancel', e => { if (lobby.step === 'create' && lobby.busy && !lobby.asking) e.preventDefault(); });
// Escape shuts the box and stops looking for the lobby.
$('#box').addEventListener('close', () => {
  if (!lobby.step || $('#box').open) return;
  const was = lobby.step;
  lobby.step = '';
  if (lobby.busy && (lobby.asking || was === 'name')) stopJoin();
  $(`#screen [data-act="${was === 'create' ? 'createLobby' : 'joinLobby'}"]`)?.focus();
});

function stopJoin() { lobby.asking = null; lanCancelJoin(); }

// Chrome hides a device's address on the Wi-Fi behind a made-up name, which many school networks can't look up. A site
// allowed to use the microphone or camera gets the real one, and only for connections made after that, so every device
// is asked before it connects. Nothing is recorded: the microphone is let go of at once.
// Every connection attempt is watched, so a lobby that can't be joined can say whether it was found at all.
const RealConnection = window.RTCPeerConnection, tries = {heard: 0, connected: 0};
if (RealConnection) window.RTCPeerConnection = class extends RealConnection {
  constructor(...setup) {
    super(...setup);
    this.addEventListener('connectionstatechange', () => { if (this.connectionState === 'connected') tries.connected++; });
  }
  setRemoteDescription(...answer) { tries.heard++; return super.setRemoteDescription(...answer); }
};
// Whether Chrome is hiding this device's address right now: a connection to nobody shows what it would give out.
async function addressHidden() {
  if (!RealConnection) return false;
  const test = new RealConnection({iceServers: []}), seen = [];
  try {
    test.createDataChannel('look');
    const gathered = new Promise(done => { test.onicecandidate = e => e.candidate ? seen.push(e.candidate.candidate.split(' ')[4] || '') : done(); setTimeout(done, 2000); });
    await test.setLocalDescription(await test.createOffer());
    await gathered;
    return seen.length > 0 && seen.every(address => address.endsWith('.local'));
  } catch { return false; } finally { test.close(); }
}
async function grabMedia() {
  for (const want of [{audio: true}, {video: true}]) {
    try { (await navigator.mediaDevices.getUserMedia(want)).getTracks().forEach(track => track.stop()); return true; }
    catch (error) { if (error?.name !== 'NotFoundError') return false; }
  }
  return false;
}
// "Allow this time" runs out after a while in the background, and the device hides its address again. While a lobby
// is open each device checks, and asks again before it is needed, so a player who joins later still gets in.
let keeping = null, watching = false;
async function checkAddress() {
  if (!lan || racing || document.hidden || addressAsk || checkAddress.busy) return;
  checkAddress.busy = true;
  try {
    // A device that chose Block was told when it opened the lobby; it isn't asked over and over.
    const states = await Promise.all(['microphone', 'camera'].map(name => navigator.permissions?.query({name}).then(status => status.state, () => '')));
    if (states.includes('denied') && !states.includes('granted')) return;
    if (!await addressHidden() || !lan) return;
    toast('Choose Allow for the microphone so new players can join.', 'info', 8000);
    await grabMedia();
  } finally { checkAddress.busy = false; }
}
function keepAddress() {
  clearInterval(keeping);
  keeping = setInterval(checkAddress, 30000);
  setTimeout(checkAddress, 2000);
  if (watching) return;
  watching = true;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAddress(); });
  for (const name of ['microphone', 'camera']) navigator.permissions?.query({name}).then(status => { status.addEventListener('change', checkAddress); }, () => {});
}

const mediaAllowed = async () => (await Promise.all(['microphone', 'camera'].map(async name => {
  try { return (await navigator.permissions.query({name})).state; } catch { return ''; }
}))).includes('granted');
let addressAsk = null;   // one question at a time, even after Cancel and another try
let askedFor = '';       // the microphone or camera, while the browser is asking for it
const realAddress = () => addressAsk ||= askAddress().finally(() => { addressAsk = null; askedFor = ''; });
const askLine = () => askedFor && `Choose Allow for the ${askedFor} so players can connect. It turns off right away.`;
async function askAddress() {
  lobby.refused = '';
  tries.heard = tries.connected = 0;
  if (await mediaAllowed() && !await addressHidden()) return;
  // A computer with no microphone is asked for its camera, which counts the same.
  for (const [word, want] of [['microphone', {audio: true}], ['camera', {video: true}]]) {
    if (!lobby.asking) return;
    askedFor = word;
    lobby.status = askLine();
    drawAsk();
    try { (await navigator.mediaDevices.getUserMedia(want)).getTracks().forEach(track => track.stop()); return; }
    catch (error) {
      if (error?.name === 'NotFoundError') continue;
      // One that is allowed but could not start still counts.
      if (error?.name === 'NotAllowedError' && !await mediaAllowed()) lobby.refused = word;
      return;
    }
  }
}

async function answer() {
  if (lobby.busy) return;
  if (lobby.step === 'code') {
    if (LAN_CODE_PATTERN.test(lobby.code)) return askFor('name');
    lobby.codeNote = 'Lobby codes are 5 characters.';
    return drawAsk();
  }
  const name = lanCleanName(lobby.name ?? myProfile().name);
  if (!name) { lobby.nameNote = 'Enter a name.'; return drawAsk(); }
  lanSaveProfile({name});
  const asking = lobby.asking = {};
  lobby.busy = true;
  lobby.status = askLine();
  drawAsk();
  await realAddress();
  if (lobby.asking !== asking) return;
  lobby.asking = null;
  lobby.status = '';
  if (lobby.step === 'name') return lanJoin(lobby.code, name);
  drawAsk();
  const open = await lanCreateLobby(name, myProfile().settings);
  lobby.busy = false;
  if (open) lanShowView('lobby'); else drawAsk();
}

// ── Where js/lan.js reports to ───────────────────────────
const careerArchiveEscape = esc, openCarStudio = () => DO.paintCar();
const showScreen = name => { if (name === 'intro') { const was = onTrack || racing; leaveTrack(); scene?.stop('launch', true); if (was) backFromTrack(); } };
function openIntroPanel() { shut(); if (here.at === 'online') { drawScreen(true); dressStage(); } }
function closeCarStudio() { if (lobby.page === 'car') shut(); }

function lanFieldError(id, message) { const name = id.startsWith('lan-name'); lobby[name ? 'nameNote' : 'codeNote'] = message; if (lobby.step && message) lobby.step = name ? 'name' : 'code'; drawAsk(); }
// A lobby that could not be joined sends you back to the code, with the reason under it.
function lanSplashStatus(message, tone) {
  const bad = tone === 'error';
  lobby.status = bad ? '' : message;
  if (bad) { lobby.codeNote = message; if (lobby.step) lobby.step = 'code'; else toast(message, 'error', 6000); }
  drawAsk();
}
function lanSetSplashBusy(busy) { lobby.busy = busy; drawAsk(); }
function lanSurface() { return $('#screen'); }
function lanCloseSurface() {
  shut();
  // The results box reopens if it is closed without an answer, so it is let go of first.
  const box = $('#moment');
  if (box.open) { box.onclick = box.oncancel = box.onclose = null; box.close(); }
  if ($('#box').open) $('#box').close();
}
function lanRenderLobby() { if (lan && !racing && !$('#moment').open) { closeAsk(); lobby.status = lobby.code = ''; refresh(); freshPaint(); } }
function lanUpdateLobby() { if (lan && !racing) refresh(); }
function lanRefreshStatus() {}

// Someone came, left, changed car or got ready. An open drawer is left alone.
function refresh() { if (here.at !== 'online') return; if (lobby.page === 'lobby' || lobby.page === 'door') { lobby.page = 'lobby'; const fresh = document.body.dataset.at !== 'lobby'; drawScreen(fresh); } dressStage(); warmTrack(); redrawSettings(); }
// Settings may be open on a guest's screen while the host changes the Race Experience.
function redrawSettings() { const shown = $('#box').open && $('#box [data-act="experience"][aria-pressed="true"]'); if (shown && shown.dataset.value !== raceExperience()) openSettings('display'); }

// The race files come while you wait, so the start is quick for everyone.
// They are heavy to unpack, so they wait until nobody's car is moving.
function warmTrack() {
  clearTimeout(warmTrack.wait);
  warmTrack.wait = setTimeout(() => {
    if (!lan || racing || warmTrack.series === lan.settings.fieldSize) return;
    if (scene?.motions.size) return warmTrack();
    warmTrack.series = lan.settings.fieldSize;
    loadTrack(SERIES.indexOf(lanSeries())).catch(() => { warmTrack.series = null; });
  }, 900);
}

// A lobby that ends takes its results with it, and one that ends while the cars pull away or the race loads brings the page back.
const gameEndSession = lanEndSession;
lanEndSession = notify => {
  const session = lan;
  if (session) { Object.assign(lobby, {last: null, field: null, photo: null}); lobby.peek.clear(); foundHost(session); partyDoor.stop(); clearInterval(keeping); awake?.release?.().catch(() => {}); }
  gameEndSession(notify);
  if (session && racing && !window._r3d) showScreen('intro');
};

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
  // Called off: showScreen already brought the page back, but the cars pulling away may have darkened it since.
  const calledOff = () => { if (!racing) darken(false); };
  if (!still()) return calledOff();
  try { await ready; } catch (error) { console.warn(error); if (still()) { lanQuitRace(id); toast('The race could not load. Check your connection and try again.', 'error', 6000); } return; }
  if (!still()) return calledOff();
  closeStage();
  // A race the host left unseen is gone by now; its empty place is cleared before the new one.
  if (!onTrack) document.querySelector('#screen-game-race')?.remove();
  enterTrack();
  // The engine can say it is ready while it is still being built, before the lights have anywhere to show.
  // Without this pause a host who loads last waits at the start forever.
  const {onReady, role} = config.lan;
  const onNext = async () => {
    if (!still()) return;
    await darken(true, 260);
    if (!still()) return;
    if (role !== 'host') {
      session.link.send('race-next', {raceId: id}, session.hostId);
      session.race = null;
      return lanTearDownRace();
    }
    backstage();
    (session.race.nexted ||= new Set()).add(session.selfId);
    lanBroadcastLobby();
    window._r3d?._lanCheckComplete();
  };
  engineRace({...config, captureFinishPhoto: true, onPhoto: photo => { if (lan === session) lobby.photo = {id, canvas: photo.canvas}; }, timeOfDay: lobbyTime, lan: {...config.lan, onReady: engine => setTimeout(() => onReady(engine)), onNext, ...(role === 'host' ? {allNext, onHome} : {})}}, done);
  frames(4).then(() => darken(false));
}

// The host leaves a race others are still driving: the lobby comes back, and the race goes on unseen and undrawn,
// deaf to the keys, until the last driver is done with it.
function backstage() {
  const engine = window._r3d;
  if (!engine || !onTrack) return;
  engine.renderer.render = () => {};
  // The race goes on for the others, but draws nothing: its graphics memory goes back before the lobby is built,
  // so a Chromebook never holds two 3D views at once.
  engine._letGo = true;
  try { engine.renderer.forceContextLoss(); } catch {}
  document.removeEventListener('keydown', engine._kd);
  document.removeEventListener('keyup', engine._ku);
  const track = document.querySelector('#screen-game-race');
  onTrack = false;
  swapLook();
  if (track) track.style.display = 'none';
  lan.view = 'lobby';
  backFromTrack();
}
const gameTearDown = lanTearDownRace;
lanTearDownRace = () => { gameTearDown(); document.querySelector('#screen-game-race')?.remove(); if (lan) lan.view = 'lobby'; };

// Every driver is home: the host builds the results and sends them out at once.
function onHome(order) {
  const race = lan?.race, engine = window._r3d;
  if (!race || race.sent) return;
  race.sent = true;
  const results = order.map(r => {
    const entry = race.field.find(e => e.e === r.entrantId) || {}, car = engine?.cars?.find(c => c.entrantId === r.entrantId);
    return {pos: r.position, name: r.label, num: carNumberKey(r.number), color: entry.c || r.teamColor, numberColor: entry.a?.numberColor || '#f2f3e9', h: entry.h || null, left: !!entry.h && !car?.lanHuman, dnf: !!r.dnf};
  });
  const payload = {raceId: race.id, results, settings: lan.settings};
  for (const p of lan.players) if (p.id !== lan.selfId) lan.link.send('race-results', payload, p.id);
  tookResults(payload);
}
// The race is over for everyone: the host lets it go, and the lobby can start the next one.
lanHostComplete = order => {
  const race = lan?.race;
  if (!race || race.complete) return;
  race.complete = true;
  if (!race.sent) onHome(order);
  lan.race = null;
  lan.racing = false;
  lanTearDownRace();
  lanBroadcastLobby();
  refresh();
};
// A driver still out there keeps celebrating until they press Next; one already back sees the results on their tags.
lanGuestResults = data => {
  if (!lan) return;
  tookResults(data);
  if (lobby.photo?.id !== data.raceId) lan.link.send('photo-please', {}, lan.hostId);
  const engine = window._r3d;
  if (engine?.lan && lan.race?.id === data.raceId) engine._warn = () => {};
};
function tookResults(data) {
  lan.results = data;
  readResults();
  if (lobby.page === 'lobby' && !racing) refresh();
}

// ── The last finish, on the wall behind the cars ─────────
// Every driver's device takes its own photo as the winner crosses. The host sends theirs to anyone without one.
function sendPhoto(to) {
  const photo = lobby.photo;
  if (!photo || !lanIsHost()) return;
  lan.link.send('photo', {id: photo.id, src: photo.src ||= photo.canvas.toDataURL('image/jpeg', .72)}, to);
}
async function photoCame({id, src}) {
  const session = lan;
  if (lobby.photo?.id >= id || typeof src !== 'string' || !src.startsWith('data:image/jpeg;base64,') || src.length > 900000) return;
  const image = new Image(), canvas = document.createElement('canvas');
  image.src = src;
  try { await image.decode(); } catch { return; }
  if (lan !== session || lobby.photo?.id >= id) return;
  Object.assign(canvas, {width: image.naturalWidth, height: image.naturalHeight}).getContext('2d').drawImage(image, 0, 0);
  lobby.photo = {id, canvas};
  if (!racing) refresh();
}

// The results: each driver's place goes on their tag until the next race, and their wins, average and points across
// this lobby are behind their name.
function readResults() {
  const data = lan?.results;
  if (!data) return;
  const series = lanSeries(lanCleanSettings(data.settings)), book = lan.book ||= {};
  if (book.raceId !== data.raceId) {
    book.raceId = data.raceId;
    for (const r of data.results.filter(r => r.h)) {
      const t = book[r.h] ||= {wins: 0, places: [], points: 0};
      t.places.push(r.pos);
      if (r.pos === 1 && !r.dnf) t.wins++;
      t.points += r.dnf ? 0 : series.points[r.pos - 1] || 0;
    }
  }
  const start = h => { const e = lobby.field?.find(e => e.h === h); return e ? e.s + 1 : 0; };
  lobby.last = Object.fromEntries(data.results.filter(r => r.h).map(r => [r.h, {dnf: r.dnf, pos: r.pos, from: start(r.h), medal: r.dnf ? '' : MEDAL[r.pos - 1] || ''}]));
}
function lanRenderResults() { lanShowView('lobby'); }
const finishWord = r => r.dnf ? 'Out' : place(r.pos);
