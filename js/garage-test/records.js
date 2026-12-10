// The paperwork: Office, Sponsors, Standings and Trophies.

// ── Office ───────────────────────────────────────────────
const officeTabs = () => tabs('office', [['money', 'Money'], ['loans', 'Loans', getLoans().length], ['charity', 'Charity']]);
function officePanel() { return {money: moneyPanel, loans: loansPanel, charity: charityPanel}[shop.tab.office](); }

function moneyPanel() {
  const done = game.season.calendar.filter(r => r.status === 'completed'), cars = Math.max(1, raceEntries().length), fee = SERIES[game.currentSeries].entryFee * cars;
  const sponsors = sponsorIncome(), crew = weeklyExpenses(), left = sponsors - crew - fee;
  return headline(fmt$(game.money)) + officeTabs() + title('Each race') +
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
  return headline(debt ? `You owe ${fmt$(debt)}` : 'No loans', loans.length > 1 ? 1 : 2) + officeTabs() + `<div class="scroller">` +
    (loans.length ? `<ul class="debts" aria-label="Your loans">${owed}</ul>` : '') +
    title('Borrow money', `up to ${fmt$(left)}`) +
    segments('How much', 'loanSize', offers.map(o => [o.id, same ? plural(o.term, 'race') : fmt$(o.sum), o === pick])) +
    ledger([['You get now', fmt$(pick.sum), 'in'], ['You pay back', fmt$(back)], ['What it costs you', fmt$(back - pick.sum), 'out'], ['Time to pay it back', plural(pick.term, 'race')], ['If you are late', `+${Math.round(LOAN_LATE_RATE * 100)}% each race`]], 'This loan') + `</div>` +
    `<div class="acts">${stop ? pill('borrow', stop, {off: true}) : pill('borrow', `Borrow ${fmt$(pick.sum)}`, {value: pick.id})}</div>` + note();
}

function charityPanel() {
  const rep = game.reputation ?? 50, pick = CHARITY_CAUSES.find(c => c.id === shop.pick.cause) || CHARITY_CAUSES[0], cost = charityCost(pick, game.currentSeries);
  return headline('Charity') + officeTabs() + tiles([tile('Your reputation', Math.round(rep), 'team'), tile('Given so far', fmt$(game.charityGiven || 0))]) +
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
const sponsorDeals = () => shop.tab.sponsors === 'offers' ? game.sponsorship.offers : game.sponsorship.contracts;

function sponsorsPanel() {
  const s = game.sponsorship, offers = shop.tab.sponsors === 'offers', head = tabs('sponsors', [['offers', 'Offers', s.offers.length], ['partners', 'Partners']]);
  const list = sponsorDeals(), deal = list.find(d => d.id === shop.pick.sponsors) || list[0], room = sponsorshipCapacity();
  shop.pick.sponsors = deal?.id || null;
  const open = offers ? [] : ['primary', 'secondary', 'tertiary'].flatMap(t => Array.from({length: Math.max(0, room[t] - tierContracts(t).length)}, () => row({lead: icon('plus'), name: 'Open spot', small: TIER_WORDS[t]})));
  const totals = offers ? '' : ledger([['All sponsors, each race', fmt$(sponsorIncome())], ['Earned from sponsors', fmt$(s.totalEarned)]]);
  if (!deal) return headline(offers ? 'No offers' : 'No partners') + head + (open.length ? `<ul class="rows" aria-label="Partners">${open.join('')}</ul>` : '') + totals;
  const co = sponsorCompany(deal.companyId), rivals = [...tierContracts(co.tier)].sort((a, b) => a.pay - b.pay), full = rivals.length >= room[co.tier], races = deal.expires - s.weekend;
  if (full && !rivals.some(c => c.id === shop.pick.replace)) shop.pick.replace = rivals[0].id;
  return headline(co.name, offers && full ? 1 : 2) + head + `<ul class="rows" aria-label="${offers ? 'Offers' : 'Partners'}">${list.map(d => {
    const c = sponsorCompany(d.companyId);
    return row({act: 'deal', value: d.id, pressed: d === deal, lead: brandChip(c), name: esc(c.name), small: TIER_WORDS[c.tier], end: fmt$(d.pay), endSmall: 'each race'});
  }).join('')}${open.join('')}</ul>` + tiles([tile('Each race', fmt$(deal.pay), 'team'), tile(BONUS_WORDS[co.tier], fmt$(deal.bonus)), tile('Ends after', `<small>Year</small> ${deal.endYear}`)]) +
    (offers ? ledger([['Why they called', esc(whyCalled(deal.reason))], ['Offer ends in', plural(races, 'race')]]) +
      (full ? select('replace', 'Takes the place of', rivals.map(c => [c.id, `${esc(sponsorCompany(c.companyId).name)}, ${fmt$(c.pay)} each race`]), shop.pick.replace) : '') +
      `<div class="acts">${pill('sign', full ? 'Sign and Replace' : 'Sign', {value: deal.id})}${pill('decline', 'Decline', {calm: true, value: deal.id})}</div>` : totals) + note();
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
  const series = SERIES[game.currentSeries], head = `<div class="head">${headline(series.name)}${tabs('standings', [['standings', 'Standings'], ['schedule', 'Schedule']])}</div>`;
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

// ── Trophies ─────────────────────────────────────────────
const trophyTabs = () => tabs('trophies', [['case', 'Trophy Case'], ['career', 'Career'], ['fame', 'Hall of Fame']]);
function trophiesPanel() { return {case: casePanel, career: careerPanel, fame: famePanel}[shop.tab.trophies](); }

// Championships lead the shelf, then the newest wins.
const trophyShelf = () => ensureTrophies().filter(t => (shop.cups.kind === 'all' || t.kind === shop.cups.kind) && (shop.cups.series === 'all' || t.series === +shop.cups.series))
  .sort((a, b) => (b.kind === 'championship') - (a.kind === 'championship') || b.series - a.series || b.year - a.year || (b.race || 0) - (a.race || 0));
const trophyName = t => t.kind === 'championship' ? `${SERIES[t.series].name} Champion` : t.track || 'Race Winner';

function trophyFacts(t) {
  if (t.kind === 'championship') return tiles([tile('Wins', t.wins ?? 0, 'team'), tile('Top 5s', t.top5 ?? 0), tile('Points', t.points ?? 0)]) + ledger([['Series', SERIES[t.series].name], ['Year', t.year], ['Races', t.starts ?? 'Not recorded'], ['Top 10s', t.top10 ?? 'Not recorded']]).replace('"ledger"', '"ledger split"');
  return tiles([tile('Started', t.startingPosition ? place(t.startingPosition) : '&ndash;', 'team'), tile('Points', t.points ?? '&ndash;'), tile('Won', t.earnings == null ? '&ndash;' : fmt$(t.earnings))]) +
    ledger([['Series', SERIES[t.series].name], ['Race', `${t.race ?? '?'}, Year ${t.year}`], ['Car', t.carName ? `#${esc(t.carNumber)} ${esc(t.carName)}` : 'Not recorded'], ['Difficulty', t.difficulty ? difficultyById(t.difficulty).name : 'Not recorded'], ['Race type', t.simulated === true ? 'Simulated' : t.simulated === false ? 'Driven' : 'Not recorded']]);
}

function casePanel() {
  const list = trophyShelf(), t = list[shop.pick.trophies] || list[0], {kind, series} = shop.cups;
  const top = trophyTabs() + (game.trophies.length ? `<div class="inputs">${select('cup-kind', 'Award', [['all', 'All awards'], ['win', 'Race wins'], ['championship', 'Championships']], kind, true)}${select('cup-series', 'Series', [['all', 'All series'], ...SERIES.map((s, i) => [String(i), s.name])], series, true)}</div>` : '');
  if (!t) return headline('No trophies') + top;
  return headline(trophyName(t), 2) + top + `<ul class="rows" aria-label="Trophies">${list.map((x, i) => row({act: 'trophy', value: i, pressed: x === t, name: esc(trophyName(x)), small: SERIES[x.series].name, end: `Year ${x.year}`})).join('')}</ul>` + trophyFacts(t);
}

const fameWord = rep => rep >= 80 ? 'Legend' : rep >= 60 ? 'Respected' : rep >= 40 ? 'Known' : rep >= 20 ? 'Rookie' : 'Unknown';

function careerPanel() {
  const hist = game.history || [], me = getStandings().find(e => e.id === 'player'), pos = getPlayerStandingPos(), rep = game.reputation ?? 50;
  const wins = hist.reduce((n, h) => n + (h.wins || 0), 0) + me.wins, starts = [...game.cars, ...(game.retiredCars || [])].reduce((n, c) => n + (c.races || 0), 0);
  const won = game.season.calendar.filter(r => r.status === 'completed').reduce((n, r) => n + (r.earnings || 0), 0), paid = hist.reduce((n, h) => n + (h.payout || 0), 0);
  return headline(game.driverName, 1) + trophyTabs() + `<div class="scroller">` +
    tiles([tile('Wins', wins, 'team'), tile('Titles', game.titles || 0), tile('Win rate', `${starts ? Math.round(wins / starts * 100) : 0}%`)]) +
    ledger([['Team', esc(game.teamName)], ['Reputation', `${fameWord(rep)}, ${Math.round(rep)}`], ['Skill', Math.round(game.playerSkill)], ['Races', starts], ['Seasons finished', hist.length], ['Season payouts', fmt$(paid)]]).replace('"ledger"', '"ledger split"') +
    title('This season', place(pos)) + ledger([['Races', me.races], ['Points', me.points], ['Wins', me.wins], ['Top 5s', me.top5], ['Top 10s', me.top10], ['Prize money', fmt$(won)]]).replace('"ledger"', '"ledger split"') +
    (hist.length ? title('Past seasons') + `<ul class="rows" aria-label="Past seasons">${[...hist].reverse().map(h => row({lead: `<span class="value spot ${h.champion ? 'warn' : ''}">${place(h.finalPos)}</span>`, name: esc(h.series), small: `Year ${h.year}, ${plural(h.wins || 0, 'win')}`, end: fmt$(h.payout || 0)})).join('')}</ul>` : '') +
    `</div>` + minor([['retireCareer', 'Retire from Racing']]);
}

function famePanel() {
  let list = [];
  try { list = [...getHallOfFame()].reverse(); } catch {}
  const r = list[shop.pick.fame] || list[0];
  if (!r) return headline('Hall of Fame') + trophyTabs() + `<ul class="rows">${row({name: 'No retired drivers yet'})}</ul>`;
  return headline(r.driverName, 1) + trophyTabs() + `<ul class="rows" aria-label="Retired drivers">${list.map((x, i) => row({act: 'fame', value: i, pressed: x === r, lead: icon('cup'), name: esc(x.driverName), small: esc(x.teamName), end: plural(x.wins, 'win')})).join('')}</ul><div class="scroller">` +
    tiles([tile('Wins', r.wins, 'team'), tile('Titles', r.titles), tile('Seasons', r.seasons)]) +
    ledger([['Last season', `Year ${r.year}, ${esc(r.series)}`], ['Reputation', `${fameWord(r.reputation)}, ${Math.round(r.reputation)}`], ['Cash', fmt$(r.money)], ['Trophies', r.trophies?.length ?? 0], r.sponsors && ['Earned from sponsors', fmt$(r.sponsors.totalEarned)], r.sponsors && ['Last sponsors', esc(r.sponsors.partners.join(', ')) || 'None']]) +
    title('Last season') + ledger([['Races', r.season.races], ['Points', r.season.points], ['Top 5s', r.season.top5], ['Top 10s', r.season.top10]]).replace('"ledger"', '"ledger split"') +
    (r.vehicles?.length ? title('Cars') + `<ul class="rows" aria-label="Cars">${r.vehicles.map(c => row({lead: carPlate(c), name: esc(c.name), small: plural(c.races, 'race'), end: plural(c.wins, 'win')})).join('')}</ul>` : '') + `</div>` + minor([['retireNews', 'Retirement News', String(list.indexOf(r))]]);
}

const PANELS = {race: racePanel, garage: garagePanel, team: teamPanel, office: officePanel, sponsors: sponsorsPanel, standings: standingsPanel, trophies: trophiesPanel};
