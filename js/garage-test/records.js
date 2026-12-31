// The paperwork: Finances, Sponsors, Season and the Trophy Room.

// ── Finances ─────────────────────────────────────────────
const officeTabs = () => tabs('office', [['money', 'Money'], ['loans', 'Loans', getLoans().length], ['charity', 'Charity']]);
function officePanel() { return {money: moneyPanel, loans: loansPanel, charity: charityPanel}[shop.tab.office](); }

function moneyPanel() {
  const done = game.season.calendar.filter(r => r.status === 'completed'), cars = Math.max(1, raceEntries().length), fee = SERIES[game.currentSeries].entryFee * cars;
  const sponsors = sponsorIncome(), crew = weeklyExpenses(), left = sponsors - crew - fee;
  return pageTitle('Finances') + officeTabs() + title('Each race') +
    ledger([['Sponsors pay you', signed(sponsors), sponsors ? 'in' : ''], ['You pay your crew', signed(-crew), crew ? 'out' : ''], [`You pay to enter ${plural(cars, 'car')}`, signed(-fee), fee ? 'out' : ''], ['Before prize money', signed(left), `total ${left < 0 ? 'out' : 'in'}`]], 'Each race') +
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
  return pageTitle('Finances') + officeTabs() + tiles([tile('Your reputation', Math.round(rep)), tile('Given so far', fmt$(game.charityGiven || 0))]) +
    `<ul class="rows" aria-label="Causes">${CHARITY_CAUSES.map(c => row({act: 'cause', value: c.id, pressed: c === pick, name: esc(c.name), small: esc(c.blurb), end: `<span class="good">+${charityRepGain(c, rep)}</span>`, endSmall: 'reputation'})).join('')}</ul>` +
    `<div class="acts">${canDonate() ? pill('donate', 'Donate', {price: fmt$(cost), value: pick.id}) : pill('donate', 'Donated This Race', {off: true})}</div>` + note();
}

// ── Sponsors ─────────────────────────────────────────────
const TIER_WORDS = {primary: 'Primary', secondary: 'Secondary', tertiary: 'Tertiary'};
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

// What an offer says and how you can answer it. In the offseason a sponsor can also be talked up (js/preview/offseason.js).
function offerWords(o) { return `Answer in ${plural(o.expires - game.sponsorship.weekend, 'race')}<br>${esc(whyCalled(o.reason))}`; }
function offerButtons(o) { return smallPill('decline', 'Decline', o.id, {calm: true}) + smallPill('sign', 'Sign', o.id); }

// One band for each size of deal: what you have on the left, who is calling on the right.
function sponsorsPanel() {
  const s = game.sponsorship, room = sponsorshipCapacity(), tiers = ['primary', 'secondary', 'tertiary'];
  const card = (deal, end, small = '', buttons = '') => {
    const co = sponsorCompany(deal.companyId);
    return `<li class="person deal">${brandChip(co)}<p class="who"><b>${esc(co.name)}</b><small>${BONUS_WORDS[co.tier]} ${fmt$(deal.bonus)}${end}</small></p><span class="ovr">${fmt$(deal.pay)}<small>each race</small></span>${small && `<p class="pay">${small}</p>`}${buttons}</li>`;
  };
  const bands = tiers.filter(t => room[t] || tierContracts(t).length || s.offers.some(o => sponsorCompany(o.companyId).tier === t)).map(t => {
    const name = TIER_WORDS[t], deals = tierContracts(t), calls = s.offers.filter(o => sponsorCompany(o.companyId).tier === t);
    const yours = deals.map(c => card(c, `, <span class="whole">to Year ${c.endYear}</span>`)).concat(Array.from({length: Math.max(0, room[t] - deals.length)}, () => `<li class="person open">${icon('plus')}<p class="who"><b>Open spot</b></p></li>`));
    const offers = calls.map(o => card(o, `, <span class="whole">to Year ${o.endYear}</span>`, offerWords(o), `<div class="pair">${offerButtons(o)}</div>`));
    return `<section class="tier" aria-label="${name}"><h2>${name}<span>${deals.length} of ${room[t]}</span></h2><div class="both"><ul class="people" aria-label="Your ${name.toLowerCase()} sponsors">${yours.join('')}</ul>${
      calls.length ? `<ul class="people" aria-label="${name} offers">${offers.join('')}</ul>` : '<p class="none">No offers</p>'}</div></section>`;
  });
  return pageTitle('Sponsors', `${fmt$(sponsorIncome())} each race, ${fmt$(s.totalEarned)} earned so far`) +
    `<div class="both heads">${title('Your Sponsors')}${title('Offers', s.offers.length || '')}</div><div class="tiers">${bands.join('')}</div>` + note();
}

// ── Season ────────────────────────────────────────────
// Championship tables are driver standings: the driver first, then the team.
function whoIs(entry) {
  if (entry.isPlayer) return {driver: game.driverName, team: game.teamName};
  if (entry.isTeamCar) return {driver: driverOf(entry.driverId || hireForCar(entry.id)?.driverId)?.name || entry.name, team: game.teamName};
  const [, team, driver] = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(entry.name || '') || [0, '', entry.name];
  return {driver, team};
}

// What the table says, for the TV in the shop and for the page when there is no shop to show.
// Every column is a name, the side it lines up on, and whether a phone leaves it out.
function boardSheet() {
  const series = SERIES[game.currentSeries], show = boardTab(), run = inPlayoffs() && playoffs();
  // Elimination Style is boxes instead of a table: {name, boxes} for every round.
  if (show === 'playoffs' && run.format === 'elimination') return {title: 'Elimination', columns: [], rows: [], foot: [], rounds: knockoutColumns()};
  // How a Premier title is decided (js/preview/playoffs.js), and the line that marks it: in the standings under the last
  // driver who would get in while the regular season runs, and in the schedule where the races for the title start.
  const system = typeof pointSystem === 'function' ? pointSystem() : 'full', chaseRun = system === 'chase';
  const marked = (rows, at, line, tone) => [...rows.slice(0, at), {line, tone, cells: []}, ...rows.slice(at)];
  if (show === 'schedule') {
    const done = game.season.calendar.filter(r => r.status === 'completed'), best = n => done.filter(r => r.playerResult?.position <= n).length, first = system === 'full' ? Infinity : regularRaces();
    const races = game.season.calendar.map((r, i) => ({me: i === game.season.raceIndex, title: i >= first, cells: [r.raceNum, r.trackName, r.playerResult ? place(r.playerResult.position) : r.status === 'skipped' ? 'Skipped' : i === game.season.raceIndex ? 'Next' : '', r.playerResult ? r.playerPoints : '', r.playerResult ? fmt$(r.earnings) : '']}));
    return {
      columns: [['Race'], ['Track', 'left'], ['Finish'], ['Points', '', true], ['Cash Earned']],
      rows: system === 'full' ? races : marked(races, first, chaseRun ? 'Chase begins here' : 'Playoffs begin here', 'good'),
      foot: [['', `Races ${done.length}`], ['', `Wins ${best(1)}`], ['', `Top 5s ${best(5)}`], ['', `Top 10s ${best(10)}`], ['', `Cash Earned ${fmt$(done.reduce((n, r) => n + (r.earnings || 0), 0))}`]],
    };
  }
  const chase = show === 'playoffs', table = chase ? playoffStandings() : run ? regularStandings() : getStandings(), cut = run || system === 'full' ? 0 : chaseRun ? chaseField() : KNOCKOUT[0].size, up = chase ? 0 : run ? run.size : cut || series.promotionSpots, down = chase ? 0 : series.relegationSpots;
  const drivers = table.map((e, i) => {
    const {driver, team} = whoIs(e);
    return {id: e.id, team, me: e.isPlayer, ours: e.isTeamCar, zone: i < up ? 'up' : i >= table.length - down ? 'down' : '', rival: (game.rivalries || []).includes(e.id),
      cells: [i + 1, driver, e.races, e.wins, e.top5, e.points, i ? `\u2212${table[0].points - e.points}` : `+${e.points - (table[1]?.points ?? e.points)}`]};
  });
  return {
    title: chase ? 'Chase Standings' : run && 'Final Regular Season Standings',
    columns: [['Pos'], ['Driver', 'left'], ['Races', '', true], ['Wins'], ['Top 5', '', true], ['Points'], ['Gap', '', true]],
    rows: cut && cut < drivers.length ? marked(drivers, cut, chaseRun ? 'Chase Cut Line' : 'Playoff Cut Line', 'bad') : drivers,
    foot: [up && !cut && ['good', `Top ${up}`, run ? 'race for the title' : `move up to the ${SERIES[series.level + 1].name}`], down && ['bad', `Bottom ${down}`, 'can move down']].filter(Boolean),
  };
}

// The page the Season tab is on. The playoffs have one of their own once they have started (js/preview/playoffs.js).
// While you are in them that page comes first, and the first page is the one Season opens on.
const boardPages = () => {
  const pages = [['standings', 'Standings'], ['schedule', 'Schedule']];
  if (inPlayoffs()) pages.splice(stillIn(myRow()) ? 0 : 1, 0, ['playoffs', playoffs().format === 'chase' ? 'Chase Standings' : 'Elimination']);
  return pages;
};
const boardTab = () => { const pages = boardPages(); return (pages.find(([id]) => id === shop.tab.standings) || pages[0])[0]; };
const boardTabs = () => boardPages().map(([id, name]) => [id, name, boardTab() === id]);

// The TV in the shop shows the table. Without the shop, or on a phone, the page does.
const onTV = () => shop.place === 'standings' && !!scene?.data && !narrow.matches;
const TV_ROWS = 17;
// The first row on the TV. It opens with you in the middle.
function boardTop(count, me) { return clamp(shop.top ?? me - (TV_ROWS >> 1), 0, Math.max(0, count - TV_ROWS)); }

// With the TV up, this table is out of sight but still there for the keyboard and screen readers.
function standingsPanel() {
  const {columns, rows, foot, title: heading, rounds} = boardSheet(), tv = onTV();
  const name = x => !x.id ? esc(x.cells[1]) : `<button type="button" data-act="driver" data-value="${esc(x.id)}" data-key="driver-${esc(x.id)}">${esc(x.cells[1])}<span class="mate">${esc(x.team)}</span></button>${x.rival ? '<span class="rival">Rival</span>' : ''}`;
  const side = ([, left, wide]) => `class="${left ? 'l' : ''}${wide ? ' x' : ''}"`;
  const box = x => !x ? '<li></li>' : `<li class="${x.tone}${x.me ? ' me' : ''}"><button type="button" data-act="driver" data-value="${esc(x.id)}"><b>${esc(x.name)}</b>${x.rival ? '<span class="rival">Rival</span>' : ''}<span>${x.points}</span></button></li>`;
  const table = rounds ? `<div class="rounds">${rounds.map(r => `<section aria-label="${r.name}"><h3>${r.name}</h3><ol>${r.boxes.map(box).join('')}</ol></section>`).join('')}</div>` : `<table><thead><tr>${columns.map(c => `<th ${side(c)}>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(x => x.line ? `<tr class="cut ${x.tone}"><td colspan="${columns.length}"><span>${x.line}</span></td></tr>` : `<tr class="${x.me ? 'me' : x.ours ? 'ours' : ''} ${x.zone || ''}${x.title ? ' title-race' : ''}">${x.cells.map((v, k) => `<td ${side(columns[k])}>${k === 1 ? name(x) : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<div class="board-head${boardTabs().length > 2 ? ' three' : ''}"><div>${pageTitle('Season')}${inPreview && !pointsLock() ? minor([['format', 'Change Championship Format']]) : ''}</div>${segments('Show', 'tab', boardTabs())}</div>` +
    (tv ? `<div class="sr">${table}</div>` : `<section class="board">${heading ? title(heading) : ''}<div class="scroll" tabindex="0">${table}</div>${foot.length ? `<p class="foot">${foot.map(([tone, lead, rest = '']) => `<span><b class="${tone}">${esc(lead)}</b> ${esc(rest)}</span>`).join('')}</p>` : ''}</section>`);
}

// ── Trophy Room ──────────────────────────────────────────
// In the preview the Hall of Fame is on the Career page instead.
const trophyTabs = () => tabs('trophies', [['case', 'Trophies'], ['career', 'Career'], !inPreview && ['fame', 'Hall of Fame']].filter(Boolean));
function trophiesPanel() { const t = shop.solo && pickedTrophy(); return t ? soloPanel(t) : {case: casePanel, career: careerPanel, fame: famePanel}[shop.tab.trophies](); }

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
  list.length = count;
  // The full room is exactly one floor.
  if (count === TROPHY_STOCK.room) while (floorsFor(list) > 1) list.pop();
  return made[count] = list;
}

const allTrophies = () => TROPHY_STOCK[shop.stock] ? stockTrophies(TROPHY_STOCK[shop.stock]) : [...ensureTrophies(), ...(inPreview && game.seasonTrophies || [])];
// When in its season a trophy was won. A championship comes after every race.
const wonAt = t => t.after ?? t.race ?? 99;
const shownTrophies = () => allTrophies().filter(t => (shop.cups.kind === 'all' || t.kind === shop.cups.kind) && (shop.cups.series === 'all' || t.series === +shop.cups.series));
const pickedTrophy = () => allTrophies().find(t => t.id === shop.pick.trophy);

// A floor has fifteen shelves with four places each. A very wide trophy takes two of them.
// Every trophy goes to the first place it fits, in the order won, so an old one never moves.
const SHELVES = 15, WIDE_CUPS = ['grassroots-championship'];
function shelve(keys) {
  const full = [], out = [];
  let first = 0;
  for (const key of keys) {
    const wide = WIDE_CUPS.includes(key), tries = wide ? [1, 0, 2] : [1, 2, 0, 3];
    for (let shelf = first; ; shelf++) {
      const used = full[shelf] ||= [], at = tries.find(k => !used[k] && !(wide && used[k + 1]));
      if (at === undefined) continue;
      used[at] = true;
      if (wide) used[at + 1] = true;
      out.push({floor: Math.floor(shelf / SHELVES), shelf: shelf % SHELVES, at, wide});
      break;
    }
    while (full[first] && [0, 1, 2, 3].every(k => full[first][k])) first++;
  }
  return out;
}
const floorsFor = list => 1 + Math.max(0, ...shelve(list.map(trophyModelKey)).map(x => x.floor));
const trophyFloors = () => floorsFor(trophyOrder());
const trophyName = t => t.kind === 'regular' ? 'Regular Season Champion' : t.kind === 'championship' ? `${SERIES[t.series].name} Champion` : t.track || 'Race Winner';

function trophyFacts(t) {
  const split = list => ledger(list).replace('"ledger"', '"ledger split"');
  if (t.kind !== 'win') return split([['Year', t.year], ['Points', t.points ?? 0], ['Races', t.starts ?? 'Not recorded'], ['Wins', t.wins ?? 0], ['Top 5s', t.top5 ?? 0], ['Top 10s', t.top10 ?? 'Not recorded']]);
  return split([['Series', SERIES[t.series].shortName ? SERIES[t.series].name.replace(/ (Cup|Series|Cup Series)$/, '') : ''], ['Started', t.startingPosition ? place(t.startingPosition) : '&ndash;'], ['Points', t.points ?? '&ndash;'], ['Won', t.earnings == null ? '&ndash;' : fmt$(t.earnings)], ['Car', t.carNumber ? `#${esc(t.carNumber)}` : '&ndash;'], ['Race', t.simulated === true ? 'Simulated' : t.simulated === false ? 'Driven' : '&ndash;']]) ;
}

// One trophy in a dark room of its own.
function soloPanel(t) {
  return backTo('unsolo', 'Trophy Room') + pageTitle(trophyName(t), t.race ? `Race ${t.race}, Year ${t.year}` : `Year ${t.year}`) + trophyFacts(t).replace(' split', '');
}

// Every trophy, newest first. Picking one takes you to the shelf it stands on.
function casePanel() {
  const list = [...shownTrophies()].sort((a, b) => b.year - a.year || wonAt(b) - wonAt(a)), all = allTrophies(), titles = all.filter(t => t.kind === 'championship').length, t = pickedTrophy(), {kind, series} = shop.cups;
  return pageTitle('Trophy Room', `${plural(all.filter(t => t.kind === 'win').length, 'race win')}, ${plural(titles, 'championship')}`) + trophyTabs() +
    (all.length ? `<div class="inputs">${select('cup-kind', 'Award', [['all', 'All trophies'], ['win', 'Race wins'], ['championship', 'Championships'], inPreview && ['regular', 'Regular seasons']].filter(Boolean), kind, true)}${select('cup-series', 'Series', [['all', 'All series'], ...SERIES.map((s, i) => [String(i), s.name])], series, true)}</div>` : '') +
    (list.length ? `<ul class="rows" aria-label="Trophies">${list.map(x => row({act: 'trophy', value: x.id, pressed: x === t, name: esc(trophyName(x)), small: x.race ? `Race ${x.race}, Year ${x.year}` : `Year ${x.year}`, end: x.kind !== 'win' ? icon('cup') : ''})).join('')}</ul>` : `<p class="block">${all.length ? 'No trophies match.' : 'Win a race to earn your first trophy.'}</p>`) +
    (t ? `<div class="facts-of"><div class="title"><h2>${esc(trophyName(t))}</h2><button type="button" class="cross" data-act="trophy" data-value="${esc(t.id)}" data-key="shut-trophy" aria-label="Back to the whole room">${icon('x')}</button></div>${trophyFacts(t)}${scene?.data ? `<div class="acts">${pill('solo', 'View Trophy')}</div>` : ''}</div>` : '');
}

const fameWord = rep => rep >= 80 ? 'Legend' : rep >= 60 ? 'Respected' : rep >= 40 ? 'Known' : rep >= 20 ? 'Rookie' : 'Unknown';

function careerPanel() {
  const hist = game.history || [], me = getStandings().find(e => e.id === 'player'), pos = getPlayerStandingPos(), rep = game.reputation ?? 50;
  const wins = hist.reduce((n, h) => n + (h.wins || 0), 0) + me.wins, starts = [...game.cars, ...(game.retiredCars || [])].reduce((n, c) => n + (c.races || 0), 0);
  const won = game.season.calendar.filter(r => r.status === 'completed').reduce((n, r) => n + (r.earnings || 0), 0), paid = hist.reduce((n, h) => n + (h.payout || 0), 0);
  return pageTitle('Trophy Room') + trophyTabs() + `<div class="scroller">` +
    tiles([tile('Wins', wins), tile('Titles', game.titles || 0), tile('Win rate', `${starts ? Math.round(wins / starts * 100) : 0}%`)]) +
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
    tiles([tile('Wins', r.wins), tile('Titles', r.titles), tile('Seasons', r.seasons)]) +
    ledger([['Last season', `Year ${r.year}, ${esc(r.series)}`], ['Reputation', `${fameWord(r.reputation)}, ${Math.round(r.reputation)}`], ['Cash', fmt$(r.money)], ['Trophies', r.trophies?.length ?? 0], r.sponsors && ['Earned from sponsors', fmt$(r.sponsors.totalEarned)], r.sponsors && ['Last sponsors', esc(r.sponsors.partners.join(', ')) || 'None']]) +
    title('Last season') + ledger([['Races', r.season.races], ['Points', r.season.points], ['Top 5s', r.season.top5], ['Top 10s', r.season.top10]]).replace('"ledger"', '"ledger split"') +
    (r.vehicles?.length ? title('Cars') + `<ul class="rows" aria-label="Cars">${r.vehicles.map(c => row({lead: carPlate(c), name: esc(c.name), small: plural(c.races, 'race'), end: plural(c.wins, 'win')})).join('')}</ul>` : '') + `</div>` + minor([['retireNews', 'Retirement News', String(list.indexOf(r))]]);
}

const PANELS = {dashboard: dashboardPanel, garage: garagePanel, team: teamPanel, office: officePanel, sponsors: sponsorsPanel, standings: standingsPanel, trophies: trophiesPanel};
