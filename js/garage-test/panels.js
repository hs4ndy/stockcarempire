// The screens. Each one says where you are, then what you have and what you can do there.
// Every figure comes from the game's own rules.
// Dashboard, Garage and Team are here; Sponsors, Finances, Season and Trophy Room are in records.js.
const PLACES = {dashboard: 'Dashboard', garage: 'Garage', team: 'Team', sponsors: 'Sponsors', office: 'Finances', standings: 'Season', trophies: 'Trophy Room'};
const $ = selector => document.querySelector(selector);
const stillness = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 900px)');
// No page named for Season: it opens on whichever comes first (boardPages in records.js).
const shop = {
  level: 0, place: 'dashboard', note: '',
  tab: {dashboard: 'home', garage: 'cars', team: 'drivers', office: 'money', standings: '', trophies: 'case'},
  pick: {},
  find: {name: '', sort: 'skill', role: 'all'},
  cups: {kind: 'all', series: 'all'},
  floor: 0, stock: 'yours', solo: false, top: null,
};
// The first page of every place, which is where you land each time you come back.
const FIRST_TABS = {...shop.tab};
const freshPicks = () => ({garage: 0, tier: 1, loan: 'ln_std', cause: CHARITY_CAUSES[0].id, trophy: null, retired: 0, fame: 0});
shop.pick = freshPicks();

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const place = n => n + ordinal(n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = n => n ? `${n < 0 ? '&minus;' : '+'}${fmt$(Math.abs(n))}` : fmt$(0);
// How many cars each series lets you run: one bay for each.
const SHOP_BAYS = [2, 3, 4];
const bayCount = () => SHOP_BAYS[game.currentSeries];
const playerCar = () => game.cars.find(c => c.assignedDriverId === 'player') || game.cars.find(c => !hireForCar(c.id)) || game.cars[0];
// The car you race, or nothing when every car has a hired driver.
const ownCar = () => { const car = playerCar(); return car && !hireForCar(car.id) ? car : null; };
const teamColor = () => playerCar()?.color || '#c91f39';
// Your own car always has the first bay, so it is the one that drives out. In the Version 1.0 Preview (keepBays)
// every car keeps its own bay, so a car you switch to stays where it is, unless that bay is in storage.
const parkedCars = () => {
  const mine = playerCar();
  if (!mine) return [];
  if (!window.keepBays) return [mine, ...game.cars.filter(c => c !== mine)];
  const list = [...game.cars], at = list.indexOf(mine), last = bayCount() - 1;
  if (at > last) { list.splice(at, 1); list.splice(last, 0, mine); }
  return list;
};
// Moving down a series can leave you with more cars than it allows. The extra ones wait in storage.
const shopCars = () => parkedCars().slice(0, bayCount());
const stored = car => parkedCars().indexOf(car) >= bayCount();
const freeCars = () => shopCars().filter(c => c !== ownCar() && !hireForCar(c.id));
const carClass = () => CAR_CLASSES[SERIES[game.currentSeries].carClass];
const driverOf = id => HIREABLE_DRIVERS.find(d => d.id === id);

// Black or white lettering, whichever reads better on a color.
const lightOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [lightOf(a), lightOf(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
const inkOn = hex => contrast(hex, '#101215') > contrast(hex, '#ffffff') ? '#101215' : '#ffffff';

// ── Building blocks ──────────────────────────────────────
// The full-screen moments: the longest word sets the size, so track names always fit.
const headline = text => `<h1 style="--n:${Math.max(6, ...String(text).split(/\s+/).map(w => w.length))}">${esc(text)}</h1>`;
const tile = (label, value) => `<div class="tile"><dt>${label}</dt><dd>${value}</dd></div>`;
const tiles = list => `<dl class="tiles">${list.filter(Boolean).join('')}</dl>`;
// Plain lines of label and figure. A line marked 'total' closes the sum.
const ledger = (list, label) => `<dl class="ledger"${label ? ` aria-label="${label}"` : ''}>${list.filter(Boolean).map(([name, value, tone = '']) => `<div class="${tone}"><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
const title = (text, end = '') => `<h2 class="title">${text}${end ? `<span>${end}</span>` : ''}</h2>`;
const tabs = (where, list) => `<div class="tabs" role="tablist" aria-label="${PLACES[where]}">${list.map(([id, name, count]) =>
  `<button type="button" role="tab" data-act="tab" data-value="${id}" data-key="tab-${id}" aria-selected="${shop.tab[where] === id}">${name}${count ? `<span class="count">${count}</span>` : ''}</button>`).join('')}</div>`;
const segments = (label, act, list) => `<div class="segments" role="group" aria-label="${label}">${list.map(([value, text, on]) =>
  `<button type="button" data-act="${act}" data-value="${value}" data-key="${act}-${value}" aria-pressed="${!!on}">${text}</button>`).join('')}</div>`;
// A row with an action is a button; one that only shows a figure is plain text.
const row = ({act, value, pressed, off, dull, lead = '', name, small, under = '', end = '', endSmall, attrs = ''}) => {
  const inside = `${lead}<span class="name">${name}${small ? `<small>${small}</small>` : ''}${under}</span><span class="value">${end}${endSmall ? `<small>${endSmall}</small>` : ''}</span>`;
  return `<li${attrs}>${act && !off ? `<button type="button" class="row${dull ? ' dull' : ''}${lead ? '' : ' bare'}" data-act="${act}" data-value="${esc(value)}" data-key="${act}-${esc(value)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${inside}</button>` : `<div class="row still${lead ? '' : ' bare'}">${inside}</div>`}</li>`;
};
const pill = (act, text, {price, calm, value = '', off} = {}) => `<button type="button" class="pill ${calm ? 'calm' : ''}" data-act="${act}" data-value="${esc(value)}" data-key="${act}${calm ? '-' + esc(value) : ''}"${off ? ' disabled' : ''}>${text}${price ? `<span class="price">${price}</span>` : ''}</button>`;
const minor = list => { const some = list.filter(Boolean); return some.length ? `<div class="minor">${some.map(([act, text, value = '']) => `<button type="button" data-act="${act}" data-value="${esc(value)}" data-key="${act}-minor">${text}</button>`).join('')}</div>` : ''; };
// A pull-down list. The button carries the value, the way a select would; settings.js opens its menu.
const select = (id, label, list, chosen, hidden) => `<div class="field${hidden ? ' bare' : ''}"><span id="${id}-name"${hidden ? ' class="sr"' : ''}>${label}</span><button type="button" class="picker" id="${id}" data-key="${id}" value="${esc(chosen)}" data-list="${esc(JSON.stringify(list))}" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${id}-name ${id}"><span>${list.find(o => o[0] === chosen)?.[1] ?? label}</span>${icon('down')}</button></div>`;
const note = () => `<p class="note" role="alert">${esc(shop.note)}</p>`;
const carPlate = car => `<span class="no" style="background:${car.color};color:${inkOn(car.color)}">${esc(car.number)}</span>`;
const conditionTone = n => n >= 85 ? 'good' : n >= 60 ? 'warn' : 'bad';
const conditionOf = car => `<span class="${conditionTone(car.condition)}">${Math.round(car.condition)}%</span>`;

// The name of the place, the same size everywhere, so you always know where you are.
const pageTitle = (text, sub = '') => `<h1 class="place">${esc(text)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`;
const backTo = (act, text) => `<button type="button" class="back" data-act="${act}" data-key="back">${icon('back')}${text}</button>`;
// A bar with its figure. Green is healthy, gold needs a look and red needs help now.
const bar = (label, value, tone, shown = Math.round(value)) => `<span class="bar-line ${tone}"><span>${label}</span><i style="--v:${clamp(value, 0, 100)}"></i><b>${shown}</b></span>`;
const conditionBar = car => bar('Condition', car.condition, conditionTone(car.condition), `${Math.round(car.condition)}%`);
const moodBar = (n, label = 'Morale') => bar(label, n, n >= 60 ? 'good' : n >= 40 ? 'warn' : 'bad');

// ── Dashboard ────────────────────────────────────────────
// What each car needs next, if anything.
function carPrompt(car) {
  const bill = carRepairCost(car), {parts} = planAllCarUpgrades(car);
  if (stored(car)) return {tab: 'cars', end: '<span class="quiet">In storage</span>'};
  if (parts.length && car.condition >= 85) return {tab: 'upgrades', end: 'Upgrade', endSmall: plural(parts.length, 'part')};
  return {tab: 'cars', ...(bill ? {end: 'Repair', endSmall: fmt$(bill)} : {end: icon('next')})};
}

function shopTasks() {
  const jobs = [], {offers} = game.sponsorship, empty = game.cars.length && !stored(game.cars.at(-1)) ? bayCount() - game.cars.length : 0;
  if (allTrophies().some(t => t.unclaimed)) jobs.push({act: 'claim', icon: 'cup', name: 'Claim your trophy'});
  if (game.pendingSeasonNews) jobs.push({act: 'seasonNews', icon: 'offer', name: 'Read Season News'});
  if (!game.cars.length) jobs.push({go: 'garage', tab: 'buy', icon: 'bay', name: 'Buy a car'});
  for (const loan of getLoans()) if (loan.racesLeft <= 2) jobs.push({go: 'office', tab: 'loans', icon: 'loan', name: loan.racesLeft > 0 ? `Pay back ${fmt$(loan.balance)}` : 'Loan is late', end: loan.racesLeft > 0 ? `<span class="warn">${plural(loan.racesLeft, 'race')} left</span>` : `<span class="bad">${fmt$(loan.balance)}</span>`});
  if (offers.length) jobs.push({go: 'sponsors', icon: 'offer', name: plural(offers.length, 'sponsor offer'), end: sponsorUnread() ? `${sponsorUnread()} new` : ''});
  if (freeCars().length) jobs.push({go: 'team', tab: 'drivers', icon: 'crew', name: `#${esc(freeCars()[0].number)} needs a driver`});
  for (const m of crewMembers()) if (crewMorale(m) < 45) jobs.push({go: 'team', tab: m.driverId ? 'drivers' : 'staff', icon: 'crew', name: `${esc(crewName(m))} is unhappy`});
  if (empty > 0) jobs.push({go: 'garage', tab: 'buy', icon: 'bay', name: `Buy a ${['', 'second', 'third', 'fourth'][game.cars.length]} car`, end: fmt$(carClass().buyCost)});
  return jobs.slice(0, 3);
}

const taskList = () => { const jobs = shopTasks(); return jobs.length ? `<ul class="rows tasks" aria-label="To do">${jobs.map((job, i) => `<li><button type="button" class="row" data-act="job" data-value="${i}" data-key="job-${i}">${icon(job.icon)}<span class="name">${job.name}</span><span class="value">${job.end || ''}</span></button></li>`).join('')}</ul>` : ''; };
const carList = () => title('Your Cars', `${game.cars.length} of ${bayCount()}`) + `<ul class="rows cars" aria-label="Your cars">${parkedCars().map((c, i) => row({act: 'carJob', value: i, lead: carPlate(c), name: esc(c.name), under: conditionBar(c), ...carPrompt(c)})).join('')}</ul>`;

function dashboardPanel() {
  if (isSeasonOver()) return seasonEndPanel();
  if (typeof inOffseason === 'function' && inOffseason()) return offseasonPanel();
  if (shop.tab.dashboard === 'weekend') return weekendPanel();
  const race = currentRace(), series = SERIES[game.currentSeries], table = getStandings(), at = table.findIndex(e => e.id === 'player'), me = table[at];
  return pageTitle('Dashboard', `${series.name}, Year ${game.season.year}`) +
    `<section class="next">${roundLine()}<p><span>Race ${race.raceNum} of ${game.season.calendar.length}</span><span>1st prize <b>${fmt$(series.prize[0])}</b></span></p><h2>${esc(race.trackName)}</h2>
      <button type="button" class="pill go" data-act="weekend" data-key="weekend">Enter Race Weekend</button></section>` +
    tiles([tile('Championship', `${place(at + 1)}<small> of ${table.length}</small>`), tile('Points', me.points), tile('Wins', me.wins)]) +
    `<div class="scroller">${taskList()}${game.cars.length ? carList() : ''}</div>`;
}

// In the playoffs: which race of the round is next and, while you are racing for a place in the next one, how you stand
// against the last driver who would get it (js/preview/playoffs.js).
function roundLine() {
  const now = inPlayoffs() && playoffRace();
  if (!now) return '';
  const {text, gap, short} = now;
  return `<p class="round${gap === null ? '' : short ? ' bad' : ' good'}"><b>${text}</b>${gap === null ? '' : `<span>${gap ? `${plural(Math.abs(gap), 'point')} ${short ? 'out' : 'clear'}` : 'Tied at the cut'}</span>`}</p>`;
}

function seasonEndPanel() {
  const series = SERIES[game.currentSeries], table = getStandings(), pos = getPlayerStandingPos(), me = table[pos - 1];
  const up = series.level < 2 && pos <= series.promotionSpots, down = series.relegationSpots > 0 && pos > table.length - series.relegationSpots;
  return pageTitle('Dashboard', `${series.name}, Year ${game.season.year}`) + `<section class="next"><h2>Season Complete</h2>` +
    (up ? `<p class="flag good">Moving up to the ${SERIES[series.level + 1].name}</p>` : down ? `<p class="flag bad">Moving down to the ${SERIES[series.level - 1].name}</p>` : '') +
    `<button type="button" class="pill go" data-act="offseason" data-key="offseason">Begin Off-Season</button></section>` +
    tiles([tile('Finished', place(pos)), tile('Points', me.points), tile('Wins', me.wins)]) + `<div class="scroller">${taskList()}${game.cars.length ? carList() : ''}</div>`;
}

// Who races, what it costs and what it pays, before the door opens.
const raceEntries = () => shopCars().filter(c => c === playerCar() || hireForCar(c.id));
function weekendPanel() {
  const race = currentRace(), series = SERIES[game.currentSeries], track = TRACKS.find(t => t.id === race.trackId), mine = playerCar();
  const speed = Math.round(track.speedW / (track.speedW + track.handW) * 100), suits = speed > 52 ? ['Speed', speed] : speed < 48 ? ['Handling', 100 - speed] : ['Balance', 50], entries = raceEntries();
  const canDrive = mine && !hireForCar(mine.id), fee = series.entryFee * Math.max(1, entries.length);
  return backTo('backHome', 'Dashboard') + pageTitle('Race Weekend', `${esc(race.trackName)}, race ${race.raceNum} of ${game.season.calendar.length}`) +
    tiles([tile('1st prize', fmt$(series.prize[0])), tile('Track favors', `${suits[0]} <small>${suits[1]}%</small>`)]) +
    (!game.cars.length ? `<div class="acts">${pill('newCar', 'Buy a Car')}</div>` : title('Pick your car') + `<ul class="rows" aria-label="Cars">${shopCars().map(c => {
      const hire = hireForCar(c.id), you = c === mine && canDrive;
      return row({act: 'drive', value: c.id, off: !!hire, pressed: you, lead: carPlate(c), name: esc(c.name),
        small: you ? `Speed ${c.speed}, handling ${c.handling}` : hire ? esc(driverOf(hire.driverId).name) : '<span class="warn">No driver, not racing</span>', end: conditionOf(c)});
    }).join('')}</ul>` +
    ledger([[`Entry fee, ${plural(Math.max(1, entries.length), 'car')}`, fmt$(fee)]]) +
    `<div class="acts">${pill('drive3d', 'Drive Race')}${pill('simulate', 'Simulate Race', {calm: true})}</div>`) + note();
}

// ── Garage ───────────────────────────────────────────────
// Your bays side by side along the top: pick one and the camera goes to it, and that car's pages open under it, on
// the same page you were on. The first empty bay is where the next car goes.
const carDriver = car => { const hire = hireForCar(car.id); return hire ? driverOf(hire.driverId).name : car === playerCar() ? `${game.driverName} (You)` : ''; };
const pickedCar = () => parkedCars()[shop.pick.garage];
const pickedRetired = () => [...(game.retiredCars || [])].reverse();

function bayStrip() {
  const list = parkedCars(), buying = shop.tab.garage === 'buy', empty = Math.max(0, bayCount() - list.length);
  const cars = list.map((c, i) => `<button type="button" class="bay" data-act="bay" data-value="${i}" data-key="bay-${i}" title="${esc(c.name)}" aria-pressed="${!buying && i === shop.pick.garage}">
    ${carPlate(c)}<b>${esc(c.name)}</b><small>${stored(c) ? 'In storage' : esc(carDriver(c)) || '<span class="warn">No driver</span>'}</small>${conditionBar(c)}</button>`);
  const open = Array.from({length: empty}, (_, k) => k ? '<div class="bay open"><small>Empty bay</small></div>'
    : `<button type="button" class="bay open" data-act="newCar" data-key="bay-buy" aria-pressed="${buying}">${icon('plus')}<b>Buy a Car</b><small>${fmt$(carClass().buyCost)}</small></button>`);
  return `<div class="bays" role="group" aria-label="Your cars" style="--n:${Math.max(2, list.length + empty)}">${[...cars, ...open].join('')}</div>`;
}

function garagePanel() {
  const tab = shop.tab.garage, car = pickedCar();
  if (tab === 'retired') return retiredPanel();
  if (tab === 'buy' && game.cars.length < bayCount()) return buyPanel();
  if (!car) { shop.tab.garage = game.cars.length < bayCount() ? 'buy' : 'cars'; return game.cars.length < bayCount() ? buyPanel() : pageTitle('Garage') + bayStrip(); }
  if (stored(car) || !['upgrades', 'paint'].includes(tab)) shop.tab.garage = 'cars';
  const page = {cars: carPanel, upgrades: upgradesPanel, paint: paintPanel}[shop.tab.garage];
  return pageTitle('Garage') + bayStrip() + (stored(car) ? '' : tabs('garage', [['cars', 'Overview'], ['upgrades', 'Upgrades'], ['paint', 'Paint Booth']])) + page(car);
}

function buyPanel() {
  const cls = carClass(), {speed, handling, reliability} = cls.baseStats;
  return pageTitle('Garage') + bayStrip() + `<h2 class="title">${esc(inPreview ? makerCarName(makerCar(SERIES[game.currentSeries].id, game.maker)) : cls.name)}</h2>` + tiles([tile('Speed', speed), tile('Handling', handling), tile('Reliability', reliability)]) +
    `<div class="inputs"><label class="field"><span>Car name</span><input id="new-name" data-key="new-name" type="text" maxlength="30" autocomplete="off" value="${esc(`${game.teamName} ${game.cars.length + 1}`)}"></label></div>` +
    ledger([['Resale value', fmt$(cls.sellValue)]]) + `<div class="acts">${pill('buy', 'Buy Car', {price: fmt$(cls.buyCost)})}</div>` + note();
}

const ratings = car => `<div class="bars">${['speed', 'handling', 'reliability'].map(k => bar(k[0].toUpperCase() + k.slice(1), car[k], '')).join('')}</div>`;

// The car's health first, with its repair right beside it; then what it is and who drives it.
function carPanel(car) {
  const bill = carRepairCost(car), all = game.cars.reduce((n, c) => n + carRepairCost(c), 0), health = raceFeatureRules(game.difficulty, game.raceRules).damage, logo = tierContracts('primary')[0];
  const swap = !stored(car) && car !== ownCar(), retired = game.retiredCars?.length;
  return `<div class="scroller">` +
    `<div class="health">${conditionBar(car)}${bill ? smallPill('repair', `Repair<span class="price">${fmt$(bill)}</span>`, car.id) : ''}</div>` + ratings(car) +
    ledger([inPreview && ['Model', makerCarName(makerCar(SERIES[game.currentSeries].id, game.maker))], ['Driver', stored(car) ? 'In storage' : esc(carDriver(car)) || '<span class="warn">None</span>'], ['Wins', car.races ? `${car.wins} in ${plural(car.races, 'race')}` : 'Not raced yet'], ['Parts fitted', `${car.appliedUpgrades.length} of ${UPGRADE_TIERS.length * tierCapacity()}`], ['Hood sponsor', logo ? esc(sponsorCompany(logo.companyId).name) : 'None'], health && ['Lifetime health', `${Math.ceil(car.lifetimeHealth * 10) / 10}%`]]) +
    (swap ? `<div class="acts">${pill('switchCar', 'Drive This Car', {calm: true})}</div>` : '') + note() +
    minor([all > bill && ['repairAll', `Repair All ${fmt$(all)}`], game.cars.length > 1 && ['sell', `Sell for ${fmt$(Math.round(CAR_CLASSES[car.classId].sellValue * car.condition / 100))}`], ['retire', 'Retire Car'], ['tab', `Retired Cars${retired ? ` (${retired})` : ''}`, 'retired']]) + `</div>`;
}

const partGain = effect => Object.entries(effect).map(([k, v]) => `+${v} ${k[0].toUpperCase() + k.slice(1)}`).join('  ');

function upgradesPanel(car) {
  const cls = CAR_CLASSES[car.classId], tier = shop.pick.tier, cap = tierCapacity(), plan = planAllCarUpgrades(car);
  const fitted = tierInstalled(car, tier, cls), full = fitted >= cap, open = tierUnlocked(car, tier, cls);
  return ratings(car) +
    segments('Tier', 'tier', UPGRADE_TIERS.map(t => [t.tier, `${tierUnlocked(car, t.tier, cls) ? '' : icon('lock')}${t.name}`, t.tier === tier])) +
    title(open ? 'Parts' : `Fit ${MAX_PER_TIER} ${UPGRADE_TIERS[tier - 2].name} parts to unlock`, `${fitted} of ${cap} slots used`) +
    `<ul class="rows" aria-label="Parts">${cls.upgrades.filter(u => u.tier === tier).map(u => {
      const has = car.appliedUpgrades.includes(u.id);
      return row({act: 'part', value: u.id, off: has || full || !open, name: u.name, small: partGain(u.effect), end: has ? '<span class="good">Fitted</span>' : !open ? icon('lock') : full ? 'Tier full' : fmt$(u.cost)});
    }).join('')}</ul>
    <div class="acts">${plan.parts.length ? pill('fit', 'Upgrade All', {price: fmt$(plan.cost)}) : pill('fit', 'Fully Upgraded', {off: true})}</div>` + note();
}

// ── Paint Booth ──────────────────────────────────────────
const PAINT_COLORS = ['#c91f39', '#7c1526', '#ef6c21', '#e3a91f', '#2f9a4c', '#14604a', '#2f6fc4', '#1d2f63', '#6a3fb0', '#f5f5f2', '#9aa2a9', '#252b33', '#e2559b'];
const TRIM_COLORS = ['#f2f3e9', '#202630', '#c91f39', '#e3a91f', '#2f6fc4', '#2f9a4c'], STRIPE_COLORS = [...TRIM_COLORS, '#5000e6'];
const COLOR_NAMES = {'#c91f39': 'Red', '#7c1526': 'Maroon', '#ef6c21': 'Orange', '#e3a91f': 'Gold', '#2f9a4c': 'Green', '#14604a': 'Dark green', '#2f6fc4': 'Blue', '#1d2f63': 'Navy', '#6a3fb0': 'Purple', '#f5f5f2': 'White', '#9aa2a9': 'Silver', '#252b33': 'Black', '#e2559b': 'Pink', '#f2f3e9': 'White', '#58a6ff': 'Sky', '#202630': 'Black', '#5000e6': 'Violet'};
// Ready-made colors, then one swatch that opens the full color picker.
function swatches(act, label, current, colors) {
  const own = current && !colors.includes(current) ? current : '';
  return `<div class="swatches" role="group" aria-label="${label}">${colors.map(c =>
    `<button type="button" class="swatch" style="--c:${c};--k:${inkOn(c)}" data-act="${act}" data-value="${c}" data-key="${act}-${c}" aria-pressed="${c === current}" aria-label="${label} ${COLOR_NAMES[c] || c}">${icon('check')}</button>`).join('')
    }<label class="swatch mix" style="${own ? `--c:${own};--k:${inkOn(own)}` : ''}" data-on="${!!own}">${icon(own ? 'check' : 'plus')}<input type="color" data-mix="${act}" data-key="${act}-mix" value="${own || current || colors[0]}" aria-label="${label} custom color"></label></div>`;
}

function paintPanel(car) {
  const look = carAppearance(car);
  const part = (name, body, end = '') => `<section class="coat"><h2>${name}${end}</h2>${body}</section>`;
  const foot = note() + (game.cars.length > 1 ? minor([['copyPaint', 'Copy Paint to All Cars']]) : '');
  // Only the Version 1.0 Preview has rims to choose (js/preview/rims.js).
  const sides = typeof paintSides === 'function' ? paintSides() : '';
  if (sides && paintAt === 'rims') return sides + rimPage(car) + foot;
  return sides + `<div class="paint">` +
    `<div class="inputs"><label class="field short"><span>Number</span><input class="number" id="number" data-key="number" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(car.number)}"></label>
      <label class="field"><span>Car name</span><input id="car-name" data-key="car-name" type="text" maxlength="30" autocomplete="off" value="${esc(car.name)}"></label></div>` +
    part('Body', swatches('body', 'Body', car.color, PAINT_COLORS)) +
    part('Stripes', look.stripes ? swatches('stripe', 'Stripe', look.stripeColor, STRIPE_COLORS) : '', `<button type="button" class="switch" role="switch" aria-checked="${!!look.stripes}" aria-label="Stripes" data-act="stripes" data-key="stripes"><i></i></button>`) +
    part('Number color', swatches('ink', 'Number', look.numberColor, TRIM_COLORS)) +
    `</div>` + foot;
}

function retiredPanel() {
  const list = pickedRetired(), car = list[shop.pick.retired] || list[0], head = backTo('backToCars', 'Garage') + pageTitle('Retired Cars', car ? '' : 'None yet');
  if (!car) return head;
  const cls = CAR_CLASSES[car.classId], parts = (car.appliedUpgrades || []).map(id => cls?.upgrades.find(u => u.id === id)?.name).filter(Boolean);
  return head + `<ul class="rows" aria-label="Retired cars">${list.map((c, i) => row({act: 'retired', value: i, pressed: c === car, lead: carPlate(c), name: esc(c.name), small: `Year ${c.retiredYear}, race ${c.retiredRace}`, end: plural(c.wins, 'win')})).join('')}</ul><div class="scroller">` +
    tiles([tile('Races', car.races), tile('Wins', car.wins), tile('Points', car.totalPoints || 0)]) +
    ledger([['Class', cls?.name || car.classId], ['Last driver', esc(car.lastDriver || 'Not recorded')], ['Lifetime health', `${Math.round(car.lifetimeHealth ?? 0)}%`], ['Condition', `${Math.round(car.condition)}%`], ['Speed', car.speed], ['Handling', car.handling], ['Reliability', car.reliability], ['Parts', parts.length ? esc(parts.join(', ')) : 'None']]) + `</div>`;
}

// ── Team ─────────────────────────────────────────────────
// Who you have is always beside who you could hire.
const raceStyle = d => d.aggression >= 75 ? 'aggressive' : d.aggression <= 50 ? 'measured' : 'balanced';
const sides = (...list) => `<div class="sides">${list.map(([name, body, end]) => `<section>${title(name, end)}${body}</section>`).join('')}</div>`;
const person = ({name, rating, small, mood, foot, button, find}) => `<li class="person"${find === undefined ? '' : ` data-name="${esc(find)}"`}><p class="who"><b>${name}</b><small>${small}</small></p><span class="ovr">${rating}<small>OVR</small></span>${mood === undefined ? '' : moodBar(mood)}<p class="pay">${foot}</p>${button || ''}</li>`;
const smallPill = (act, text, value, {off, calm} = {}) => `<button type="button" class="pill small${calm ? ' calm' : ''}" data-act="${act}" data-value="${esc(value)}" data-key="${act}-${esc(value)}"${off ? ' disabled' : ''}>${text}</button>`;
// Someone you cannot sign yet: a gray Hire with a lock. The reason is read out, and shown on the card when it is reputation.
const hirePill = c => c.stop ? `<button type="button" class="pill small locked" data-key="offer-${esc(c.key)}" disabled aria-label="Hire, locked: ${esc(c.stop)}" title="${esc(c.stop)}">Hire${icon('lock')}</button>` : smallPill('offer', 'Hire', c.key);

function teamPanel() {
  const staff = shop.tab.team === 'staff', crew = crewMembers(), some = (list, name) => list.length ? moodBar(averageMorale(list), name) : `<span class="bar-line none"><span>${name}</span><i style="--v:0"></i><b>&ndash;</b></span>`;
  return pageTitle('Team') + `<div class="crew-bar">${segments('Team', 'tab', [['drivers', 'Drivers', !staff], ['staff', 'Support Staff', staff]])}
    <div class="moods" role="group" aria-label="Morale">${some(crew, 'Team morale')}${some(game.hiredDrivers, 'Drivers')}${some(game.staff, 'Support staff')}</div></div>` + (staff ? staffSides() : driverSides()) + note();
}

function driverSides() {
  const mine = ownCar(), seats = freeCars(), open = seats.length, {name, sort} = shop.find;
  const yours = person({name: `${esc(game.driverName)} <em>You</em>`, rating: Math.round(game.playerSkill), small: mine ? `#${esc(mine.number)} ${esc(mine.name)}` : 'No car', foot: `${plural(getStandings().find(e => e.id === 'player').wins, 'win')} this season`}) + game.hiredDrivers.map(h => {
    const d = driverOf(h.driverId), car = game.cars.find(c => c.id === h.carId), skill = hiredDriverSkill(h), gain = Math.floor(skill) - Math.floor(h.startSkill ?? d.skill);
    return person({name: esc(d.name), rating: `${Math.floor(skill)}${gain > 0 ? `<sup>+${gain}</sup>` : ''}`, small: car ? `#${esc(car.number)} ${esc(car.name)}` : '<span class="warn">No car</span>', mood: crewMorale(h),
      foot: `${fmt$(h.weeklyCost)} each race<br>Potential ${hiredDriverPotential(h, d)}, ${raceStyle(d)}`, button: (!car && open ? smallPill('seat', 'Give Car', h.driverId) : '') + smallPill('release', 'Release', h.driverId, {calm: true})});
  }).join('');
  const list = hireList(), wanted = name.trim().toLowerCase();
  const recruits = list.map(c => person({name: esc(c.name), rating: c.skill, small: c.small, foot: `${fmt$(c.fee)} to sign<br>${fmt$(c.pay)} each race${c.rep ? `<br><span class="warn">Needs ${c.rep} reputation</span>` : ''}`, find: c.name.toLowerCase(), button: hirePill(c)}).replace('<li', wanted && !c.name.toLowerCase().includes(wanted) ? '<li hidden' : '<li')).join('');
  const full = game.cars.length >= bayCount();
  return sides(['Your Drivers', `<ul class="people" aria-label="Your drivers">${yours}</ul>`, open ? plural(open, 'open seat') : 'No open seats'],
    ['Recruit Drivers', (open ? '' : `<p class="block">${full ? `Every car has a driver.${bayCount() < 4 ? ` The ${SERIES[shop.level + 1].name} has room for ${bayCount() + 1} cars.` : ''}` : `You need another car first.${smallPill('newCar', 'Buy a Car', '')}`}</p>`) +
      `<div class="inputs"><label class="field"><span class="sr">Find a driver</span><input id="find-name" data-key="find-name" type="search" placeholder="Find a driver" autocomplete="off" value="${esc(name)}"></label>${select('find-sort', 'Sort by', [['skill', 'Highest OVR'], ['potential', 'Highest potential'], ['price', 'Lowest price']], sort, true)}</div>
      <ul class="people" aria-label="Drivers to hire">${recruits}</ul>`, `${list.length} available`]);
}

function staffSides() {
  const role = shop.find.role, list = hireList('staff'), roleOf = id => STAFF_TYPES.find(t => t.id === id).name;
  const yours = game.staff.map(s => person({name: esc(s.name), rating: Math.floor(s.overall || 79), small: roleOf(s.typeId), mood: crewMorale(s), foot: `${fmt$(s.weeklyCost)} each race<br>${esc(staffBenefitText(s))}`, button: smallPill('release', 'Release', s.id, {calm: true})})).join('');
  return sides(['Your Staff', yours ? `<ul class="people" aria-label="Your staff">${yours}</ul>` : '<p class="block">Nobody hired yet.</p>', game.staff.length],
    ['Recruit Staff', `<div class="inputs">${select('find-role', 'Role', [['all', 'All roles'], ...STAFF_TYPES.map(t => [t.id, t.name])], role, true)}</div>
      <ul class="people" aria-label="Staff to hire">${list.map(c => person({name: esc(c.name), rating: c.skill, small: c.small, foot: `${fmt$(c.fee)} to sign, ${fmt$(c.pay)} each race<br>${esc(staffBenefitText(c.staff))}`, button: hirePill(c)})).join('')}</ul>`, `${list.length} available`]);
}

// Everyone who is not on the team yet, and what stands in the way of signing them.
// stop is why someone cannot be signed yet. A missing car is said once, above the list.
function hireList(who = 'drivers') {
  const {sort, role} = shop.find;
  if (who === 'staff') return STAFF_CANDIDATES.filter(c => !game.staff.some(s => s.candidateId === c.id) && (role === 'all' || c.typeId === role)).sort((a, b) => b.overall - a.overall).map(c => {
    const type = STAFF_TYPES.find(t => t.id === c.typeId), pay = staffSalary(c), word = game.staff.filter(s => s.typeId === type.id).length >= type.max ? 'Role filled' : game.money < pay * 4 ? 'Not enough cash' : '';
    return {key: c.id, name: c.name, small: type.name, skill: c.overall, pay, fee: pay * 4, type, staff: c, word, stop: word};
  });
  const seats = freeCars().length, order = {skill: (a, b) => b.skill - a.skill, potential: (a, b) => b.potential - a.potential || b.skill - a.skill, price: (a, b) => a.weeklyCost - b.weeklyCost};
  return HIREABLE_DRIVERS.filter(d => !game.hiredDrivers.some(h => h.driverId === d.id)).sort(order[sort]).map(d => {
    const rep = game.reputation < (d.minReputation || 0) ? d.minReputation : 0, word = game.hiredDrivers.length >= MAX_HIRED_DRIVERS ? 'Team full' : rep ? `Needs ${rep} reputation` : game.money < d.weeklyCost * 4 ? 'Not enough cash' : '';
    return {key: d.id, name: d.name, small: `Potential ${d.potential}, ${raceStyle(d)}`, skill: d.skill, pay: driverRecruitSalary(d), fee: d.weeklyCost * 4, driver: d, rep, word, stop: word || (seats ? '' : 'No free car')};
  });
}
