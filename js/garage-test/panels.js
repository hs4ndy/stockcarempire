// The screens. Each one is a headline, a list to pick from, the numbers for what you
// picked, and one action. Every figure comes from the game's own rules.
const shop = {
  level: 0, place: 'race', glide: true,
  tab: {garage: 'cars', team: 'crew', office: 'loans', sponsors: 'offers', standings: 'standings', trophies: 'case'},
  pick: {garage: 0, tier: 1, team: 'player', sponsors: null, trophies: 0},
  note: '',
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const place = n => n + ordinal(n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const SHOP_BAYS = [2, 3, 4];
const bayCount = () => SHOP_BAYS[shop.level];
const playerCar = () => game.cars.find(c => c.assignedDriverId === 'player') || game.cars[0];
// Black or white lettering, whichever reads better on a color.
const lightOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [lightOf(a), lightOf(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
const inkOn = hex => contrast(hex, '#101215') > contrast(hex, '#ffffff') ? '#101215' : '#ffffff';

// The longest word sets the headline size, so track and car names always fit the column.
// Busy screens keep it to one line.
const headline = (text, oneLine) => `<h1 style="--n:${Math.max(6, ...(oneLine ? [String(text).length] : String(text).split(/\s+/).map(w => w.length)))}">${esc(text)}</h1>`;
const tile = (label, value, kind = '') => `<div class="tile ${kind}"><dt>${label}</dt><dd>${value}</dd></div>`;
const tiles = list => `<dl class="tiles">${list.filter(Boolean).join('')}</dl>`;
const tabs = (where, list) => `<div class="tabs" role="tablist" aria-label="${where}">${list.map(([id, name, count]) =>
  `<button type="button" role="tab" data-act="tab" data-value="${id}" data-key="tab-${id}" aria-selected="${shop.tab[where] === id}">${name}${count ? `<span class="count">${count}</span>` : ''}</button>`).join('')}</div>`;
// A row with an action is a button; one that only shows a figure is plain text.
const row = ({act, value, pressed, off, lead = '<span></span>', name, small, end = '', endSmall}) => {
  const inside = `${lead}<span class="name">${name}${small ? `<small>${small}</small>` : ''}</span><span class="value">${end}${endSmall ? `<small>${endSmall}</small>` : ''}</span>`;
  return `<li>${act && !off ? `<button type="button" class="row" data-act="${act}" data-value="${esc(value)}" data-key="${act}-${esc(value)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${inside}</button>` : `<div class="row still">${inside}</div>`}</li>`;
};
const pill = (act, text, {price, calm, value = '', off} = {}) => `<button type="button" class="pill ${calm ? 'calm' : ''}" data-act="${act}" data-value="${esc(value)}" data-key="${act}"${off ? ' disabled' : ''}>${text}${price ? `<span class="price">${price}</span>` : ''}</button>`;
const note = () => `<p class="note" role="alert">${esc(shop.note)}</p>`;
const carPlate = car => `<span class="no" style="background:${car.color};color:${inkOn(car.color)}">${esc(car.number)}</span>`;
const conditionTone = n => n >= 85 ? 'good' : n >= 60 ? 'warn' : 'bad';

// ── Race ─────────────────────────────────────────────────
function rivalEntry() {
  const table = getStandings(), at = table.findIndex(e => e.id === 'player');
  const near = [at - 1, at + 1].filter(i => table[i]).sort((a, b) => Math.abs(table[a].points - table[at].points) - Math.abs(table[b].points - table[at].points))[0];
  const entry = table[near], car = game.season.aiTeams.flatMap(t => t.cars.map(c => ({...c, team: t.name}))).find(c => c.id === entry.id);
  return {at: at + 1, pos: near + 1, name: car?.team || entry.name, number: car?.number ?? ''};
}

function shopTasks() {
  const jobs = [];
  for (const car of game.cars) if (car.condition < 90) jobs.push({go: 'garage', pick: game.cars.indexOf(car), tab: 'cars', icon: 'repair', name: `Repair #${esc(car.number)}`, end: `<span class="${conditionTone(car.condition)}">${Math.round(car.condition)}%</span>`});
  const offers = game.sponsorship.offers.length;
  if (offers) jobs.push({go: 'sponsors', tab: 'offers', icon: 'offer', name: plural(offers, 'sponsor offer')});
  if (game.cars.length < bayCount()) jobs.push({go: 'garage', pick: game.cars.length, tab: 'cars', icon: 'bay', name: `Bay ${game.cars.length + 1} is empty`});
  for (const loan of getLoans()) if (loan.racesLeft <= 2) jobs.push({go: 'office', tab: 'loans', icon: 'loan', name: `${esc(loan.name)} due`, end: plural(loan.racesLeft, 'race')});
  for (const m of crewMembers()) if (crewMorale(m) < 45) jobs.push({go: 'team', pick: crewKey(m), tab: 'crew', icon: 'crew', name: `${esc(crewName(m))} is unhappy`});
  return jobs.slice(0, 4);
}

function racePanel() {
  const race = currentRace(), rival = rivalEntry(), car = playerCar();
  const line = (cls, number, name, pos) => `<li class="${cls}"><span class="no">${esc(number)}</span><b>${esc(name)}</b><span class="pos">${place(pos)}</span></li>`;
  return headline(race.trackName) +
    `<p class="sub">Race ${race.raceNum} of ${game.season.calendar.length}</p>
    <ul class="duel" aria-label="Championship">${line('you', car.number, game.teamName, rival.at)}${line('', rival.number, rival.name, rival.pos)}</ul>
    <button type="button" class="pill go" data-act="race" data-key="race">Go Racing</button>
    <ul class="tasks" aria-label="To do">${shopTasks().map((job, i) => `<li><button type="button" class="row" data-act="job" data-value="${i}" data-key="job-${i}">${icon(job.icon)}<span class="name">${job.name}</span><span class="value">${job.end || ''}</span></button></li>`).join('')}</ul>`;
}

// ── Garage ───────────────────────────────────────────────
const garageTabs = () => tabs('garage', [['cars', 'Cars'], ['upgrades', 'Upgrades'], ['paint', 'Paint']]);
const carDriver = car => car.assignedDriverId === 'player' ? game.driverName : HIREABLE_DRIVERS.find(d => d.id === hireForCar(car.id)?.driverId)?.name || 'No driver';

function garagePanel() {
  const car = game.cars[shop.pick.garage], cls = CAR_CLASSES[SERIES[game.currentSeries].carClass];
  if (!car) shop.tab.garage = 'cars';
  if (car && shop.tab.garage === 'upgrades') return upgradesPanel(car);
  if (car && shop.tab.garage === 'paint') return paintPanel(car);
  const bays = Array.from({length: bayCount()}, (_, i) => {
    const c = game.cars[i];
    return c ? row({act: 'bay', value: i, pressed: i === shop.pick.garage, lead: carPlate(c), name: esc(c.name), small: esc(carDriver(c)), end: `<span class="${conditionTone(c.condition)}">${Math.round(c.condition)}%</span>`})
      : row({act: 'bay', value: i, pressed: i === shop.pick.garage, lead: icon('bay'), name: `Bay ${i + 1}`, end: 'Empty'});
  }).join('');
  const list = `<ul class="rows" aria-label="Bays">${bays}</ul>`;
  if (!car) {
    const {speed, handling, reliability} = cls.baseStats;
    return headline(`Bay ${shop.pick.garage + 1}`) + garageTabs() + list + tiles([tile('Speed', speed), tile('Handling', handling), tile('Reliability', reliability)]) +
      `<div class="acts">${pill('buy', `Buy ${cls.name}`, {price: fmt$(cls.buyCost)})}</div>` + note();
  }
  const bill = carRepairCost(car);
  return headline(car.name) + garageTabs() + list +
    tiles([tile('Rating', Math.round((car.speed + car.handling + car.reliability) / 3), 'team'), tile('Speed', car.speed), tile('Handling', car.handling), tile('Reliability', car.reliability)]) +
    `<div class="acts">${bill ? pill('repair', 'Repair', {price: fmt$(bill)}) : pill('repair', 'Race Ready', {off: true})}${
      game.cars.length > 1 && car !== playerCar() ? pill('sell', 'Sell', {calm: true, price: fmt$(Math.round(cls.sellValue * car.condition / 100))}) : ''}</div>` + note();
}

const partGain = effect => Object.entries(effect).map(([k, v]) => `+${v} ${k[0].toUpperCase() + k.slice(1)}`).join('  ');
const meters = (car, gain = {}) => `<div class="meters">${['speed', 'handling', 'reliability'].map(k =>
  `<div class="meter" data-stat="${k}"><span>${k[0].toUpperCase() + k.slice(1)}</span><i style="--v:${car[k]};--g:${Math.min(gain[k] || 0, 99 - car[k])}"></i><output>${car[k]}${gain[k] ? ` <b>+${Math.min(gain[k], 99 - car[k])}</b>` : ''}</output></div>`).join('')}</div>`;

function upgradesPanel(car) {
  const cls = CAR_CLASSES[car.classId], tier = shop.pick.tier, cap = tierCapacity(), plan = planAllCarUpgrades(car);
  const full = tierInstalled(car, tier, cls) >= cap, open = tierUnlocked(car, tier, cls);
  return headline(car.name, true) + garageTabs() + meters(car) +
    `<div class="segments" role="group" aria-label="Tier">${UPGRADE_TIERS.map(t => `<button type="button" data-act="tier" data-value="${t.tier}" data-key="tier-${t.tier}" aria-pressed="${t.tier === tier}">${tierUnlocked(car, t.tier, cls) ? '' : icon('lock')}${t.name}</button>`).join('')}</div>
    <ul class="rows" aria-label="Parts">${cls.upgrades.filter(u => u.tier === tier).map(u => {
      const fitted = car.appliedUpgrades.includes(u.id);
      return row({act: 'part', value: u.id, off: fitted || full || !open, name: u.name, small: partGain(u.effect), end: fitted ? '<span class="good">Fitted</span>' : !open ? icon('lock') : full ? 'Full' : fmt$(u.cost)});
    }).join('')}</ul>
    <div class="acts">${plan.parts.length ? pill('fit', plan.parts.length === 1 ? 'Fit Last Part' : `Fit ${plan.parts.length} Parts`, {price: fmt$(plan.cost)}) : pill('fit', 'Fully Upgraded', {off: true})}</div>` + note();
}

const PAINT_COLORS = ['#c91f39', '#f5f5f2', '#252b33', '#2f6fc4', '#2f9a4c', '#e3a91f', '#ef6c21', '#7a4fc0'];
const COLOR_NAMES = {'#c91f39': 'Red', '#f5f5f2': 'White', '#252b33': 'Black', '#2f6fc4': 'Blue', '#2f9a4c': 'Green', '#e3a91f': 'Gold', '#ef6c21': 'Orange', '#7a4fc0': 'Purple', '#f2f3e9': 'White', '#58a6ff': 'Sky', '#202630': 'Black'};
function swatches(act, title, current, colors, extra = '') {
  const list = !current || colors.includes(current) ? colors : [current, ...colors.slice(0, -1)];
  return `<fieldset><legend>${title}</legend><div class="swatches">${extra}${list.map(c =>
    `<button type="button" class="swatch" style="--c:${c};--k:${inkOn(c)}" data-act="${act}" data-value="${c}" data-key="${act}-${c}" aria-pressed="${c === current}" aria-label="${title} ${COLOR_NAMES[c] || c}">${icon('check')}</button>`).join('')}</div></fieldset>`;
}

function paintPanel(car) {
  const look = carAppearance(car);
  return headline(car.name, true) + garageTabs() + `<div class="paint">
    ${swatches('body', 'Body', car.color, PAINT_COLORS)}
    ${swatches('stripe', 'Stripes', look.stripes ? look.stripeColor : '', ['#f2f3e9', '#202630', '#c91f39', '#2f6fc4', '#e3a91f', '#2f9a4c'].filter(c => c !== car.color || c === look.stripeColor),
      `<button type="button" class="swatch off" data-act="stripe" data-value="" data-key="stripe-none" aria-pressed="${!look.stripes}">None</button>`)}
    ${swatches('ink', 'Number', look.numberColor, ['#f2f3e9', '#202630', '#c91f39', '#e3a91f', '#2f6fc4'])}
    <fieldset><legend><label for="number">Car number</label></legend><input class="number" id="number" data-key="number" inputmode="numeric" maxlength="2" autocomplete="off" value="${esc(car.number)}"></fieldset>
  </div>` + note();
}

// ── Team ─────────────────────────────────────────────────
function crewList() {
  return [{key: 'player', name: game.driverName, role: 'Driver and owner', player: true, car: playerCar()},
    ...crewMembers().map(m => ({key: crewKey(m), name: crewName(m), role: crewRole(m), member: m, car: game.cars.find(c => c.id === m.carId)}))];
}

function teamPanel() {
  const head = tabs('team', [['crew', 'Crew'], ['hire', 'Hire']]);
  if (shop.tab.team === 'hire') return hirePanel(head);
  const crew = crewList(), who = crew.find(c => c.key === shop.pick.team) || crew[0], m = who.member;
  const list = crew.map(c => row({act: 'crew', value: c.key, pressed: c === who, lead: c.car ? carPlate(c.car) : icon('crew'), name: esc(c.name), small: esc(c.role),
    end: c.player ? `${Math.round(game.playerSkill)}` : `${Math.floor(c.member.driverId ? hiredDriverSkill(c.member) : c.member.overall)}`})).join('');
  const d = m?.driverId && HIREABLE_DRIVERS.find(x => x.id === m.driverId);
  const facts = who.player ? [tile('Skill', Math.round(game.playerSkill), 'team'), tile('Wins', getStandings().find(e => e.id === 'player').wins), tile('Reputation', Math.round(game.reputation), 'wide')]
    : d ? [tile('Skill', Math.floor(hiredDriverSkill(m)), 'team'), tile('Potential', hiredDriverPotential(m, d)), tile('Morale', Math.round(crewMorale(m))), tile('Per race', fmt$(m.weeklyCost))]
      : [tile('Skill', Math.floor(m.overall), 'team'), tile('Morale', Math.round(crewMorale(m))), tile('Per race', fmt$(m.weeklyCost), 'wide')];
  return headline(who.name) + head + `<div class="beside"><ul class="rows" aria-label="Crew">${list}</ul><div>${tiles(facts)}${
    m ? `<div class="acts">${pill('release', 'Release', {calm: true, value: who.key})}</div>` : ''}${note()}</div></div>`;
}

function hireChoices() {
  const seat = game.cars.find(c => c.assignedDriverId !== 'player' && !hireForCar(c.id));
  const roles = STAFF_TYPES.filter(t => game.staff.filter(s => s.typeId === t.id).length < t.max);
  const staff = roles.map(t => STAFF_CANDIDATES.filter(c => c.typeId === t.id && !game.staff.some(s => s.candidateId === c.id)).sort((a, b) => b.overall - a.overall).find(c => staffSalary(c) * 4 <= game.money * .5)).filter(Boolean)
    .map(c => ({key: c.id, name: c.name, role: STAFF_TYPES.find(t => t.id === c.typeId).name, skill: c.overall, fee: staffSalary(c) * 4}));
  const drivers = !seat ? [] : HIREABLE_DRIVERS.filter(d => !game.hiredDrivers.some(h => h.driverId === d.id) && (d.minReputation || 0) <= game.reputation && d.weeklyCost * 4 <= game.money * .6)
    .sort((a, b) => b.skill - a.skill).slice(0, 4).map(d => ({key: d.id, name: d.name, role: `Driver for #${seat.number}`, skill: d.skill, fee: d.weeklyCost * 4}));
  return [...drivers, ...staff];
}

function hirePanel(head) {
  const list = hireChoices(), who = list.find(c => c.key === shop.pick.hire) || list[0];
  if (!who) return headline('Full crew') + head;
  shop.pick.hire = who.key;
  const d = HIREABLE_DRIVERS.find(x => x.id === who.key), s = STAFF_CANDIDATES.find(x => x.id === who.key);
  return headline(who.name) + head + `<div class="beside"><ul class="rows" aria-label="People to hire">${list.map(c => row({act: 'candidate', value: c.key, pressed: c === who, lead: icon('crew'), name: esc(c.name), small: esc(c.role), end: c.skill})).join('')}</ul><div>${
    tiles(d ? [tile('Skill', d.skill, 'team'), tile('Potential', d.potential), tile('Per race', fmt$(driverRecruitSalary(d)), 'wide')] : [tile('Skill', s.overall, 'team wide'), tile('Per race', fmt$(staffSalary(s)), 'wide')])
    }<div class="acts">${pill('hire', 'Hire', {price: fmt$(who.fee), value: who.key})}</div>${note()}</div></div>`;
}

// ── Office ───────────────────────────────────────────────
function officePanel() {
  const head = tabs('office', [['loans', 'Loans'], ['money', 'Money']]), done = game.season.calendar.filter(r => r.status === 'completed');
  if (shop.tab.office === 'money') {
    const won = done.reduce((n, r) => n + r.earnings, 0);
    return headline(fmt$(game.money)) + head + tiles([tile('Sponsors per race', `<span class="good">+${fmt$(sponsorIncome())}</span>`), tile('Crew pay per race', `<span class="bad">&minus;${fmt$(weeklyExpenses())}</span>`)]) +
      tiles([tile('Prize money', fmt$(won), 'team')]) +
      `<ul class="rows" aria-label="Race winnings">${[...done].reverse().map(r => row({lead: `<span class="value">${place(r.playerResult.position)}</span>`, name: esc(r.trackName), end: `+${fmt$(r.earnings)}`})).join('')}</ul>`;
  }
  const loans = getLoans();
  return headline(fmt$(game.money)) + head + tiles([tile('Debt', fmt$(totalDebt())), tile('Credit left', fmt$(creditAvailable()))]) +
    `<ul class="rows" aria-label="Loans">${loans.map(l => row({act: 'repay', value: l.id, lead: icon('check'), name: `Repay ${esc(l.name)}`, small: plural(l.racesLeft, 'race') + ' left', end: fmt$(l.balance)})).join('')}${
      LOAN_OFFERS.map(o => { const sum = loanPrincipal(o); return row({act: 'borrow', value: o.id, off: sum < 500 || loans.length >= 3, lead: icon('loan'), name: `Borrow ${fmt$(sum)}`, small: `${o.term} races`, end: fmt$(Math.round(sum * (1 + o.rate))), endSmall: 'to repay'}); }).join('')}</ul>` + note();
}

// ── Sponsors ─────────────────────────────────────────────
const TIER_WORDS = {primary: 'Primary', secondary: 'Secondary', tertiary: 'Associate'};
const BONUS_WORDS = {primary: 'Win bonus', secondary: 'Top 5 bonus', tertiary: 'Top 10 bonus'};
const BRAND_COLORS = {navy: '#1b2c52', cream: '#f2ead6', forest: '#1f4d33', rust: '#9c3a22', green: '#25603d', copper: '#b4622d', black: '#17191c', burgundy: '#6d1a2d', cobalt: '#1f4aa8', charcoal: '#2b2f34', orange: '#e8702a', cherry: '#b81f33', yellow: '#f2c230',
  olive: '#59602f', tan: '#c8a672', blue: '#1f5fae', slate: '#46535f', red: '#b8222f', teal: '#147a78', steel: '#6c7780', espresso: '#3a2418', gold: '#d7a93d', deep: '#7c1a26', white: '#f5f5f2', graphite: '#33383d', cyan: '#19a3c4', silver: '#c9d0d6', midnight: '#14224a',
  electric: '#1c6cf0', violet: '#6a3fc2', lime: '#a6d72f', gunmetal: '#3c444b', crimson: '#a5172c', emerald: '#14704c', platinum: '#dfe3e6', sky: '#4fb0e6', purple: '#5b34a6'};
// The catalog describes every logo in words, so its first two colours become the sign.
function brandColors(company) {
  const found = [...new Set(company.logoBrief.toLowerCase().replace(/deep-green/, 'green').replace(/dark-green/, 'green').match(/[a-z]+/g).filter(w => BRAND_COLORS[w]))].map(w => BRAND_COLORS[w]);
  const [ground] = found, ink = found.slice(1).find(c => contrast(c, ground) >= 4.5) || inkOn(ground);
  return {ground, ink};
}
const brandChip = company => { const {ground, ink} = brandColors(company); return `<span class="no brand" style="background:${ground};color:${ink}">${esc(company.name[0])}</span>`; };
const tierContracts = tier => game.sponsorship.contracts.filter(c => sponsorCompany(c.companyId).tier === tier);
const sponsorDeals = () => shop.tab.sponsors === 'offers' ? game.sponsorship.offers : game.sponsorship.contracts;

function sponsorsPanel() {
  const {offers, contracts} = game.sponsorship, head = tabs('sponsors', [['offers', 'Offers', offers.length], ['partners', 'Partners']]);
  const list = sponsorDeals(), deal = list.find(d => d.id === shop.pick.sponsors) || list[0];
  shop.pick.sponsors = deal?.id || null;
  if (!deal) return headline(shop.tab.sponsors === 'offers' ? 'No offers' : 'No partners') + head;
  const co = sponsorCompany(deal.companyId), full = tierContracts(co.tier).length >= sponsorshipCapacity()[co.tier];
  const seasons = deal.endYear - game.season.year + 1;
  const worst = full && [...tierContracts(co.tier)].sort((a, b) => a.pay - b.pay)[0];
  return headline(co.name) + head + `<ul class="rows" aria-label="${shop.tab.sponsors === 'offers' ? 'Offers' : 'Partners'}">${list.map(d => {
    const c = sponsorCompany(d.companyId);
    return row({act: 'deal', value: d.id, pressed: d === deal, lead: brandChip(c), name: esc(c.name), small: TIER_WORDS[c.tier], end: fmt$(d.pay), endSmall: 'per race'});
  }).join('')}</ul>` + tiles([tile('Per race', fmt$(deal.pay), 'team'), tile(BONUS_WORDS[co.tier], fmt$(deal.bonus)), tile('Length', plural(seasons, 'season').replace(/ (.*)/, ' <small>$1</small>'))]) +
    (shop.tab.sponsors === 'offers' ? `<div class="acts">${pill('sign', worst ? `Replace ${esc(sponsorCompany(worst.companyId).name)}` : 'Sign', {value: deal.id})}${pill('decline', 'Decline', {calm: true, value: deal.id})}</div>` : '') + note();
}

// ── Standings ────────────────────────────────────────────
function standingsPanel() {
  const series = SERIES[game.currentSeries], head = `<div class="head">${headline(series.name)}${tabs('standings', [['standings', 'Standings'], ['schedule', 'Schedule']])}</div>`;
  if (shop.tab.standings === 'schedule') return `<section class="board">${head}<div class="scroll" tabindex="0"><table><thead><tr><th>Race</th><th class="l">Track</th><th>Finish</th><th class="x">Points</th><th>Won</th></tr></thead><tbody>${
    game.season.calendar.map((r, i) => `<tr class="${i === game.season.raceIndex ? 'me' : ''}"><td>${r.raceNum}</td><td class="l">${esc(r.trackName)}</td><td>${r.playerResult ? place(r.playerResult.position) : i === game.season.raceIndex ? 'Next' : ''}</td><td class="x">${r.playerResult ? r.playerPoints : ''}</td><td>${r.playerResult ? fmt$(r.earnings) : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
  const table = getStandings();
  return `<section class="board">${head}<div class="scroll" tabindex="0"><table><thead><tr><th>Pos</th><th class="l">Team</th><th class="x">Races</th><th>Wins</th><th class="x">Top 5</th><th>Points</th></tr></thead><tbody>${
    table.map((e, i) => {
      const [, team, driver] = e.name.match(/^(.*) \((.*)\)$/) || [0, e.name, game.driverName];
      const cls = [e.isPlayer ? 'me' : e.isTeamCar ? 'ours' : '', i < series.promotionSpots ? 'up' : i >= table.length - series.relegationSpots ? 'down' : ''].join(' ');
      return `<tr class="${cls}"><td>${i + 1}</td><td class="l">${esc(team)}<span class="mate">${esc(driver)}</span></td><td class="x">${e.races}</td><td>${e.wins}</td><td class="x">${e.top5}</td><td>${e.points}</td></tr>`;
    }).join('')}</tbody></table></div></section>`;
}

// ── Trophies ─────────────────────────────────────────────
// Championships lead the shelf, then the newest wins.
const trophyShelf = () => [...game.trophies].sort((a, b) => (b.kind === 'championship') - (a.kind === 'championship') || b.series - a.series || b.year - a.year || (b.race || 0) - (a.race || 0));

function trophiesPanel() {
  const head = tabs('trophies', [['case', 'Trophy Case'], ['career', 'Career']]);
  if (shop.tab.trophies === 'career') {
    const me = getStandings().find(e => e.id === 'player'), wins = game.history.reduce((n, h) => n + h.wins, 0) + me.wins;
    return headline(game.driverName) + head + tiles([tile('Wins', wins, 'team'), tile('Titles', game.titles || 0), tile('Reputation', Math.round(game.reputation))]) +
      `<ul class="rows" aria-label="Seasons">${row({lead: `<span class="value">${place(getPlayerStandingPos())}</span>`, name: SERIES[game.currentSeries].name, small: `Year ${game.season.year}`, end: plural(me.wins, 'win')})}${
        [...game.history].reverse().map(h => row({lead: `<span class="value ${h.champion ? 'warn' : ''}">${place(h.finalPos)}</span>`, name: esc(h.series), small: `Year ${h.year}`, end: plural(h.wins, 'win')})).join('')}</ul>`;
  }
  const list = trophyShelf(), t = list[shop.pick.trophies] || list[0];
  if (!t) return headline('No trophies') + head;
  const title = x => x.kind === 'championship' ? `${SERIES[x.series].name} Champion` : x.track;
  return headline(title(t)) + head + `<ul class="rows" aria-label="Trophies">${list.map((x, i) => row({act: 'trophy', value: i, pressed: x === t, name: esc(title(x)), small: SERIES[x.series].name, end: `Year ${x.year}`})).join('')}</ul>` +
    tiles(t.kind === 'championship' ? [tile('Wins', t.wins, 'team'), tile('Top 5s', t.top5), tile('Points', t.points)]
      : [tile('Started', t.startingPosition ? place(t.startingPosition) : 'Unknown', 'team'), tile('Points', t.points), tile('Won', fmt$(t.earnings))]);
}

const PANELS = {race: racePanel, garage: garagePanel, team: teamPanel, office: officePanel, sponsors: sponsorsPanel, standings: standingsPanel, trophies: trophiesPanel};

// ── Actions ──────────────────────────────────────────────
// Each returns what changed, so the shop knows what to redraw.
const short = cost => { const gap = cost - game.money; if (gap <= 0) return false; shop.note = `You need ${fmt$(gap)} more.`; return true; };
const pickedCar = () => game.cars[shop.pick.garage];

const ACTIONS = {
  tab(value) { shop.tab[shop.place] = value; shop.pick.sponsors = null; return 'view'; },
  bay(value) { shop.pick.garage = +value; return 'view'; },
  tier(value) { shop.pick.tier = +value; },
  crew(value) { shop.pick.team = value; return 'view'; },
  candidate(value) { shop.pick.hire = value; },
  deal(value) { shop.pick.sponsors = value; return 'view signs'; },
  trophy(value) { shop.pick.trophies = +value; return 'view'; },
  job(value) {
    const job = shopTasks()[value];
    if (job.tab) shop.tab[job.go] = job.tab;
    if (job.pick !== undefined) shop.pick[job.go] = job.pick;
    return 'go ' + job.go;
  },
  repair() {
    const cost = carRepairCost(pickedCar());
    if (short(cost)) return;
    repairCar(pickedCar().id);
    return 'said Repaired';
  },
  buy() {
    const cls = CAR_CLASSES[SERIES[game.currentSeries].carClass];
    if (short(cls.buyCost)) return;
    const {car} = buyCar(`${game.teamName} ${game.cars.length + 1}`);
    Object.assign(car, {color: playerCar().color, stripes: true, stripeColor: '#f2f3e9', numberColor: '#f2f3e9'});
    return 'cars said Bought';
  },
  sell() { sellCar(pickedCar().id); shop.pick.garage = Math.min(shop.pick.garage, game.cars.length); return 'cars view said Sold'; },
  part(value) {
    const car = pickedCar(), part = CAR_CLASSES[car.classId].upgrades.find(u => u.id === value);
    if (car.appliedUpgrades.includes(value) || !tierUnlocked(car, part.tier) || tierInstalled(car, part.tier) >= tierCapacity() || short(part.cost)) return;
    upgradeCar(car.id, value);
    return 'said Fitted';
  },
  fit() {
    const plan = planAllCarUpgrades(pickedCar());
    if (short(plan.cost)) return;
    upgradeAllCarParts(pickedCar().id, plan);
    return 'said Fitted';
  },
  body(value) { setCarColor(pickedCar().id, value); return 'paint'; },
  stripe(value) { Object.assign(pickedCar(), value ? {stripes: true, stripeColor: value} : {stripes: false}); return 'paint'; },
  ink(value) { pickedCar().numberColor = value; return 'paint'; },
  release(value) {
    const m = crewByKey(value);
    if (m.driverId) fireDriver(m.driverId); else fireStaff(m.id);
    shop.pick.team = 'player';
    return 'view signs said Released';
  },
  hire(value) {
    const who = hireChoices().find(c => c.key === value);
    if (short(who.fee)) return;
    const seat = game.cars.find(c => c.assignedDriverId !== 'player' && !hireForCar(c.id));
    const done = HIREABLE_DRIVERS.some(d => d.id === value) ? hireDriver(value, seat.id) : hireStaff(value);
    if (!done.ok) { shop.note = done.msg; return; }
    Object.assign(shop.pick, {hire: null, team: crewKey(crewMembers().find(m => (m.driverId || m.candidateId) === value))});
    shop.tab.team = 'crew';
    return 'view signs said Hired';
  },
  borrow(value) { const done = takeLoan(value); if (!done.ok) { shop.note = done.msg; return; } return 'said Borrowed'; },
  repay(value) { const done = repayLoan(value); if (!done.ok) { shop.note = done.msg; return; } return 'said Repaid'; },
  sign(value) {
    const deal = game.sponsorship.offers.find(o => o.id === value), {tier} = sponsorCompany(deal.companyId);
    const worst = tierContracts(tier).length >= sponsorshipCapacity()[tier] ? [...tierContracts(tier)].sort((a, b) => a.pay - b.pay)[0].id : null;
    acceptSponsorOffer(value, worst);
    shop.tab.sponsors = 'partners';
    shop.pick.sponsors = game.sponsorship.contracts.find(c => c.companyId === deal.companyId).id;
    return 'view signs cars said Signed';
  },
  decline(value) { declineSponsorOffer(value); shop.pick.sponsors = null; return 'view signs said Declined'; },
};
