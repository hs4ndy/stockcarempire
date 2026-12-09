// ============================================================
// STOCK CAR EMPIRE - Local Area Network multiplayer
// Splash (username, Create a Lobby, Join a Code), host race settings, the
// lobby (code, up to 8 drivers, Customize Car), race hand-off and results.
// The host's browser runs every race; guests send keys and draw snapshots.
// ============================================================

const LAN_MAX_DRIVERS = 8;
const LAN_PROTOCOL = 1;
const LAN_GAME_VERSION = 183;
const LAN_NAME_MAX = 16;
const LAN_JOIN_TIMEOUT = 30000;
const LAN_READY_TIMEOUT = 30000;
const LAN_RESULTS_DELAY = 2500;
const LAN_PROFILE_KEY = 'sce_lan_profile';
const LAN_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{5}$/;
const LAN_AI_COLORS = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#c0392b','#16a085','#8e44ad','#2980b9','#27ae60'];
const LAN_NUMBER_TAKEN = 'Your number is already used by someone in the lobby.';
const LAN_REJECTIONS = {
  full: `That lobby is full. It already has ${LAN_MAX_DRIVERS} drivers.`,
  name: 'Someone in that lobby already uses that username. Choose a different one.',
  'name-invalid': 'Enter a username before joining.',
  version: 'That lobby is running a different version of the game. Refresh the page on both devices, then try again.',
};

let lan = null;            // the active lobby session, or null
let lanJoining = null;     // {link, timer, code} while a join is in progress

// ─── Small helpers ───────────────────────────────────────────
const lanEsc = value => careerArchiveEscape(value);
const lanLoopback = () => new URLSearchParams(location.search).get('lan') === 'loopback';
function lanCleanName(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, LAN_NAME_MAX);
}
const lanSameName = (a, b) => lanCleanName(a).toLowerCase() === lanCleanName(b).toLowerCase();

function lanCleanCar(car = {}) {
  car = car && typeof car === 'object' ? car : {};
  const look = carAppearance(car);
  const sponsor = typeof car.hoodSponsorId === 'string' && sponsorCompany(car.hoodSponsorId) ? car.hoodSponsorId : '';
  return {
    number: normalizeCarNumber(car.number) || '1',
    color: /^#[0-9a-f]{6}$/i.test(car.color || '') ? car.color : '#e8001d',
    stripes: look.stripes, stripeColor: look.stripeColor, numberColor: look.numberColor, hoodSponsorId: sponsor,
  };
}

function lanCleanSettings(settings = {}) {
  settings = settings && typeof settings === 'object' ? settings : {};
  const series = SERIES.find(s => s.fieldSize === settings.fieldSize) || SERIES[0];
  return {
    fieldSize: series.fieldSize,
    difficulty: DIFFICULTIES.some(d => d.id === settings.difficulty) ? settings.difficulty : DEFAULT_DIFFICULTY,
    raceLength: raceLengthOption(settings.raceLength).id,
    rules: { crashes: settings.rules?.crashes !== false, damage: settings.rules?.damage !== false },
  };
}

function lanLoadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAN_PROFILE_KEY) || '{}') || {};
    return { name: lanCleanName(saved.name), car: lanCleanCar(saved.car), settings: lanCleanSettings(saved.settings) };
  } catch (_) {
    return { name: '', car: lanCleanCar(), settings: lanCleanSettings() };
  }
}

function lanSaveProfile(changes) {
  try { localStorage.setItem(LAN_PROFILE_KEY, JSON.stringify({ ...lanLoadProfile(), ...changes })); } catch (_) {}
}

function lanSeries(settings = lan?.settings) {
  return SERIES.find(s => s.fieldSize === settings?.fieldSize) || SERIES[0];
}

function lanSettingsSummary(settings) {
  const rules = raceFeatureRules(settings.difficulty, settings.rules);
  return {
    series: lanSeries(settings),
    difficulty: difficultyById(settings.difficulty).name,
    length: raceLengthOption(settings.raceLength).label,
    wrecks: rules.crashes ? 'On' : 'Off',
    damage: rules.damage ? 'On' : 'Off',
  };
}

function lanPlayer(id) { return lan?.players.find(p => p.id === id) || null; }
function lanMe() { return lanPlayer(lan?.selfId); }
const lanIsHost = () => lan?.role === 'host';

function lanNewDeviceId() { return SCENet.makeCode(10).toLowerCase(); }

// ─── Splash (inside the Multiplayer popup) ───────────────────
function lanFieldError(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
  const input = document.getElementById(id.replace('-error', ''));
  if (input) input.setAttribute('aria-invalid', String(!!message));
}

function lanSplashStatus(message, tone = '') {
  const el = document.getElementById('lan-join-status');
  if (!el) return;
  el.textContent = message;
  el.dataset.tone = tone;
  el.hidden = !message;
}

function lanSetSplashBusy(busy) {
  for (const id of ['lan-name', 'lan-create', 'lan-join-open', 'lan-code', 'lan-join-submit']) {
    const el = document.getElementById(id);
    if (el) el.disabled = busy;
  }
  const cancel = document.getElementById('lan-join-cancel');
  if (cancel) cancel.hidden = !busy;
  if (busy) cancel?.focus();
}

function lanReadName() {
  const input = document.getElementById('lan-name');
  const name = lanCleanName(input?.value);
  if (input) input.value = name;
  if (!name) {
    lanFieldError('lan-name-error', 'Enter a username. It is shown to everyone in the lobby.');
    input?.focus();
    return null;
  }
  lanFieldError('lan-name-error', '');
  lanSaveProfile({ name });
  return name;
}

function lanToggleJoinForm(open) {
  const form = document.getElementById('lan-join-form');
  const toggle = document.getElementById('lan-join-open');
  if (!form || !toggle) return;
  const show = open ?? form.hidden;
  form.hidden = !show;
  toggle.setAttribute('aria-expanded', String(show));
  if (show) document.getElementById('lan-code')?.focus();
}

function lanCodeInput(input) {
  const clean = SCENet.normalizeCode(input.value).slice(0, 5);
  if (input.value !== clean) input.value = clean;
  lanFieldError('lan-code-error', '');
}

function lanSubmitJoin(event) {
  event?.preventDefault();
  const name = lanReadName();
  if (!name) return;
  const input = document.getElementById('lan-code');
  const code = SCENet.normalizeCode(input?.value);
  if (!LAN_CODE_PATTERN.test(code)) {
    lanFieldError('lan-code-error', 'Lobby codes are 5 characters: letters, and the numbers 2 to 9.');
    input?.focus();
    return;
  }
  lanJoin(code, name);
}

// ─── Joining a lobby (guest) ─────────────────────────────────
async function lanJoin(code, name) {
  lanAbortJoin();
  const profile = lanLoadProfile();
  const selfId = lanNewDeviceId();
  lanSetSplashBusy(true);
  lanSplashStatus(`Looking for lobby ${code}…`);
  let link;
  try {
    link = SCELanLink.create({ code, deviceId: selfId, loopback: lanLoopback() });
  } catch (error) {
    lanJoinFailed('This device could not open a network connection. Try another browser or device.');
    return;
  }
  const joining = lanJoining = { link, code, selfId, name, car: profile.car };
  const hello = deviceId => link.send('hello', { v: LAN_PROTOCOL, game: LAN_GAME_VERSION, name, car: joining.car }, deviceId);
  // Other guests share the room and ignore a hello; only the host answers.
  joining.retry = setInterval(() => link.devices().forEach(hello), 3000);
  joining.timer = setTimeout(() => {
    if (lanJoining === joining) lanJoinFailed(`Lobby ${code} could not be found. Check the code, and make sure this device is on the same Wi-Fi as the host.`);
  }, LAN_JOIN_TIMEOUT);
  joining.off = [
    link.on('device-join', ({ deviceId }) => {
      if (lanJoining !== joining) return;
      lanSplashStatus(`Found lobby ${code}. Joining…`);
      hello(deviceId);
    }),
    link.on('message', ({ deviceId, type, data }) => {
      if (lanJoining !== joining) return;
      if (type === 'reject') lanJoinFailed(LAN_REJECTIONS[data?.reason] || 'The host could not add you to that lobby.', data?.reason);
      if (type === 'welcome') lanJoined(joining, deviceId, data || {});
    }),
  ];
  try {
    await link.join();
  } catch (error) {
    if (lanJoining === joining) lanJoinFailed('This device could not reach the matchmaking networks. Check the Wi-Fi connection, then try again.');
  }
}

function lanAbortJoin() {
  if (!lanJoining) return;
  clearTimeout(lanJoining.timer);
  clearInterval(lanJoining.retry);
  lanJoining.off?.forEach(off => off());
  try { lanJoining.link.leave(); } catch (_) {}
  lanJoining = null;
}

function lanCancelJoin() {
  lanAbortJoin();
  lanSetSplashBusy(false);
  lanSplashStatus('');
  document.getElementById('lan-code')?.focus();
}

function lanJoinFailed(message, reason) {
  lanAbortJoin();
  lanSetSplashBusy(false);
  if (reason === 'name' || reason === 'name-invalid') {
    lanSplashStatus('');
    lanFieldError('lan-name-error', message);
    document.getElementById('lan-name')?.focus();
    return;
  }
  lanSplashStatus(message, 'error');
  document.getElementById('lan-code')?.focus();
}

function lanJoined(joining, hostId, welcome) {
  clearTimeout(joining.timer);
  clearInterval(joining.retry);
  joining.off?.forEach(off => off());
  lanJoining = null;
  lanSplashStatus('');
  lanSetSplashBusy(false);
  const car = lanCleanCar(welcome.car || joining.car);
  lan = {
    role: 'guest', code: joining.code, link: joining.link, selfId: joining.selfId, hostId,
    name: joining.name, car, players: [], settings: lanCleanSettings(welcome.settings),
    racing: false, raceId: 0, race: null, results: null, view: 'lobby', off: [],
  };
  lanApplyLobby(welcome.lobby);
  lanWire();
  lan.link.trimTo(hostId);
  if (carNumberKey(car.number) !== carNumberKey(joining.car.number)) {
    toast(`#${joining.car.number} was already taken, so you are #${car.number} in this lobby. Change it with Customize Car.`, 'warning', 6500);
  }
  lanShowView('lobby');
}

// ─── Creating a lobby (host) ─────────────────────────────────
function lanStartCreate() {
  const name = lanReadName();
  if (!name) return;
  lanShowSettings('create', name);
}

async function lanCreateLobby(name, settings) {
  const profile = lanLoadProfile();
  const selfId = lanNewDeviceId();
  const code = SCENet.makeCode(5);
  let link;
  try {
    link = SCELanLink.create({ code, deviceId: selfId, loopback: lanLoopback() });
  } catch (error) {
    toast('This device could not open a network connection. Try another browser or device.', 'error', 6000);
    return false;
  }
  lan = {
    role: 'host', code, link, selfId, hostId: selfId, name, car: profile.car,
    players: [{ id: selfId, name, car: profile.car, ping: null }],
    settings, racing: false, raceId: 0, raceCount: 0, race: null, results: null, view: 'lobby', off: [],
  };
  lanSaveProfile({ settings });
  lanWire();
  lan.pingTimer = setInterval(lanHostPing, 3000);
  lan.statusTimer = setInterval(lanRefreshStatus, 2000);
  try {
    await link.join();
  } catch (error) {
    toast('This device could not reach the matchmaking networks. Check the Wi-Fi connection.', 'error', 6000);
  }
  return true;
}

// ─── Network wiring ──────────────────────────────────────────
function lanWire() {
  const session = lan;
  const link = session.link;
  session.off.push(
    link.on('device-join', ({ deviceId }) => {
      if (lan !== session || session.role !== 'host') return;
      // A guest introduces itself; nothing to do until its hello arrives.
      void deviceId;
    }),
    link.on('device-leave', ({ deviceId }) => { if (lan === session) lanDeviceLeft(deviceId); }),
    link.on('message', ({ deviceId, type, data }) => { if (lan === session) lanMessage(deviceId, type, data || {}); }),
    link.on('bytes', ({ deviceId, bytes }) => {
      if (lan !== session || session.role !== 'guest' || deviceId !== session.hostId) return;
      const engine = window._r3d;
      if (engine?.lan?.role === 'guest' && session.race) engine.lanReceiveSnapshot(bytes);
    }),
  );
}

function lanMessage(from, type, data) {
  if (lanIsHost()) {
    if (type === 'hello') return lanHostHello(from, data);
    if (!lanPlayer(from)) return;
    if (type === 'car') return lanHostCar(from, data);
    if (type === 'ready') return lanHostReady(from, data);
    if (type === 'lobby-ready') return lanHostLobbyReady(from, data);
    if (type === 'in') { if (lan.race?.started) window._r3d?.lanSetInput?.(from, data.k | 0); return; }
    if (type === 'race-leave') return lanHostGuestLeftRace(from);
    if (type === 'bye') return lanRemovePlayer(from);
    return;
  }
  if (from !== lan.hostId) return;
  if (type === 'lobby') { lanApplyLobby(data); if (lan.view === 'lobby') lanRenderLobby(); return; }
  if (type === 'car-result') return lanGuestCarResult(data);
  if (type === 'race-start') return lanGuestRaceStart(data);
  if (type === 'lights') { if (lan.race?.id === data.raceId) window._r3d?._lanShowLights?.(data.s | 0); return; }
  if (type === 'race-results') return lanGuestResults(data);
  if (type === 'race-abort') return lanGuestRaceAborted(data);
  if (type === 'closed') return lanLobbyClosed('The host closed the lobby.');
}

function lanLobbyPayload() {
  return {
    hostId: lan.selfId,
    players: lan.players.map(p => ({ id: p.id, name: p.name, car: p.car, ping: p.ping, ready: !!p.ready })),
    settings: lan.settings, racing: lan.racing, raceId: lan.race?.id || 0,
    racers: lanRacerIds(),
  };
}

// Drivers still in the running race (not those who left it).
function lanRacerIds() {
  if (!lanIsHost()) return lan.racing ? lan.racers || [] : [];
  const race = lan.race;
  return race ? race.field.filter(e => e.h && !race.left?.has(e.h)).map(e => e.h) : [];
}

function lanBroadcastLobby() {
  if (!lanIsHost()) return;
  const payload = lanLobbyPayload();
  for (const player of lan.players) if (player.id !== lan.selfId) lan.link.send('lobby', payload, player.id);
  if (lan.view === 'lobby') lanRenderLobby();
}

function lanApplyLobby(data) {
  if (!data || !Array.isArray(data.players)) return;
  lan.players = data.players.slice(0, LAN_MAX_DRIVERS).map(p => ({
    id: String(p.id), name: lanCleanName(p.name) || 'Driver', car: lanCleanCar(p.car), ping: Number.isFinite(p.ping) ? p.ping : null, ready: p.ready === true,
  }));
  lan.settings = lanCleanSettings(data.settings);
  lan.racing = !!data.racing;
  lan.racers = Array.isArray(data.racers) ? data.racers : [];
  const me = lanMe();
  if (me) lan.car = me.car;
}

// ─── Host: admitting and updating drivers ────────────────────
function lanHostHello(from, data) {
  const existing = lanPlayer(from);
  if (existing) { lan.link.send('welcome', { car: existing.car, settings: lan.settings, lobby: lanLobbyPayload() }, from); return; }
  const reject = reason => lan.link.send('reject', { reason }, from);
  if (data.v !== LAN_PROTOCOL || data.game !== LAN_GAME_VERSION) return reject('version');
  if (lan.players.length >= LAN_MAX_DRIVERS) return reject('full');
  const name = lanCleanName(data.name);
  if (!name) return reject('name-invalid');
  if (lan.players.some(p => lanSameName(p.name, name))) return reject('name');
  const car = lanCleanCar(data.car);
  const used = lan.players.map(p => p.car.number);
  if (used.some(n => carNumberKey(n) === car.number)) car.number = freeCarNumber(used) || car.number;
  lan.players.push({ id: from, name, car, ping: null });
  lan.link.send('welcome', { car, settings: lan.settings, lobby: lanLobbyPayload() }, from);
  lanBroadcastLobby();
  toast(`${name} joined the lobby.`, 'info', 2500);
}

// Guests ready up in the lobby; the host starts when everyone is ready, or forces it.
function lanHostLobbyReady(from, data) {
  const player = lanPlayer(from);
  if (!player || lan.racing) return;
  player.ready = data.r === true;
  lanBroadcastLobby();
}

function lanGuestsReady() {
  return lan.players.filter(p => p.id !== lan.hostId).every(p => p.ready);
}

function lanToggleReady() {
  if (!lan || lanIsHost() || lan.racing) return;
  const me = lanMe();
  if (!me) return;
  me.ready = !me.ready;
  lan.link.send('lobby-ready', { r: me.ready }, lan.hostId);
  lanUpdateLobby();
}

async function lanForceStart() {
  if (!lanIsHost() || lan.racing || carStudio) return;
  if (!await gameDialog('Are you sure you want to force start?', '', false, { title: 'Force Start', confirm: 'Force Start', cancel: 'Cancel' })) return;
  if (lan && !lan.racing) lanStartRace(true);
}

function lanNumberTaken(number, ownerId) {
  return lan.players.some(p => p.id !== ownerId && carNumberKey(p.car.number) === carNumberKey(number));
}

function lanHostCar(from, data) {
  const player = lanPlayer(from);
  const car = lanCleanCar(data.car);
  if (!normalizeCarNumber(data.car?.number)) {
    lan.link.send('car-result', { ok: false, error: CAR_NUMBER_RULE, car: player.car }, from);
    return;
  }
  if (lanNumberTaken(car.number, from)) {
    lan.link.send('car-result', { ok: false, error: LAN_NUMBER_TAKEN, car: player.car }, from);
    return;
  }
  player.car = car;
  lan.link.send('car-result', { ok: true, car }, from);
  lanBroadcastLobby();
}

function lanRemovePlayer(id) {
  const player = lanPlayer(id);
  if (!player || id === lan.selfId) return;
  lan.players = lan.players.filter(p => p.id !== id);
  if (lan.race) {
    lan.race.ready.delete(id);
    window._r3d?.lanDropHuman?.(id);
    lanHostMaybeStart();
  }
  lanBroadcastLobby();
  toast(`${player.name} left the lobby.`, 'info', 2500);
}

function lanDeviceLeft(id) {
  if (lanIsHost()) { lanRemovePlayer(id); return; }
  if (id === lan.hostId) lanLobbyClosed('The host left, so the lobby has closed.');
}

function lanHostPing() {
  if (!lanIsHost() || lan.racing) return;
  const guests = lan.players.filter(p => p.id !== lan.selfId);
  Promise.all(guests.map(p => lan.link.ping(p.id).then(ms => { p.ping = Math.round(ms); }, () => {})))
    .then(() => { if (lan && !lan.racing && guests.length) lanBroadcastLobby(); });
}

function lanRefreshStatus() {
  const el = document.getElementById('lan-network-status');
  if (!el || !lan) return;
  let text = 'Connected to the host.', tone = 'good';
  if (lanIsHost()) {
    const open = lanLoopback() || lan.link.relayCounts().open > 0;
    text = open ? (lan.players.length >= LAN_MAX_DRIVERS ? 'The lobby is full.' : 'Lobby open. Devices on this Wi-Fi can join with this code.') : 'Opening the lobby…';
    tone = open ? 'good' : '';
  }
  if (el.textContent !== text) el.textContent = text;
  el.dataset.tone = tone;
}

// ─── Guest: car changes ──────────────────────────────────────
function lanGuestCarResult(data) {
  if (data.ok) {
    lan.car = lanCleanCar(data.car);
    lanSaveProfile({ car: lan.car });
    const me = lanMe();
    if (me) me.car = lan.car;
    toast('Car saved.', 'success', 2000);
  } else {
    toast(data.error || LAN_NUMBER_TAKEN, 'error', 5000);
  }
  if (lan.view === 'lobby') lanRenderLobby();
}

// Car Studio hooks (scope 'lan').
function lanStudioCar() { lan.studioCar = { ...lan.car }; return lan.studioCar; }
function lanStudioFieldSize() { return lan?.settings.fieldSize; }
function lanStudioDriverName() { return lan?.name || ''; }
function lanStudioPeers() { return lan ? lan.players.filter(p => p.id !== lan.selfId).map(p => p.car) : []; }
function lanStudioSaved() {
  if (!lan?.studioCar) return;
  const car = lanCleanCar(lan.studioCar);
  lan.studioCar = null;
  if (lanIsHost()) {
    if (lanNumberTaken(car.number, lan.selfId)) { toast(LAN_NUMBER_TAKEN, 'error', 5000); return; }
    lan.car = car;
    lanMe().car = car;
    lanSaveProfile({ car });
    lanBroadcastLobby();
    document.querySelector('#lan-screen .lan-customize')?.focus();
    toast('Car saved.', 'success', 2000);
    return;
  }
  lan.link.send('car', { car }, lan.hostId);
}

function lanCustomizeCar() {
  if (!lan || carStudio) return;
  openCarStudio('lan', 0);
}

// ─── Full-screen LAN surface ─────────────────────────────────
function lanSurface() {
  let el = document.getElementById('lan-screen');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lan-screen';
    el.className = 'lan-screen';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'lan-title');
    el.addEventListener('keydown', lanSurfaceKeys);
    document.body.append(el);
  }
  el.hidden = false;
  document.querySelectorAll('.screen').forEach(s => { s.inert = true; });
  return el;
}

function lanCloseSurface() {
  if (lanDraft?.mode === 'edit') lanCloseSettings();
  const el = document.getElementById('lan-screen');
  if (el) el.remove();
  document.querySelectorAll('.screen').forEach(s => { s.inert = false; });
}

function lanSurfaceKeys(event) {
  if (event.key === 'Escape') {
    if (lan?.view === 'results') { event.preventDefault(); lanShowView('lobby'); return; }
  }
  if (event.key !== 'Tab') return;
  const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled),select,[tabindex="0"]')].filter(el => el.getClientRects().length);
  const first = controls[0], last = controls.at(-1);
  if (!first) return;
  if (event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'lan-title')) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function lanShowView(view) {
  if (!lan) return;
  lan.view = view;
  if (view === 'lobby') { const el = document.getElementById('lan-screen'); if (el) el.dataset.view = ''; lanRenderLobby(true); }
  if (view === 'results') lanRenderResults();
}

// ─── Race settings (create, or change later) ─────────────────
let lanDraft = null;   // {mode, name, settings}

const LAN_DIFFICULTY_HINTS = { beginner: 'Learn the draft.', amateur: 'Find your rhythm.', semipro: 'Keep the tow.', pro: 'Earn every position.', allout: 'Maximum competition.' };

// Settings open in the same popup window as Quick Race setup, over the menu
// (create) or over the lobby (change later).
function lanShowSettings(mode, name = lan?.name) {
  document.getElementById('lan-settings-modal')?.remove();
  lanDraft = { mode, name, settings: lanCleanSettings(mode === 'create' ? lanLoadProfile().settings : lan.settings) };
  const behind = document.getElementById('lan-screen');
  if (behind) behind.inert = true;
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-overlay" id="lan-settings-modal"><div class="modal quick-setup-modal quick-wizard" role="dialog" aria-modal="true" aria-labelledby="lan-settings-title">
    <div class="modal-header"><h3 id="lan-settings-title">${mode === 'create' ? 'Create a Lobby' : 'Lobby Settings'}</h3><button type="button" class="modal-close" onclick="lanCancelSettings()">Close</button></div>
    <div class="modal-body quick-setup-body"><div class="quick-race-stage">
      <div class="quick-choices">
        <section><h4>Series</h4><div class="quick-series" id="lan-series"></div></section>
        <section><h4>Difficulty</h4><div class="difficulty-grid" id="lan-difficulty"></div><p id="lan-difficulty-hint" class="small muted-text"></p></section>
      </div>
      <section><h4>Race settings</h4>${renderRaceSlider('lan-race-length', 'Race length', RACE_LENGTHS, lanDraft.settings.raceLength, 'lanSetLength(this)')}<div id="lan-rules"></div></section>
    </div></div>
    <div class="modal-footer quick-race-footer"><button type="button" class="btn btn-primary btn-lg" id="lan-settings-save" onclick="lanSaveSettings()">Save</button></div>
  </div></div>`);
  const modal = document.getElementById('lan-settings-modal');
  modal.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); lanCancelSettings(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...modal.querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  lanRenderSettingsChoices();
  modal.querySelector('.quick-series-btn.selected, .quick-series-btn')?.focus();
}

function lanCloseSettings() {
  const draft = lanDraft;
  lanDraft = null;
  document.getElementById('lan-settings-modal')?.remove();
  const behind = document.getElementById('lan-screen');
  if (behind) behind.inert = false;
  return draft;
}

function lanRenderSettingsChoices() {
  const s = lanDraft.settings;
  document.getElementById('lan-series').innerHTML = SERIES.map(series => `<button type="button" class="quick-series-btn${series.fieldSize === s.fieldSize ? ' selected' : ''}" aria-pressed="${series.fieldSize === s.fieldSize}" onclick="lanSetDraft('fieldSize',${series.fieldSize})"><span class="quick-series-name" style="--series-color:${series.color}">${series.name}</span><span class="quick-series-meta">${series.fieldSize} cars</span></button>`).join('');
  document.getElementById('lan-difficulty').innerHTML = DIFFICULTIES.map(d => `<button type="button" class="difficulty-card${d.id === s.difficulty ? ' selected' : ''}" data-diff="${d.id}" aria-pressed="${d.id === s.difficulty}" onclick="lanSetDraft('difficulty','${d.id}')"><span class="difficulty-name">${d.name}</span></button>`).join('');
  document.getElementById('lan-difficulty-hint').textContent = LAN_DIFFICULTY_HINTS[s.difficulty] || '';
  const eligible = ['semipro', 'pro', 'allout'].includes(s.difficulty);
  document.getElementById('lan-rules').innerHTML = `<div class="race-rule-controls compact-rules">${eligible ? '' : '<p class="small muted-text">Crashes and damage unlock at Semi-Pro.</p>'}${[['crashes', 'Contact crashes'], ['damage', 'Vehicle damage']].map(([key, label]) => `<label class="radio-row"><input type="checkbox" data-race-rule="${key}" ${eligible && s.rules[key] ? 'checked' : ''} ${eligible ? '' : 'disabled'} onchange="lanSetRule('${key}',this.checked)"><span>${label}</span></label>`).join('')}</div>`;
}

function lanSetDraft(key, value) {
  if (!lanDraft) return;
  const focused = document.activeElement;
  const selector = key === 'difficulty' ? `#lan-difficulty [data-diff="${value}"]` : null;
  lanDraft.settings = lanCleanSettings({ ...lanDraft.settings, [key]: value });
  lanRenderSettingsChoices();
  if (selector && focused?.closest('#lan-difficulty')) document.querySelector(selector)?.focus();
  else if (key === 'fieldSize' && focused?.closest('#lan-series')) document.querySelector(`#lan-series .selected`)?.focus();
}

function lanSetLength(input) {
  const option = RACE_LENGTHS[Number(input.value)] || raceLengthOption();
  lanDraft.settings.raceLength = option.id;
  syncRaceSlider(input, RACE_LENGTHS, option.id);
}

function lanSetRule(key, value) {
  if (lanDraft) lanDraft.settings.rules[key] = !!value;
}

function lanCancelSettings() {
  const draft = lanCloseSettings();
  if (draft?.mode === 'edit' && lan) { document.getElementById('lan-edit-settings')?.focus(); return; }
  openIntroPanel('lan', document.getElementById('lan-create'));
  document.getElementById('lan-create')?.focus();
}

async function lanSaveSettings() {
  const draft = lanDraft;
  if (!draft) return;
  lanSaveProfile({ settings: draft.settings });
  if (draft.mode === 'edit' && lan) {
    lanCloseSettings();
    lan.settings = draft.settings;
    lan.players.forEach(p => { p.ready = false; });
    lanBroadcastLobby();
    lanRenderLobby();
    document.getElementById('lan-edit-settings')?.focus();
    toast('Settings saved for the next race.', 'success', 2500);
    return;
  }
  const button = document.getElementById('lan-settings-save');
  if (button) { button.disabled = true; button.textContent = 'Opening lobby…'; }
  const ok = await lanCreateLobby(draft.name, draft.settings);
  lanCloseSettings();
  if (ok) lanShowView('lobby');
  else { openIntroPanel('lan', document.getElementById('lan-create')); document.getElementById('lan-create')?.focus(); }
}

// ─── Lobby ───────────────────────────────────────────────────
// The frame renders once; the regions below refresh in place, so focus and
// the graphics slider survive the lobby updates that arrive every few seconds.
function lanRenderLobby(focusTitle = false) {
  if (!lan) return;
  const el = lanSurface();
  if (el.dataset.view !== 'lobby') {
    el.dataset.view = 'lobby';
    el.innerHTML = `
      <header class="lan-header">
        <div class="lan-heading">
          <h1 id="lan-title" tabindex="-1">LAN Lobby</h1>
          <p id="lan-host-line"></p>
        </div>
        <button type="button" class="btn btn-secondary" onclick="lanLeaveLobby()">Leave Lobby</button>
      </header>
      <div class="lan-body lan-lobby">
        <section class="lan-code-band" aria-labelledby="lan-code-label">
          <div class="lan-code-block">
            <p class="lan-code-label" id="lan-code-label">Lobby code</p>
            <p class="lan-code" aria-label="${[...lan.code].join(' ')}">${lan.code}</p>
            <p class="lan-network-status small" id="lan-network-status" role="status"></p>
          </div>
          <button type="button" class="btn btn-secondary" onclick="lanCopyCode()">Copy Code</button>
        </section>
        <section class="lan-drivers" aria-labelledby="lan-drivers-title">
          <div class="lan-section-head"><h2 id="lan-drivers-title">Drivers</h2><span class="lan-count" id="lan-count"></span></div>
          <ol class="lan-driver-list" id="lan-driver-list"></ol>
        </section>
        <aside class="lan-side">
          <section aria-labelledby="lan-race-summary-title">
            <div class="lan-section-head"><h2 id="lan-race-summary-title">Race</h2>${lanIsHost() ? '<button type="button" class="btn btn-sm btn-secondary" id="lan-edit-settings" onclick="lanShowSettings(\'edit\')">Change Settings</button>' : ''}</div>
            <dl class="lan-race-summary" id="lan-race-summary"></dl>
          </section>
          <section aria-labelledby="lan-device-title">
            <h2 id="lan-device-title">This device</h2>
            ${renderRaceGraphicsControl('lan')}
            <p class="small muted-text">A and D steer. S brakes. C changes camera. Esc opens the race menu.</p>
          </section>
        </aside>
      </div>
      <footer class="lan-footer">
        <p class="lan-footer-note" id="lan-footer-note" role="status"></p>
        <div class="lan-footer-actions">${lanIsHost()
          ? '<button type="button" class="btn btn-secondary btn-lg" id="lan-force-start" onclick="lanForceStart()">Force Start</button><button type="button" class="btn btn-primary btn-lg lan-footer-action" id="lan-start" onclick="lanStartRace()">Start Race</button>'
          : '<button type="button" class="btn btn-primary btn-lg lan-footer-action" id="lan-ready" aria-pressed="false" onclick="lanToggleReady()">Ready Up</button>'}</div>
      </footer>`;
    focusTitle = true;
  }
  lanUpdateLobby();
  lanRefreshStatus();
  if (focusTitle) document.getElementById('lan-title')?.focus();
}

function lanSetHTML(el, html) {
  if (!el || el._lanHTML === html) return false;
  el._lanHTML = html;
  el.innerHTML = html;
  return true;
}

function lanUpdateLobby() {
  const host = lanPlayer(lan.hostId);
  const summary = lanSettingsSummary(lan.settings);
  const hostLine = document.getElementById('lan-host-line');
  if (hostLine) hostLine.textContent = lanIsHost() ? 'You are hosting. Share the code below.' : `Hosted by ${host?.name || 'the host'}`;

  const rows = [];
  for (let i = 0; i < LAN_MAX_DRIVERS; i++) {
    const p = lan.players[i];
    if (!p) { rows.push('<li class="lan-driver is-open"><span class="lan-car-chip is-empty" aria-hidden="true"></span><span class="lan-driver-name">Open</span></li>'); continue; }
    const mine = p.id === lan.selfId;
    const racing = lanRacerIds().includes(p.id);
    rows.push(`<li class="lan-driver${mine ? ' is-you' : ''}">
      <span class="lan-car-chip" style="--car-color:${p.car.color};--number-color:${p.car.numberColor}" aria-label="Car number ${lanEsc(p.car.number)}"><strong>${lanEsc(p.car.number)}</strong></span>
      <span class="lan-driver-name"><strong>${lanEsc(p.name)}</strong>${mine ? '<span class="badge">You</span>' : ''}${p.id === lan.hostId ? '<span class="badge">Host</span>' : ''}${racing ? '<span class="badge badge-yellow">Racing</span>' : p.ready && p.id !== lan.hostId && !lan.racing ? '<span class="badge badge-green">Ready</span>' : ''}</span>
      <span class="lan-driver-status" data-ping-for="${lanEsc(p.id)}"></span>
      ${mine ? '<button type="button" class="btn btn-secondary lan-customize" onclick="lanCustomizeCar()">Customize Car</button>' : '<span class="lan-driver-action" aria-hidden="true"></span>'}
    </li>`);
  }
  const list = document.getElementById('lan-driver-list');
  const hadFocus = list?.contains(document.activeElement) && document.activeElement.classList.contains('lan-customize');
  if (lanSetHTML(list, rows.join('')) && hadFocus) list.querySelector('.lan-customize')?.focus();
  for (const status of list?.querySelectorAll('[data-ping-for]') || []) {
    const p = lanPlayer(status.dataset.pingFor);
    const text = !p ? '' : p.id === lan.hostId || p.ping == null ? 'Connected' : `${p.ping} ms`;
    if (status.textContent !== text) status.textContent = text;
  }
  const count = document.getElementById('lan-count');
  if (count) count.textContent = `${lan.players.length} of ${LAN_MAX_DRIVERS}`;

  lanSetHTML(document.getElementById('lan-race-summary'), `
    <div><dt>Series</dt><dd><span class="lan-series-mark" style="--series-color:${summary.series.color}" aria-hidden="true"></span>${summary.series.name}</dd></div>
    <div><dt>Field</dt><dd>${summary.series.fieldSize} cars</dd></div>
    <div><dt>Difficulty</dt><dd>${summary.difficulty}</dd></div>
    <div><dt>Length</dt><dd>${summary.length}</dd></div>
    <div><dt>Crashes</dt><dd>${summary.wrecks}</dd></div>
    <div><dt>Damage</dt><dd>${summary.damage}</dd></div>`);

  const guests = lan.players.filter(p => p.id !== lan.hostId);
  const readyCount = guests.filter(p => p.ready).length;
  const allReady = guests.length > 0 && readyCount === guests.length;
  const me = lanMe();
  const waitingForMe = lan.racing && !lan.race;
  const note = lanIsHost()
    ? lan.racing ? 'A race is running.' : guests.length ? `${readyCount} of ${guests.length} ${guests.length === 1 ? 'driver' : 'drivers'} ready.` : 'Waiting for drivers to join.'
    : waitingForMe ? 'A race is running. You will join the next one.' : me?.ready ? `Ready. Waiting for ${host?.name || 'the host'} to start.` : 'Ready up when you are set.';
  const noteEl = document.getElementById('lan-footer-note');
  if (noteEl && noteEl.textContent !== note) noteEl.textContent = note;
  const start = document.getElementById('lan-start');
  if (start) start.disabled = !!lan.racing || (guests.length > 0 && !allReady);
  const force = document.getElementById('lan-force-start');
  if (force) force.disabled = !!lan.racing || guests.length === 0 || allReady;
  const ready = document.getElementById('lan-ready');
  if (ready) {
    const on = !!me?.ready;
    ready.disabled = !!lan.racing;
    ready.textContent = on ? 'Not Ready' : 'Ready Up';
    ready.setAttribute('aria-pressed', String(on));
    ready.classList.toggle('btn-primary', !on);
    ready.classList.toggle('btn-secondary', on);
  }
  const edit = document.getElementById('lan-edit-settings');
  if (edit) edit.disabled = !!lan.racing;
}

async function lanCopyCode() {
  try {
    await navigator.clipboard.writeText(lan.code);
    toast(`Code ${lan.code} copied.`, 'success', 2000);
  } catch (_) {
    toast(`Tell the other drivers to type ${lan.code}.`, 'info', 4000);
  }
}

async function lanLeaveLobby() {
  if (!lan) return;
  if (lanIsHost() && lan.players.length > 1 &&
      !await gameConfirm('Close this lobby? Everyone in it will be disconnected.', 'Close Lobby', 'Stay')) return;
  lanEndSession(true);
  lanCloseSurface();
  openIntroPanel('lan', document.getElementById('lan-create'));
}

// Leave the network and forget the session. Tells the others when it can.
function lanEndSession(notify) {
  const session = lan;
  if (!session) return;
  if (notify) {
    if (session.role === 'host') session.players.forEach(p => { if (p.id !== session.selfId) session.link.send('closed', {}, p.id); });
    else session.link.send('bye', {}, session.hostId);
  }
  clearInterval(session.pingTimer);
  clearInterval(session.statusTimer);
  clearTimeout(session.race?.readyTimer);
  session.off.forEach(off => off());
  lan = null;
  if (window._r3d?.lan) lanTearDownRace();
  // Let the goodbye leave before the connections close.
  setTimeout(() => { try { session.link.leave(); } catch (_) {} }, notify ? 300 : 0);
}

async function lanLobbyClosed(message) {
  const wasRacing = !!window._r3d?.lan;
  lanEndSession(false);
  if (carStudio) closeCarStudio(false);
  lanCloseSurface();
  if (wasRacing) showScreen('intro');
  openIntroPanel('lan', document.getElementById('lan-join-open'));
  await gameNotice('Lobby Closed', message);
}

// ─── Race: host ──────────────────────────────────────────────
function lanShuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function lanBuildField() {
  const series = lanSeries();
  const humans = lan.players.slice(0, LAN_MAX_DRIVERS);
  const size = Math.max(series.fieldSize, humans.length);
  const used = new Set(humans.map(p => carNumberKey(p.car.number)));
  const pool = lanShuffle(AI_DRIVER_NAMES.filter(n => !humans.some(p => lanSameName(p.name, n))));
  const freeNumbers = lanShuffle(Array.from({ length: 98 }, (_, i) => String(i + 2)).filter(n => !used.has(n)));
  const entries = humans.map(p => ({
    e: `lan-${p.id}`, n: p.name, num: p.car.number, c: p.car.color, h: p.id, pw: 0.75,
    a: { stripes: p.car.stripes, stripeColor: p.car.stripeColor, numberColor: p.car.numberColor, hoodSponsorId: p.car.hoodSponsorId || null },
  }));
  for (let i = 0; entries.length < size; i++) {
    const e = `lan-ai-${i + 1}`;
    entries.push({
      e, n: pool[i % pool.length] + (i >= pool.length ? ' Jr.' : ''),
      num: freeNumbers[i] || freeCarNumber([...used, ...entries.map(x => x.num)]),
      c: LAN_AI_COLORS[i % LAN_AI_COLORS.length], h: null, pw: Number(rand(0.35, 0.80).toFixed(3)),
      a: { ...aiCarAppearance(e), hoodSponsorId: aiHoodSponsorId(series.id, e) },
    });
  }
  // One random qualifying draw for every car, people and AI alike.
  lanShuffle(entries.map((_, i) => i)).forEach((entryIndex, slot) => { entries[entryIndex].s = slot; });
  return entries;
}

function lanStartRace(force = false) {
  if (!lanIsHost() || lan.racing) return;
  if (carStudio) return;
  if (!force && !lanGuestsReady()) return;
  const field = lanBuildField();
  const id = ++lan.raceCount;
  lan.race = { id, field, ready: new Set(), started: false, hostReady: false, complete: false };
  lan.racing = true;
  lan.players.forEach(p => { p.ready = false; });
  const guests = field.filter(e => e.h && e.h !== lan.selfId).map(e => e.h);
  lan.race.guests = guests;
  for (const guest of guests) lan.link.send('race-start', { raceId: id, field, settings: lan.settings }, guest);
  lanBroadcastLobby();
  lan.race.readyTimer = setTimeout(() => { if (lan?.race?.id === id) { lan.race.timedOut = true; lanHostMaybeStart(); } }, LAN_READY_TIMEOUT);
  lanLaunchRace(field, lan.settings, 'host', id);
}

function lanHostReady(from, data) {
  if (!lan.race || data.raceId !== lan.race.id) return;
  lan.race.ready.add(from);
  lanHostMaybeStart();
}

function lanHostMaybeStart() {
  const race = lan?.race;
  if (!race || race.started || !race.hostReady) return;
  const waiting = race.guests.filter(id => lanPlayer(id) && !race.ready.has(id));
  if (waiting.length && !race.timedOut) return;
  race.started = true;
  clearTimeout(race.readyTimer);
  window._r3d?._countdown();
}

function lanRaceGuests() {
  return (lan?.race?.guests || []).filter(id => lanPlayer(id) && !lan.race.left?.has(id));
}

function lanHostGuestLeftRace(from) {
  if (!lan.race) return;
  (lan.race.left ||= new Set()).add(from);
  lan.race.ready.delete(from);
  window._r3d?.lanDropHuman?.(from);
  lanHostMaybeStart();
  lanBroadcastLobby();
}

function lanHostComplete(order) {
  const race = lan?.race;
  if (!race || race.complete) return;
  race.complete = true;
  const engine = window._r3d;
  const results = order.map(r => {
    const entry = race.field.find(e => e.e === r.entrantId) || {};
    const car = engine?.cars?.find(c => c.entrantId === r.entrantId);
    return {
      pos: r.position, name: r.label, num: carNumberKey(r.number), color: entry.c || r.teamColor,
      numberColor: entry.a?.numberColor || '#f2f3e9', h: entry.h || null, left: !!entry.h && !car?.lanHuman, dnf: !!r.dnf,
    };
  });
  const payload = { raceId: race.id, results, settings: lan.settings };
  for (const p of lan.players) if (p.id !== lan.selfId) lan.link.send('race-results', payload, p.id);
  setTimeout(() => {
    if (lan?.race !== race) return;
    lan.results = payload;
    lan.race = null;
    lan.racing = false;
    lanTearDownRace();
    lanBroadcastLobby();
    lanShowView('results');
  }, LAN_RESULTS_DELAY);
}

// ─── Race: guest ─────────────────────────────────────────────
function lanGuestRaceStart(data) {
  if (!Array.isArray(data.field) || !data.field.some(e => e.h === lan.selfId)) return;
  lan.settings = lanCleanSettings(data.settings);
  lan.race = { id: data.raceId, field: data.field };
  lan.racing = true;
  if (carStudio) closeCarStudio(false);
  if (activeGameDialog) document.querySelector('#game-dialog #game-dialog-cancel')?.click();
  lanLaunchRace(data.field, lan.settings, 'guest', data.raceId);
}

function lanGuestResults(data) {
  const race = lan.race;
  const show = () => {
    if (!lan) return;
    lan.results = data;
    if (lan.race === race) { lan.race = null; lanTearDownRace(); }
    lan.racing = false;
    lanShowView('results');
  };
  if (race && race.id === data.raceId && window._r3d?.lan) setTimeout(show, LAN_RESULTS_DELAY);
  else show();
}

function lanGuestRaceAborted(data) {
  lan.racing = false;
  if (!lan.race || lan.race.id !== data.raceId) { if (lan.view === 'lobby') lanRenderLobby(); return; }
  lan.race = null;
  lanTearDownRace();
  lanShowView('lobby');
  toast('The host ended the race.', 'info', 4000);
}

// ─── Race: shared ────────────────────────────────────────────
function lanLaunchRace(field, settings, role, raceId) {
  const me = field.find(e => e.h === lan.selfId);
  const series = lanSeries(settings);
  const session = lan;
  lan.view = 'race';
  lanCloseSurface();
  showScreen('game-race');
  const send = (type, data) => session.link.send(type, data, session.hostId);
  launch3DRace({
    lanField: field, aiEntries: [], fieldSize: field.length, seriesId: series.id,
    difficulty: settings.difficulty, raceLength: settings.raceLength, raceRules: { ...settings.rules },
    playerName: session.name, captureFinishPhoto: false,
    quitLabel: role === 'host' ? 'END RACE FOR EVERYONE' : 'LEAVE RACE',
    quitConfirmLabel: role === 'host' ? 'End race' : 'Leave race',
    quitConfirm: role === 'host'
      ? 'End this race for everyone? All drivers go back to the lobby.'
      : 'Leave this race? The AI takes over your car, and you go back to the lobby.',
    onQuit: () => lanQuitRace(raceId),
    lan: {
      role, localEntrantId: me?.e,
      onReady: () => {
        if (lan !== session || session.race?.id !== raceId) return;
        if (role === 'host') { session.race.hostReady = true; lanHostMaybeStart(); }
        else send('ready', { raceId });
      },
      onLights: seconds => {
        if (role !== 'host' || lan !== session) return;
        for (const id of lanRaceGuests()) session.link.send('lights', { raceId, s: seconds }, id);
      },
      onComplete: order => { if (role === 'host' && lan === session) lanHostComplete(order); },
      broadcast: bytes => {
        if (lan !== session) return;
        for (const id of lanRaceGuests()) session.link.sendBytes(bytes, id);
      },
      sendInput: bits => { if (lan === session) send('in', { k: bits }); },
    },
  }, () => {});
}

function lanTearDownRace() {
  if (window._r3d) { try { window._r3d.destroy(); } catch (_) {} window._r3d = null; }
  window._r3dFinish = () => {};
  showScreen('intro');
}

function lanQuitRace(raceId) {
  // launch3DRace has already destroyed the engine.
  if (!lan) { showScreen('intro'); return; }
  showScreen('intro');
  if (lanIsHost()) {
    for (const p of lan.players) if (p.id !== lan.selfId) lan.link.send('race-abort', { raceId }, p.id);
    clearTimeout(lan.race?.readyTimer);
    lan.race = null;
    lan.racing = false;
    lanBroadcastLobby();
  } else {
    lan.link.send('race-leave', { raceId }, lan.hostId);
    lan.race = null;
  }
  lanShowView('lobby');
}

// ─── Results ─────────────────────────────────────────────────
function lanRenderResults() {
  const data = lan.results;
  if (!data) { lanShowView('lobby'); return; }
  const el = lanSurface();
  el.dataset.view = 'results';
  const summary = lanSettingsSummary(lanCleanSettings(data.settings));
  const mine = data.results.find(r => r.h === lan.selfId);
  const people = data.results.filter(r => r.h);
  const rows = data.results.map(r => `
    <li class="lan-result${r.h === lan.selfId ? ' is-you' : ''}${r.h ? ' is-human' : ''}">
      <span class="lan-result-pos${r.pos <= 3 ? ' is-podium' : ''}">${r.pos}</span>
      <span class="lan-car-chip is-small" style="--car-color:${lanEsc(r.color)};--number-color:${lanEsc(r.numberColor)}" aria-label="Car number ${lanEsc(r.num)}"><strong>${lanEsc(r.num)}</strong></span>
      <span class="lan-result-name">${lanEsc(r.name)}${r.h === lan.selfId ? '<span class="badge">You</span>' : r.h ? '<span class="badge">Driver</span>' : ''}</span>
      <span class="lan-result-note">${r.dnf ? 'DNF' : r.left ? 'Left race, AI finished' : ''}</span>
    </li>`).join('');
  el.innerHTML = `
    <header class="lan-header">
      <div class="lan-heading">
        <h1 id="lan-title" tabindex="-1">Race Results</h1>
        <p>${summary.series.name} · ${summary.difficulty} · ${summary.length} length</p>
      </div>
    </header>
    <div class="lan-body lan-results">
      <section class="lan-results-summary" aria-labelledby="lan-results-you">
        <h2 id="lan-results-you">${mine ? (mine.pos === 1 ? 'You won' : `You finished ${mine.pos}${ordinal(mine.pos)}`) : 'Race complete'}</h2>
        <p class="muted-text">${mine?.left ? 'You left the race, so the AI drove your car to the finish.' : `Out of ${data.results.length} cars.`}</p>
        <h3>Drivers</h3>
        <ol class="lan-people">${people.map(r => `<li${r.h === lan.selfId ? ' class="is-you"' : ''}><span class="lan-people-pos">${r.pos}${ordinal(r.pos)}</span><span>${lanEsc(r.name)}</span></li>`).join('')}</ol>
      </section>
      <section class="lan-results-table" aria-labelledby="lan-results-all">
        <h2 id="lan-results-all">Full Results</h2>
        <ol class="lan-result-list">${rows}</ol>
      </section>
    </div>
    <footer class="lan-footer">
      <p class="lan-footer-note">${lanIsHost() ? 'Back in the lobby you can change settings or start another race.' : 'The host can start another race from the lobby.'}</p>
      <button type="button" class="btn btn-primary btn-lg lan-footer-action" onclick="lanShowView('lobby')">Back to Lobby</button>
    </footer>`;
  document.getElementById('lan-title').focus();
}

// ─── Page wiring ─────────────────────────────────────────────
document.getElementById('lan-create')?.addEventListener('click', lanStartCreate);
document.getElementById('lan-join-open')?.addEventListener('click', () => {
  if (!lanReadName()) return;
  lanToggleJoinForm();
});
document.getElementById('lan-join-form')?.addEventListener('submit', lanSubmitJoin);
document.getElementById('lan-code')?.addEventListener('input', event => lanCodeInput(event.target));
document.getElementById('lan-join-cancel')?.addEventListener('click', lanCancelJoin);
document.getElementById('lan-name')?.addEventListener('input', () => lanFieldError('lan-name-error', ''));
document.querySelector('[data-menu="lan"]')?.addEventListener('click', () => {
  lanAbortJoin();
  const name = document.getElementById('lan-name');
  if (name && !name.value) name.value = lanLoadProfile().name;
  lanSetSplashBusy(false);
  lanSplashStatus('');
});
window.addEventListener('pagehide', () => { if (lan) lanEndSession(true); lanAbortJoin(); });
