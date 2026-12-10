// The paperwork: Finances, Sponsors, Standings and the Trophy Room.

// ── Finances ─────────────────────────────────────────────
const officeTabs = () => tabs('office', [['money', 'Money'], ['loans', 'Loans', getLoans().length], ['charity', 'Charity']]);
function officePanel() { return {money: moneyPanel, loans: loansPanel, charity: charityPanel}[shop.tab.office](); }

function moneyPanel() {
  const done = game.season.calendar.filter(r => r.status === 'completed'), cars = Math.max(1, raceEntries().length), fee = SERIES[game.currentSeries].entryFee * cars;
  const sponsors = sponsorIncome(), crew = weeklyExpenses(), left = sponsors - crew - fee;
  return pageTitle('Finances') + officeTabs() + title('Each race') +
    ledger([['Sponsors pay you', signed(sponsors), 'in'], ['You pay your crew', signed(-crew), 'out'], [`You pay to enter ${plural(cars, 'car')}`, signed(-fee), 'out'], ['Before prize money', signed(left), `total ${left < 0 ? 'out' : 'in'}`]], 'Each race') +
    title('Prize money this season', fmt$(done.reduce((n, r) => n + (r.earnings || 0), 0))) +
    `<ul class="rows" aria-label="Prize money">${[...done].reverse().map(r => row({lead: `<span class="value spot">${place(r.playerResult.position)}</span>`, name: esc(r.trackName), end: `<span class="good">${signed(r.earnings)}</span>`})).join('') || row({name: 'No races yet'})}</ul>`;
}

function loansPanel() {
  const loans = getLoans(), debt = totalDebt(), offers = LOAN_OFFERS.map(o => ({...o, sum: loanPrincipal(o)})), pick = offers.find(o => o.id === shop.pick.loan) || offers[1];
  const same = new Set(offers.map(o => o.sum)).size < offers.length, back = Math.round(pick.sum * (1 + pick.rate)), left = creditAvailable(), stop = loans.length >= 3 ? 'Three Loans at Most' : pick.sum < 500 ? 'Nothing Left to Borrow' : '';
  const owed = loans.map(l => {
    const late = l.racesLeft <= 0, half = Math.min(l.balance, Math.max(500, Math.round(l.balance / 2))), all = Math.min(game.money, l.balance);
    return `<li class="debt"><p><b>${fmt$(l.balance)}</b><span class="${late ? 'bad' : l.racesLeft <= 2 ? 'warn' : ''}">${late ? `Late, +${Math.round(LOAN_LATE_RATE * 100)}% each race` : `Due in ${plural(l.racesLeft, 'race')}`}</span></p>${
      half < l.balance ? pill('payHalf', 'Pay Half', {calm: true, value: l.id, off: game.money < half}) : ''}${pill('payAll', all < l.balance ? `Pay ${fmt$(all)}` : 'Pay All', {calm: true, value: l.id, off: all <= 0})}</li>`;
  }).join('');
  return pageTitle('Finances') + officeTabs() + `<div class="scroller">` +
    (loans.length ? title('You owe', fmt$(debt)) + `<ul class="debts" aria-label="Your loans">${owed}</ul>` : '') +
    title('Borrow money', `up to ${fmt$(left)}`) +
    segments('How much', 'loanSize', offers.map(o => [o.id, same ? plural(o.term, 'race') : fmt$(o.sum), o === pick])) +
    ledger([['You get now', fmt$(pick.sum), 'in'], ['You pay back', fmt$(back)], ['What it costs you', fmt$(back - pick.sum), 'out'], ['Time to pay it back', plural(pick.term, 'race')], ['If you are late', `+${Math.round(LOAN_LATE_RATE * 100)}% each race`]], 'This loan') + `</div>` +
    `<div class="acts">${stop ? pill('borrow', stop, {off: true}) : pill('borrow', `Borrow ${fmt$(pick.sum)}`, {value: pick.id})}</div>` + note();
}

function charityPanel() {
  const rep = game.reputation ?? 50, pick = CHARITY_CAUSES.find(c => c.id === shop.pick.cause) || CHARITY_CAUSES[0], cost = charityCost(pick, game.currentSeries);
  return pageTitle('Finances') + officeTabs() + tiles([tile('Your reputation', Math.round(rep), 'team'), tile('Given so far', fmt$(game.charityGiven || 0))]) +
    `<ul class="rows" aria-label="Causes">${CHARITY_CAUSES.map(c => row({act: 'cause', value: c.id, pressed: c === pick, name: esc(c.name), small: esc(c.blurb), end: `<span class="good">+${charityRepGain(c, rep)}</span>`, endSmall: 'reputation'})).join('')}</ul>` +
    `<div class="acts">${canDonate() ? pill('donate', 'Donate', {price: fmt$(cost), value: pick.id}) : pill('donate', 'Donated This Race', {off: true})}</div>` + note();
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
// The rules record a milestone as short keys, so it is put into words here.
const MILESTONE_WORDS = {win: 'a win', podium: 'a top 3', top5: 'a top 5', consistent: 'steady top 10s', championship: 'a top 5 in points'};
const whyCalled = reason => reason.startsWith('Performance milestone: ') ? 'You had ' + reason.slice(23).split(', ').map(k => MILESTONE_WORDS[k] || k).join(' and ') : reason;

// Your sponsors on one side, whoever is calling on the other.
function sponsorsPanel() {
  const s = game.sponsorship, room = sponsorshipCapacity(), tiers = ['primary', 'secondary', 'tertiary'];
  const card = (deal, small, buttons = '') => {
    const co = sponsorCompany(deal.companyId);
    return `<li class="person deal">${brandChip(co)}<p class="who"><b>${esc(co.name)}</b><small>${TIER_WORDS[co.tier]}</small></p><span class="ovr">${fmt$(deal.pay)}<small>each race</small></span><p class="pay">${BONUS_WORDS[co.tier]} ${fmt$(deal.bonus)}<br>${small}</p>${buttons}</li>`;
  };
  const yours = tiers.flatMap(t => tierContracts(t).map(c => card(c, `Ends after Year ${c.endYear}`)).concat(Array.from({length: Math.max(0, room[t] - tierContracts(t).length)}, () => `<li class="person open">${icon('plus')}<p class="who"><b>Open spot</b><small>${TIER_WORDS[t]}</small></p></li>`)));
  const calls = s.offers.map(o => card(o, `Through Year ${o.endYear}, answer in ${plural(o.expires - s.weekend, 'race')}<br>${esc(whyCalled(o.reason))}`, `<div class="pair">${smallPill('decline', 'Decline', o.id, {calm: true})}${smallPill('sign', 'Sign', o.id)}</div>`));
  return pageTitle('Sponsors', `${fmt$(sponsorIncome())} each race, ${fmt$(s.totalEarned)} earned so far`) +
    sides(['Your Sponsors', `<ul class="people" aria-label="Your sponsors">${yours.join('')}</ul>`, `${s.contracts.length} of ${tiers.reduce((n, t) => n + room[t], 0)}`],
      ['Offers', calls.length ? `<ul class="people" aria-label="Offers">${calls.join('')}</ul>` : '<p class="block">No offers right now.</p>', calls.length || '']) + note();
}

// ── Standings ────────────────────────────────────────────
// Championship tables are driver standings: the driver first, then the team.
function whoIs(entry) {
  if (entry.isPlayer) return {driver: game.driverName, team: game.teamName};
  if (entry.isTeamCar) return {driver: driverOf(entry.driverId || hireForCar(entry.id)?.driverId)?.name || entry.name, team: game.teamName};
  const [, team, driver] = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(entry.name || '') || [0, '', entry.name];
  return {driver, team};
}

const facts = list => `<dl class="facts">${list.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

function standingsPanel() {
  const series = SERIES[game.currentSeries], head = `<div class="head">${pageTitle(series.name)}${tabs('standings', [['standings', 'Standings'], ['schedule', 'Schedule']])}</div>`;
  const sheet = (columns, rows, foot) => `<section class="board">${head}<div class="scroll" tabindex="0"><table><thead><tr>${columns}</tr></thead><tbody>${rows}</tbody></table></div>${foot}</section>`;
  if (shop.tab.standings === 'schedule') {
    const done = game.season.calendar.filter(r => r.status === 'completed'), best = n => done.filter(r => r.playerResult?.position <= n).length;
    return sheet('<th>Race</th><th class="l">Track</th><th>Finish</th><th class="x">Points</th><th>Won</th>', game.season.calendar.map((r, i) => `<tr class="${i === game.season.raceIndex ? 'me' : ''}"><td>${r.raceNum}</td><td class="l">${esc(r.trackName)}</td><td>${
      r.playerResult ? place(r.playerResult.position) : r.status === 'skipped' ? 'Skipped' : i === game.season.raceIndex ? 'Next' : ''}</td><td class="x">${r.playerResult ? r.playerPoints : ''}</td><td>${r.playerResult ? fmt$(r.earnings) : ''}</td></tr>`).join(''),
    facts([['Races', done.length], ['Wins', best(1)], ['Top 5s', best(5)], ['Top 10s', best(10)], ['Won', fmt$(done.reduce((n, r) => n + (r.earnings || 0), 0))]]));
  }
  const table = getStandings(), up = series.promotionSpots, down = series.relegationSpots;
  return sheet('<th>Pos</th><th class="l">Driver</th><th class="x">Races</th><th>Wins</th><th class="x">Top 5</th><th>Points</th><th class="x">Gap</th>', table.map((e, i) => {
    const {driver, team} = whoIs(e), cls = [e.isPlayer ? 'me' : e.isTeamCar ? 'ours' : '', i < up ? 'up' : i >= table.length - down ? 'down' : ''].join(' ');
    const gap = i ? `&minus;${table[0].points - e.points}` : `+${e.points - (table[1]?.points ?? e.points)}`;
    return `<tr class="${cls}" data-driver="${esc(e.id)}"><td>${i + 1}</td><td class="l"><button type="button" data-act="driver" data-value="${esc(e.id)}" data-key="driver-${esc(e.id)}">${esc(driver)}<span class="mate">${esc(team)}</span></button>${(game.rivalries || []).includes(e.id) ? '<span class="rival">Rival</span>' : ''}</td><td class="x">${e.races}</td><td>${e.wins}</td><td class="x">${e.top5}</td><td>${e.points}</td><td class="x">${gap}</td></tr>`;
  }).join(''), `<p class="foot">${up ? `<span><b class="good">Top ${up}</b> move up to the ${SERIES[series.level + 1].name}</span>` : ''}${down ? `<span><b class="bad">Bottom ${down}</b> can move down</span>` : ''}</p>`);
}

// ── Trophy Room ──────────────────────────────────────────
const trophyTabs = () => tabs('trophies', [['case', 'Trophies'], ['career', 'Career'], ['fame', 'Hall of Fame']]);
function trophiesPanel() { return {case: casePanel, career: careerPanel, fame: famePanel}[shop.tab.trophies](); }

// Made-up trophies for the test control, dealt the same way every time.
const TROPHY_STOCK = {yours: 0, room: 60, stairs: 84, deep: 270};
const made = {};
function stockTrophies(count) {
  if (made[count]) return made[count];
  const list = [];
  for (let year = 1; list.length < count; year++) {
    const series = Math.min(2, Math.floor((year - 1) / 2)), {racesPerSeason, points, prize, name} = SERIES[series], tracks = TRACKS.filter(t => !t.finaleOnly && t.series.includes(series)), wins = 7 + year * 5 % 6;
    for (let i = 0; i < wins; i++) list.push({id: `test:${year}:${i}`, kind: 'win', series, year, race: Math.round((i + .6) * racesPerSeason / wins), track: tracks[(year * 5 + i * 3) % tracks.length].name, startingPosition: 1 + (i * 5 + year) % 14, points: points[0], earnings: prize[0], simulated: false, difficulty: 'amateur', carName: 'Ridge Runner', carNumber: '7'});
    if (year % 2 === 0 || year % 5 === 0) list.push({id: `test:${year}:title`, kind: 'championship', series, year, wins, points: Math.round(points[4] * racesPerSeason * 1.1), starts: racesPerSeason, top5: Math.round(racesPerSeason * .55), top10: Math.round(racesPerSeason * .8), name});
  }
  return made[count] = list.slice(0, count);
}

const allTrophies = () => TROPHY_STOCK[shop.stock] ? stockTrophies(TROPHY_STOCK[shop.stock]) : ensureTrophies();
const shownTrophies = () => allTrophies().filter(t => (shop.cups.kind === 'all' || t.kind === shop.cups.kind) && (shop.cups.series === 'all' || t.series === +shop.cups.series));
const pickedTrophy = () => allTrophies().find(t => t.id === shop.pick.trophy);
const ROOM_SPOTS = 60;
const trophyFloors = () => Math.max(1, Math.ceil(allTrophies().length / ROOM_SPOTS));
const trophyName = t => t.kind === 'championship' ? `${SERIES[t.series].name} Champion` : t.track || 'Race Winner';

function trophyFacts(t) {
  const split = list => ledger(list).replace('"ledger"', '"ledger split"');
  if (t.kind === 'championship') return split([['Year', t.year], ['Points', t.points ?? 0], ['Races', t.starts ?? 'Not recorded'], ['Wins', t.wins ?? 0], ['Top 5s', t.top5 ?? 0], ['Top 10s', t.top10 ?? 'Not recorded']]);
  return split([['Series', SERIES[t.series].shortName ? SERIES[t.series].name.replace(/ (Cup|Series|Cup Series)$/, '') : ''], ['Started', t.startingPosition ? place(t.startingPosition) : '&ndash;'], ['Points', t.points ?? '&ndash;'], ['Won', t.earnings == null ? '&ndash;' : fmt$(t.earnings)], ['Car', t.carNumber ? `#${esc(t.carNumber)}` : '&ndash;'], ['Race', t.simulated === true ? 'Simulated' : t.simulated === false ? 'Driven' : '&ndash;']]) ;
}

// Every trophy, newest first. Picking one takes you to the shelf it stands on.
function casePanel() {
  const list = [...shownTrophies()].sort((a, b) => b.year - a.year || (b.race ?? 99) - (a.race ?? 99)), all = allTrophies(), titles = all.filter(t => t.kind === 'championship').length, t = pickedTrophy(), {kind, series} = shop.cups;
  return pageTitle('Trophy Room', `${plural(all.length - titles, 'race win')}, ${plural(titles, 'championship')}`) + trophyTabs() +
    (all.length ? `<div class="inputs">${select('cup-kind', 'Award', [['all', 'All trophies'], ['win', 'Race wins'], ['championship', 'Championships']], kind, true)}${select('cup-series', 'Series', [['all', 'All series'], ...SERIES.map((s, i) => [String(i), s.name])], series, true)}</div>` : '') +
    (list.length ? `<ul class="rows" aria-label="Trophies">${list.map(x => row({act: 'trophy', value: x.id, pressed: x === t, name: esc(trophyName(x)), small: x.race ? `Race ${x.race}, Year ${x.year}` : `Year ${x.year}`, end: x.kind === 'championship' ? icon('cup') : ''})).join('')}</ul>` : `<p class="block">${all.length ? 'No trophies match.' : 'Win a race to earn your first trophy.'}</p>`) +
    (t ? `<div class="facts-of"><div class="title"><h2>${esc(trophyName(t))}</h2><button type="button" class="cross" data-act="trophy" data-value="${esc(t.id)}" data-key="shut-trophy" aria-label="Back to the whole room">${icon('x')}</button></div>${trophyFacts(t)}</div>` : '');
}

const fameWord = rep => rep >= 80 ? 'Legend' : rep >= 60 ? 'Respected' : rep >= 40 ? 'Known' : rep >= 20 ? 'Rookie' : 'Unknown';

function careerPanel() {
  const hist = game.history || [], me = getStandings().find(e => e.id === 'player'), pos = getPlayerStandingPos(), rep = game.reputation ?? 50;
  const wins = hist.reduce((n, h) => n + (h.wins || 0), 0) + me.wins, starts = [...game.cars, ...(game.retiredCars || [])].reduce((n, c) => n + (c.races || 0), 0);
  const won = game.season.calendar.filter(r => r.status === 'completed').reduce((n, r) => n + (r.earnings || 0), 0), paid = hist.reduce((n, h) => n + (h.payout || 0), 0);
  return pageTitle('Trophy Room') + trophyTabs() + `<div class="scroller">` +
    tiles([tile('Wins', wins, 'team'), tile('Titles', game.titles || 0), tile('Win rate', `${starts ? Math.round(wins / starts * 100) : 0}%`)]) +
    ledger([['Driver', esc(game.driverName)], ['Team', esc(game.teamName)], ['Reputation', `${fameWord(rep)}, ${Math.round(rep)}`], ['Skill', Math.round(game.playerSkill)], ['Races', starts], ['Seasons finished', hist.length], ['Season payouts', fmt$(paid)]]).replace('"ledger"', '"ledger split"') +
    title('This season', place(pos)) + ledger([['Races', me.races], ['Points', me.points], ['Wins', me.wins], ['Top 5s', me.top5], ['Top 10s', me.top10], ['Prize money', fmt$(won)]]).replace('"ledger"', '"ledger split"') +
    (hist.length ? title('Past seasons') + `<ul class="rows" aria-label="Past seasons">${[...hist].reverse().map(h => row({lead: `<span class="value spot ${h.champion ? 'warn' : ''}">${place(h.finalPos)}</span>`, name: esc(h.series), small: `Year ${h.year}, ${plural(h.wins || 0, 'win')}`, end: fmt$(h.payout || 0)})).join('')}</ul>` : '') +
    `</div>` + minor([['retireCareer', 'Retire from Racing']]);
}

function famePanel() {
  let list = [];
  try { list = [...getHallOfFame()].reverse(); } catch {}
  const r = list[shop.pick.fame] || list[0];
  if (!r) return pageTitle('Trophy Room') + trophyTabs() + `<p class="block">No retired drivers yet.</p>`;
  return pageTitle('Trophy Room') + trophyTabs() + `<ul class="rows" aria-label="Retired drivers">${list.map((x, i) => row({act: 'fame', value: i, pressed: x === r, lead: icon('cup'), name: esc(x.driverName), small: esc(x.teamName), end: plural(x.wins, 'win')})).join('')}</ul><div class="scroller">` +
    tiles([tile('Wins', r.wins, 'team'), tile('Titles', r.titles), tile('Seasons', r.seasons)]) +
    ledger([['Last season', `Year ${r.year}, ${esc(r.series)}`], ['Reputation', `${fameWord(r.reputation)}, ${Math.round(r.reputation)}`], ['Cash', fmt$(r.money)], ['Trophies', r.trophies?.length ?? 0], r.sponsors && ['Earned from sponsors', fmt$(r.sponsors.totalEarned)], r.sponsors && ['Last sponsors', esc(r.sponsors.partners.join(', ')) || 'None']]) +
    title('Last season') + ledger([['Races', r.season.races], ['Points', r.season.points], ['Top 5s', r.season.top5], ['Top 10s', r.season.top10]]).replace('"ledger"', '"ledger split"') +
    (r.vehicles?.length ? title('Cars') + `<ul class="rows" aria-label="Cars">${r.vehicles.map(c => row({lead: carPlate(c), name: esc(c.name), small: plural(c.races, 'race'), end: plural(c.wins, 'win')})).join('')}</ul>` : '') + `</div>` + minor([['retireNews', 'Retirement News', String(list.indexOf(r))]]);
}

const PANELS = {dashboard: dashboardPanel, garage: garagePanel, team: teamPanel, office: officePanel, sponsors: sponsorsPanel, standings: standingsPanel, trophies: trophiesPanel};
