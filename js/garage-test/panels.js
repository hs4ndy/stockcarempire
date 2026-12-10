// The screens. Each one is a headline, a list to pick from, the numbers for what you
// picked, and one action. Every figure comes from the game's own rules.
// Race, Garage and Team are here; Office, Sponsors, Standings and Trophies are in records.js.
const PLACES = {race: 'Race', garage: 'Garage', team: 'Team', office: 'Office', sponsors: 'Sponsors', standings: 'Standings', trophies: 'Trophies'};
const $ = selector => document.querySelector(selector);
const stillness = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 900px)');
const shop = {
  level: 0, place: 'race', glide: true, note: '',
  tab: {race: 'home', garage: 'cars', team: 'drivers', office: 'money', sponsors: 'offers', standings: 'standings', trophies: 'case'},
  pick: {},
  find: {who: 'drivers', name: '', sort: 'skill', role: 'all'},
  cups: {kind: 'all', series: 'all'},
};
const freshPicks = () => ({garage: 0, tier: 1, drivers: 'player', staff: null, hire: null, loan: 'ln_std', cause: CHARITY_CAUSES[0].id, sponsors: null, trophies: 0, retired: 0, fame: 0});
shop.pick = freshPicks();

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const place = n => n + ordinal(n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = n => `${n < 0 ? '&minus;' : '+'}${fmt$(Math.abs(n))}`;
const SHOP_BAYS = [2, 3, 4];
const bayCount = () => SHOP_BAYS[shop.level];
const playerCar = () => game.cars.find(c => c.assignedDriverId === 'player') || game.cars.find(c => !hireForCar(c.id)) || game.cars[0];
const teamColor = () => playerCar()?.color || '#c91f39';
// Your own car always has the first bay, so it is the one that drives out.
const parkedCars = () => { const mine = playerCar(); return mine ? [mine, ...game.cars.filter(c => c !== mine)] : []; };
const freeCars = () => game.cars.filter(c => c.assignedDriverId !== 'player' && !hireForCar(c.id));
const carClass = () => CAR_CLASSES[SERIES[game.currentSeries].carClass];
const driverOf = id => HIREABLE_DRIVERS.find(d => d.id === id);

// Black or white lettering, whichever reads better on a color.
const lightOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [lightOf(a), lightOf(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
const inkOn = hex => contrast(hex, '#101215') > contrast(hex, '#ffffff') ? '#101215' : '#ffffff';

// ── Building blocks ──────────────────────────────────────
// The longest word sets the headline size, so track and car names always fit the column.
// Busy screens keep it to one line or two.
const headline = (text, lines) => `<h1 style="--n:${Math.max(6, ...(lines === 1 ? [String(text)] : lines === 2 ? splitName(String(text)) : String(text).split(/\s+/)).map(w => w.length * (lines === 1 ? 1.07 : 1)))}">${esc(text)}</h1>`;
const tile = (label, value, kind = '') => `<div class="tile ${kind}"><dt>${label}</dt><dd>${value}</dd></div>`;
const tiles = list => `<dl class="tiles">${list.filter(Boolean).join('')}</dl>`;
// Plain lines of label and figure. A line marked 'total' closes the sum.
const ledger = (list, label) => `<dl class="ledger"${label ? ` aria-label="${label}"` : ''}>${list.filter(Boolean).map(([name, value, tone = '']) => `<div class="${tone}"><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
const title = (text, end = '') => `<h2 class="title">${text}${end ? `<span>${end}</span>` : ''}</h2>`;
const tabs = (where, list) => `<div class="tabs" role="tablist" aria-label="${PLACES[where]}">${list.map(([id, name, count]) =>
  `<button type="button" role="tab" data-act="tab" data-value="${id}" data-key="tab-${id}" aria-selected="${shop.tab[where] === id}">${name}${count ? `<span class="count">${count}</span>` : ''}</button>`).join('')}</div>`;
const segments = (label, act, list) => `<div class="segments" role="group" aria-label="${label}">${list.map(([value, text, on]) =>
  `<button type="button" data-act="${act}" data-value="${value}" data-key="${act}-${value}" aria-pressed="${!!on}">${text}</button>`).join('')}</div>`;
// A row with an action is a button; one that only shows a figure is plain text.
const row = ({act, value, pressed, off, dull, lead = '', name, small, end = '', endSmall, attrs = ''}) => {
  const inside = `${lead}<span class="name">${name}${small ? `<small>${small}</small>` : ''}</span><span class="value">${end}${endSmall ? `<small>${endSmall}</small>` : ''}</span>`;
  return `<li${attrs}>${act && !off ? `<button type="button" class="row${dull ? ' dull' : ''}${lead ? '' : ' bare'}" data-act="${act}" data-value="${esc(value)}" data-key="${act}-${esc(value)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${inside}</button>` : `<div class="row still${lead ? '' : ' bare'}">${inside}</div>`}</li>`;
};
const pill = (act, text, {price, calm, value = '', off} = {}) => `<button type="button" class="pill ${calm ? 'calm' : ''}" data-act="${act}" data-value="${esc(value)}" data-key="${act}${calm ? '-' + esc(value) : ''}"${off ? ' disabled' : ''}>${text}${price ? `<span class="price">${price}</span>` : ''}</button>`;
const minor = list => { const some = list.filter(Boolean); return some.length ? `<div class="minor">${some.map(([act, text, value = '']) => `<button type="button" data-act="${act}" data-value="${esc(value)}" data-key="${act}-minor">${text}</button>`).join('')}</div>` : ''; };
const select = (id, label, list, chosen, hidden) => `<label class="field${hidden ? ' bare' : ''}"><span${hidden ? ' class="sr"' : ''}>${label}</span><select id="${id}" data-key="${id}">${list.map(([value, text]) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
const note = () => `<p class="note" role="alert">${esc(shop.note)}</p>`;
const carPlate = car => `<span class="no" style="background:${car.color};color:${inkOn(car.color)}">${esc(car.number)}</span>`;
const conditionTone = n => n >= 85 ? 'good' : n >= 60 ? 'warn' : 'bad';
const conditionOf = car => `<span class="${conditionTone(car.condition)}">${Math.round(car.condition)}%</span>`;

// ── Race ─────────────────────────────────────────────────
// Whoever is closest to you on points.
function rivalEntry() {
  const table = getStandings(), at = table.findIndex(e => e.id === 'player');
  const near = [at - 1, at + 1].filter(i => table[i]).sort((a, b) => Math.abs(table[a].points - table[at].points) - Math.abs(table[b].points - table[at].points))[0];
  const entry = table[near], car = game.season.aiTeams.flatMap(t => t.cars).find(c => c.id === entry.id) || game.cars.find(c => c.id === entry.id);
  return {at: at + 1, points: table[at].points, pos: near + 1, rival: entry.points, name: whoIs(entry).team || entry.name, number: car?.number ?? ''};
}

function shopTasks() {
  const jobs = [], worn = parkedCars().filter(c => c.races > 0 && c.condition < 100), {offers} = game.sponsorship;
  if (ensureTrophies().some(t => t.unclaimed)) jobs.push({act: 'claim', icon: 'cup', name: 'Claim your trophy'});
  if (game.pendingSeasonNews) jobs.push({act: 'seasonNews', icon: 'offer', name: 'Read Season News'});
  if (!game.cars.length) jobs.push({go: 'garage', pick: 0, tab: 'cars', icon: 'bay', name: 'Buy a car'});
  for (const loan of getLoans()) if (loan.racesLeft <= 2) jobs.push({go: 'office', tab: 'loans', icon: 'loan', name: loan.racesLeft > 0 ? `Pay back ${fmt$(loan.balance)}` : 'Loan is late', end: loan.racesLeft > 0 ? `<span class="warn">${plural(loan.racesLeft, 'race')} left</span>` : `<span class="bad">${fmt$(loan.balance)}</span>`});
  if (worn.length) jobs.push({go: 'garage', pick: parkedCars().indexOf(worn[0]), tab: 'cars', icon: 'repair', name: worn.length === 1 ? `Repair #${esc(worn[0].number)}` : `Repair ${worn.length} cars`, end: worn.length === 1 ? conditionOf(worn[0]) : fmt$(worn.reduce((n, c) => n + carRepairCost(c), 0))});
  if (offers.length) jobs.push({go: 'sponsors', tab: 'offers', icon: 'offer', name: plural(offers.length, 'sponsor offer'), end: sponsorUnread() ? `${sponsorUnread()} new` : ''});
  for (const h of game.hiredDrivers) if (!game.cars.some(c => c.id === h.carId)) jobs.push({go: 'team', pick: h.driverId, tab: 'drivers', icon: 'crew', name: `${esc(driverOf(h.driverId).name)} needs a car`});
  for (const m of crewMembers()) if (crewMorale(m) < 45) jobs.push({go: 'team', pick: crewKey(m), tab: m.driverId ? 'drivers' : 'staff', icon: 'crew', name: `${esc(crewName(m))} is unhappy`});
  if (game.cars.length && game.cars.length < bayCount()) jobs.push({go: 'garage', pick: game.cars.length, tab: 'cars', icon: 'bay', name: `Bay ${game.cars.length + 1} is empty`});
  return jobs.slice(0, 4);
}

const taskList = () => `<ul class="tasks" aria-label="To do">${shopTasks().map((job, i) => `<li><button type="button" class="row" data-act="job" data-value="${i}" data-key="job-${i}">${icon(job.icon)}<span class="name">${job.name}</span><span class="value">${job.end || ''}</span></button></li>`).join('')}</ul>`;

function duel() {
  const r = rivalEntry(), car = playerCar();
  const line = (cls, number, name, points, pos) => `<li class="${cls}"><span class="no">${esc(number)}</span><b>${esc(name)}</b><span class="pts">${points} pts</span><span class="pos">${place(pos)}</span></li>`;
  return `<ul class="duel" aria-label="Championship">${line('you', car?.number ?? '', game.teamName, r.points, r.at)}${line('', r.number, r.name, r.rival, r.pos)}</ul>`;
}

function racePanel() {
  if (isSeasonOver()) return seasonEndPanel();
  if (shop.tab.race === 'weekend') return weekendPanel();
  const race = currentRace();
  return headline(race.trackName) + `<p class="sub">Race ${race.raceNum} of ${game.season.calendar.length}, Year ${game.season.year}</p>` + duel() +
    `<button type="button" class="pill go" data-act="weekend" data-key="weekend">Go Racing</button>` + taskList();
}

function seasonEndPanel() {
  const series = SERIES[game.currentSeries], table = getStandings(), pos = getPlayerStandingPos(), me = table[pos - 1];
  const up = series.level < 2 && pos <= series.promotionSpots, down = series.relegationSpots > 0 && pos > table.length - series.relegationSpots;
  return headline('Season Complete') + `<p class="sub">${series.name}, Year ${game.season.year}</p>` +
    tiles([tile('Finished', place(pos), 'team'), tile('Points', me.points), tile('Wins', me.wins)]) +
    (up ? `<p class="flag good">Moving up to the ${SERIES[series.level + 1].name}</p>` : down ? `<p class="flag bad">Moving down to the ${SERIES[series.level - 1].name}</p>` : '') +
    `<button type="button" class="pill go" data-act="offseason" data-key="offseason">Begin Off-Season</button>` + taskList();
}

// Who races, what it costs and what it pays, before the door opens.
const raceEntries = () => game.cars.filter(c => c === playerCar() || hireForCar(c.id));
function weekendPanel() {
  const race = currentRace(), series = SERIES[game.currentSeries], track = TRACKS.find(t => t.id === race.trackId), mine = playerCar();
  const speed = Math.round(track.speedW / (track.speedW + track.handW) * 100), suits = speed > 52 ? ['Speed', speed] : speed < 48 ? ['Handling', 100 - speed] : ['Balance', 50], entries = raceEntries();
  const canDrive = mine && !hireForCar(mine.id), fee = series.entryFee * Math.max(1, entries.length);
  return headline(race.trackName) + `<p class="sub">Race ${race.raceNum} of ${game.season.calendar.length}</p>` +
    tiles([tile('1st prize', fmt$(series.prize[0]), 'team'), tile('Track favors', `${suits[0]} <small>${suits[1]}%</small>`)]) +
    (!game.cars.length ? `<div class="acts">${pill('newCar', 'Buy a Car')}</div>` : title('Your car') + `<ul class="rows" aria-label="Cars">${parkedCars().map(c => {
      const hire = hireForCar(c.id), you = c === mine && canDrive;
      return row({act: 'drive', value: c.id, off: !!hire, pressed: you, lead: carPlate(c), name: esc(c.name),
        small: you ? `Speed ${c.speed}, handling ${c.handling}` : hire ? esc(driverOf(hire.driverId).name) : '<span class="warn">No driver, not racing</span>', end: conditionOf(c)});
    }).join('')}</ul>` +
    ledger([[`Entry fee, ${plural(Math.max(1, entries.length), 'car')}`, fmt$(fee)]]) +
    `<div class="acts">${pill('drive3d', 'Drive Race')}${pill('simulate', 'Simulate Race', {calm: true})}</div>`) + note() + minor([['tab', 'Back', 'home']]);
}

// ── Garage ───────────────────────────────────────────────
const garageTabs = () => tabs('garage', [['cars', 'Cars'], ['upgrades', 'Upgrades'], ['paint', 'Paint'], ['retired', 'Retired', game.retiredCars?.length]]);
const carDriver = car => { const hire = hireForCar(car.id); return hire ? `${driverOf(hire.driverId).name}, skill ${Math.floor(hiredDriverSkill(hire))}` : car === playerCar() ? `${game.driverName}, skill ${Math.round(game.playerSkill)}` : ''; };
const pickedCar = () => parkedCars()[shop.pick.garage];
const pickedRetired = () => [...(game.retiredCars || [])].reverse();

function garagePanel() {
  const list = parkedCars();
  shop.pick.garage = clamp(shop.pick.garage, 0, Math.min(list.length, MAX_TEAM_CARS - 1));
  const car = pickedCar();
  if (shop.tab.garage === 'retired') return retiredPanel();
  if (!car) shop.tab.garage = 'cars';
  if (car && shop.tab.garage === 'upgrades') return upgradesPanel(car);
  if (car && shop.tab.garage === 'paint') return paintPanel(car);
  const cls = carClass();
  const rows = list.map((c, i) => row({act: 'bay', value: i, pressed: i === shop.pick.garage, lead: carPlate(c), name: esc(c.name), small: esc(carDriver(c)) || '<span class="warn">No driver</span>', end: conditionOf(c)})).join('') +
    (list.length < MAX_TEAM_CARS ? row({act: 'bay', value: list.length, pressed: !car, lead: icon('bay'), name: 'Buy a Car', small: `${list.length} of ${MAX_TEAM_CARS} cars`, end: fmt$(cls.buyCost)}) : '');
  const top = headline(car ? car.name : `New ${cls.name}`, car ? 2 : 1) + garageTabs() + `<ul class="rows" aria-label="Cars">${rows}</ul>`;
  if (!car) {
    const {speed, handling, reliability} = cls.baseStats;
    return top + tiles([tile('Speed', speed), tile('Handling', handling), tile('Reliability', reliability)]) +
      `<div class="inputs"><label class="field"><span>Car name</span><input id="new-name" data-key="new-name" type="text" maxlength="30" autocomplete="off" value="${esc(`${game.teamName} ${list.length + 1}`)}"></label></div>` + ledger([['Resale value', fmt$(cls.sellValue)]]) +
      `<div class="acts">${pill('buy', 'Buy Car', {price: fmt$(cls.buyCost)})}</div>` + note();
  }
  const bill = carRepairCost(car), worn = game.cars.filter(c => c.condition < 100), all = worn.reduce((n, c) => n + carRepairCost(c), 0);
  const health = raceFeatureRules(game.difficulty, game.raceRules).damage;
  return top + tiles([tile('Rating', Math.round((car.speed + car.handling + car.reliability) / 3), 'team'), tile('Speed', car.speed), tile('Handling', car.handling), tile('Reliability', car.reliability)]) +
    ledger([['Races', car.races], ['Wins', car.wins], ['Parts fitted', `${car.appliedUpgrades.length} of ${UPGRADE_TIERS.length * tierCapacity()}`], health && ['Lifetime health', `${Math.ceil(car.lifetimeHealth * 10) / 10}%`]]).replace('"ledger"', '"ledger split"') +
    `<div class="acts">${bill ? pill('repair', 'Repair', {price: fmt$(bill)}) : pill('repair', 'Full Condition', {off: true})}${worn.length > 1 || (worn.length && !bill) ? pill('repairAll', 'Repair All', {calm: true, price: fmt$(all)}) : ''}</div>` + note() +
    minor([list.length > 1 && ['sell', `Sell for ${fmt$(Math.round(CAR_CLASSES[car.classId].sellValue * car.condition / 100))}`], ['retire', 'Retire Car']]);
}

const partGain = effect => Object.entries(effect).map(([k, v]) => `+${v} ${k[0].toUpperCase() + k.slice(1)}`).join('  ');
const meters = car => `<div class="meters">${['speed', 'handling', 'reliability'].map(k =>
  `<div class="meter"><span>${k[0].toUpperCase() + k.slice(1)}</span><i style="--v:${car[k]}"></i><output>${car[k]}</output></div>`).join('')}</div>`;

function upgradesPanel(car) {
  const cls = CAR_CLASSES[car.classId], tier = shop.pick.tier, cap = tierCapacity(), plan = planAllCarUpgrades(car), about = UPGRADE_TIERS.find(t => t.tier === tier);
  const fitted = tierInstalled(car, tier, cls), full = fitted >= cap, open = tierUnlocked(car, tier, cls);
  return headline(car.name, 1) + garageTabs() + meters(car) +
    segments('Tier', 'tier', UPGRADE_TIERS.map(t => [t.tier, `${tierUnlocked(car, t.tier, cls) ? '' : icon('lock')}${t.name}`, t.tier === tier])) +
    `<p class="about"><span>${open ? about.blurb : `Fit ${MAX_PER_TIER} ${UPGRADE_TIERS[tier - 2].name} parts to unlock.`}</span><b>${fitted} of ${cap}</b></p>
    <ul class="rows" aria-label="Parts">${cls.upgrades.filter(u => u.tier === tier).map(u => {
      const has = car.appliedUpgrades.includes(u.id);
      return row({act: 'part', value: u.id, off: has || full || !open, name: u.name, small: partGain(u.effect), end: has ? '<span class="good">Fitted</span>' : !open ? icon('lock') : full ? 'Tier full' : fmt$(u.cost)});
    }).join('')}</ul>
    <div class="acts">${plan.parts.length ? pill('fit', plan.parts.length === 1 ? 'Upgrade All' : `Upgrade All, ${plan.parts.length} Parts`, {price: fmt$(plan.cost)}) : pill('fit', 'Fully Upgraded', {off: true})}</div>` + note();
}

const PAINT_COLORS = ['#c91f39', '#f5f5f2', '#252b33', '#2f6fc4', '#2f9a4c', '#e3a91f', '#ef6c21'];
const COLOR_NAMES = {'#c91f39': 'Red', '#f5f5f2': 'White', '#252b33': 'Black', '#2f6fc4': 'Blue', '#2f9a4c': 'Green', '#e3a91f': 'Gold', '#ef6c21': 'Orange', '#f2f3e9': 'White', '#58a6ff': 'Sky', '#202630': 'Black'};
// Ready-made colors, then one swatch that opens the full color picker.
function swatches(act, label, current, colors, extra = '') {
  const own = current && !colors.includes(current) ? current : '';
  return `<fieldset><legend>${label}</legend><div class="swatches">${extra}${colors.map(c =>
    `<button type="button" class="swatch" style="--c:${c};--k:${inkOn(c)}" data-act="${act}" data-value="${c}" data-key="${act}-${c}" aria-pressed="${c === current}" aria-label="${label} ${COLOR_NAMES[c] || c}">${icon('check')}</button>`).join('')
    }<label class="swatch mix" style="${own ? `--c:${own};--k:${inkOn(own)}` : ''}" data-on="${!!own}">${icon(own ? 'check' : 'plus')}<input type="color" data-mix="${act}" data-key="${act}-mix" value="${own || current || colors[0]}" aria-label="${label} custom color"></label></div></fieldset>`;
}

function paintPanel(car) {
  const look = carAppearance(car), logo = game.sponsorship.contracts.find(c => sponsorCompany(c.companyId).tier === 'primary');
  return headline(car.name, 1) + garageTabs() + `<div class="paint">
    ${swatches('body', 'Body', car.color, PAINT_COLORS)}
    ${swatches('stripe', 'Stripes', look.stripes ? look.stripeColor : '', ['#f2f3e9', '#202630', '#c91f39', '#2f6fc4', '#e3a91f'],
      `<button type="button" class="swatch off" data-act="stripe" data-value="" data-key="stripe-none" aria-pressed="${!look.stripes}">None</button>`)}
    ${swatches('ink', 'Number color', look.numberColor, ['#f2f3e9', '#202630', '#c91f39', '#e3a91f', '#2f6fc4'])}
    <div class="inputs"><label class="field short"><span>Number</span><input class="number" id="number" data-key="number" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(car.number)}"></label>
    <label class="field"><span>Car name</span><input id="car-name" data-key="car-name" type="text" maxlength="30" autocomplete="off" value="${esc(car.name)}"></label></div>
  </div>` + ledger([['Primary sponsor', logo ? esc(sponsorCompany(logo.companyId).name) : 'None']]) + note() +
    (game.cars.length > 1 ? `<div class="acts">${pill('copyPaint', 'Copy Paint to All Cars', {calm: true})}</div>` : '');
}

function retiredPanel() {
  const list = pickedRetired(), car = list[shop.pick.retired] || list[0], head = garageTabs();
  if (!car) return headline('No retired cars') + head;
  const cls = CAR_CLASSES[car.classId], parts = (car.appliedUpgrades || []).map(id => cls?.upgrades.find(u => u.id === id)?.name).filter(Boolean);
  return headline(car.name) + head + `<ul class="rows" aria-label="Retired cars">${list.map((c, i) => row({act: 'retired', value: i, pressed: c === car, lead: carPlate(c), name: esc(c.name), small: `Year ${c.retiredYear}, race ${c.retiredRace}`, end: plural(c.wins, 'win')})).join('')}</ul><div class="scroller">` +
    tiles([tile('Races', car.races, 'team'), tile('Wins', car.wins), tile('Points', car.totalPoints || 0)]) +
    ledger([['Class', cls?.name || car.classId], ['Last driver', esc(car.lastDriver || 'Not recorded')], ['Lifetime health', `${Math.round(car.lifetimeHealth ?? 0)}%`], ['Condition', `${Math.round(car.condition)}%`], ['Speed', car.speed], ['Handling', car.handling], ['Reliability', car.reliability], ['Parts', parts.length ? esc(parts.join(', ')) : 'None']]) + `</div>`;
}

// ── Team ─────────────────────────────────────────────────
const teamTabs = () => tabs('team', [['drivers', 'Drivers'], ['staff', 'Support Staff'], ['hire', 'Hire']]);
const raceStyle = d => d.aggression >= 75 ? 'Aggressive' : d.aggression <= 50 ? 'Measured' : 'Balanced';
const beside = (list, label, detail, top = '') => `<div class="beside"><div class="list">${top}<ul class="rows" aria-label="${label}">${list}</ul></div><div class="detail">${detail}</div></div>`;
const moodTone = n => `<span class="${n >= 60 ? 'good' : n >= 40 ? 'warn' : 'bad'}">${Math.round(n)}</span>`;

function teamPanel() { return {drivers: driversPanel, staff: staffPanel, hire: hirePanel}[shop.tab.team](); }

function driversPanel() {
  const hired = game.hiredDrivers, pick = hired.find(h => h.driverId === shop.pick.drivers), mine = playerCar(), me = getStandings().find(e => e.id === 'player');
  const list = row({act: 'person', value: 'player', pressed: !pick, lead: mine ? carPlate(mine) : icon('crew'), name: esc(game.driverName), small: 'You', end: Math.round(game.playerSkill)}) + hired.map(h => {
    const car = game.cars.find(c => c.id === h.carId);
    return row({act: 'person', value: h.driverId, pressed: h === pick, lead: car ? carPlate(car) : icon('crew'), name: esc(driverOf(h.driverId).name), small: car ? esc(car.name) : '<span class="warn">No car</span>', end: Math.floor(hiredDriverSkill(h))});
  }).join('');
  const group = ledger([['Team morale', crewMembers().length ? moodTone(averageMorale(crewMembers())) : 'None'], hired.length && ['Driver morale', moodTone(averageMorale(hired))], freeCars().length && ['Cars without a driver', freeCars().length]]);
  if (!pick) return headline(game.driverName) + teamTabs() + beside(list, 'Drivers', tiles([tile('Skill', Math.round(game.playerSkill), 'team'), tile('Wins', me.wins)]) + ledger([['Car', mine ? `#${esc(mine.number)} ${esc(mine.name)}` : 'None'], ['Reputation', Math.round(game.reputation)]]) + title('Team') + group);
  const d = driverOf(pick.driverId), skill = hiredDriverSkill(pick), start = pick.startSkill ?? d.skill, gain = Math.floor(skill) - Math.floor(start), car = game.cars.find(c => c.id === pick.carId), open = freeCars();
  return headline(d.name) + teamTabs() + beside(list, 'Drivers',
    tiles([tile('Skill', `${Math.floor(skill)}${gain > 0 ? ` <small>+${gain}</small>` : ''}`, 'team'), tile('Potential', hiredDriverPotential(pick, d)), tile('Morale', moodTone(crewMorale(pick))), tile('Pay each race', fmt$(pick.weeklyCost))]) +
    ledger([['Style', raceStyle(d)], ['Aggression', d.aggression], ['Skill when hired', Math.floor(start)], ['Races run', pick.racesRun || 0], car && ['Car', `#${esc(car.number)} ${esc(car.name)}`]]) +
    (!car && open.length ? select('assign', 'Car', [['', 'Choose a car'], ...open.map(c => [c.id, `#${esc(c.number)} ${esc(c.name)}`])], '') : '') +
    `<div class="acts">${pill('release', 'Release Driver', {calm: true, value: pick.driverId})}</div>` + note());
}

function staffPanel() {
  const {staff} = game, pick = staff.find(s => s.id === shop.pick.staff) || staff[0];
  if (!pick) return headline('No support staff') + teamTabs() + `<div class="acts">${pill('findStaff', 'Hire Support Staff')}</div>`;
  const type = STAFF_TYPES.find(t => t.id === pick.typeId);
  const list = staff.map(s => row({act: 'person', value: s.id, pressed: s === pick, lead: icon('crew'), name: esc(s.name), small: STAFF_TYPES.find(t => t.id === s.typeId).name, end: Math.floor(s.overall || 79)})).join('');
  return headline(pick.name) + teamTabs() + beside(list, 'Support staff',
    tiles([tile('Skill', Math.floor(pick.overall || 79), 'team'), tile('Morale', moodTone(crewMorale(pick))), tile('Pay each race', fmt$(pick.weeklyCost), 'wide')]) +
    `<p class="gives">${esc(staffBenefitText(pick))}</p>` + ledger([['Role', type.name], ['Hired', `${staff.filter(s => s.typeId === type.id).length} of ${type.max}`], ['Staff morale', moodTone(averageMorale(staff))]]) +
    `<div class="acts">${pill('release', 'Release', {calm: true, value: pick.id})}</div>` + note());
}

// Everyone who is not on the team yet, and what stands in the way of signing them.
function hireList() {
  const {who, sort, role} = shop.find;
  if (who === 'staff') return STAFF_CANDIDATES.filter(c => !game.staff.some(s => s.candidateId === c.id) && (role === 'all' || c.typeId === role)).sort((a, b) => b.overall - a.overall).map(c => {
    const type = STAFF_TYPES.find(t => t.id === c.typeId), pay = staffSalary(c), have = game.staff.filter(s => s.typeId === type.id).length;
    return {key: c.id, name: c.name, small: type.name, skill: c.overall, pay, fee: pay * 4, type, have, staff: c, stop: have >= type.max ? `${type.name} Already Hired` : game.money < pay * 4 ? 'Not Enough Cash' : ''};
  });
  const seats = freeCars().length, order = {skill: (a, b) => b.skill - a.skill, potential: (a, b) => b.potential - a.potential || b.skill - a.skill, price: (a, b) => a.weeklyCost - b.weeklyCost};
  return HIREABLE_DRIVERS.filter(d => !game.hiredDrivers.some(h => h.driverId === d.id)).sort(order[sort]).map(d => ({key: d.id, name: d.name, small: `${raceStyle(d)}, potential ${d.potential}`, skill: d.skill, pay: driverRecruitSalary(d), fee: d.weeklyCost * 4, driver: d,
    stop: game.hiredDrivers.length >= MAX_HIRED_DRIVERS ? 'Driver Limit Reached' : !seats ? 'No Free Car' : game.reputation < (d.minReputation || 0) ? `Needs ${d.minReputation} Reputation` : game.money < d.weeklyCost * 4 ? 'Not Enough Cash' : ''}));
}

function hirePanel() {
  const {who, name, sort, role} = shop.find, list = hireList(), pick = list.find(c => c.key === shop.pick.hire) || list.find(c => !c.stop) || list[0];
  const top = segments('Hire', 'findWho', [['drivers', 'Drivers', who === 'drivers'], ['staff', 'Support Staff', who === 'staff']]) + `<div class="inputs">${who === 'drivers'
    ? `<label class="field bare"><span class="sr">Find a driver</span><input id="find-name" data-key="find-name" type="search" placeholder="Find a driver" autocomplete="off" value="${esc(name)}"></label>` + select('find-sort', 'Sort by', [['skill', 'Best skill'], ['potential', 'Best potential'], ['price', 'Lowest price']], sort, true)
    : select('find-role', 'Role', [['all', 'All roles'], ...STAFF_TYPES.map(t => [t.id, t.name])], role, true)}</div>`;
  shop.pick.hire = pick?.key || null;
  if (!pick) return headline('Nobody left to hire', 1) + teamTabs() + beside('', 'People to hire', '', top);
  const rows = list.map(c => row({act: 'candidate', value: c.key, pressed: c === pick, dull: !!c.stop, lead: icon('crew'), name: esc(c.name), small: c.small, end: c.skill, endSmall: fmt$(c.fee), attrs: ` data-name="${esc(c.name.toLowerCase())}"${name && !c.name.toLowerCase().includes(name.trim().toLowerCase()) ? ' hidden' : ''}`})).join('');
  const {driver: d, staff: s} = pick, seats = freeCars();
  return headline(pick.name, 1) + teamTabs() + beside(rows, 'People to hire',
    tiles(d ? [tile('Skill', d.skill, 'team'), tile('Potential', d.potential), tile('Morale', moodTone(d.morale)), tile('Aggression', d.aggression)] : [tile('Skill', s.overall, 'team'), tile('Hired', `${pick.have}<small> of ${pick.type.max}</small>`)]) +
    (s ? `<p class="gives">${esc(staffBenefitText(s))}</p>` : '') +
    ledger([['Pay once to sign', fmt$(pick.fee)], ['Then pay each race', fmt$(pick.pay)], d?.minReputation && ['Reputation needed', d.minReputation], d && ['Drivers hired', `${game.hiredDrivers.length} of ${MAX_HIRED_DRIVERS}`]]) +
    (d && !pick.stop ? select('seat', 'Car', seats.map(c => [c.id, `#${esc(c.number)} ${esc(c.name)}`]), seats.some(c => c.id === shop.pick.seat) ? shop.pick.seat : seats[0].id) : '') +
    `<div class="acts">${pill('hire', pick.stop || 'Hire', {off: !!pick.stop, price: pick.stop ? '' : fmt$(pick.fee), value: pick.key})}</div>` + note(), top);
}
