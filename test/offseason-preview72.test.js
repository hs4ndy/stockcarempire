// The offseason week of the Version 1.0 Preview (js/preview/offseason.js), run on the game's own rules.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const {entries} = require('./helpers/race-sources.cjs');

// The shop's own words and boxes are stood in for: only the rules are under test here.
function career({series = 2, pos = 5, reputation = 80, staff = [], seed = 7} = {}) {
  const store = new Map(), c = vm.createContext({console, localStorage: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)}});
  for (const [f, s] of entries(['js/data.js', 'js/game.js', 'js/race.js'])) vm.runInContext(s, c, {filename: f});
  vm.runInContext(`let seed = ${seed}; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const TIER_WORDS = {primary: 'Primary', secondary: 'Secondary', tertiary: 'Tertiary'}, ACTIONS = {}, BOX_ACTIONS = {}, asked = [];
    let shopTasks = () => [{go: 'sponsors', name: 'offers'}, {name: 'repair'}], offerWords = () => 'words', offerButtons = () => 'buttons', answer = true;
    const $ = () => ({addEventListener() {}}), plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's'), sure = async box => { asked.push(box); return answer; };
    const smallPill = (act, text) => text + ';', shop = {}, MAKER_CARS = Object.fromEntries(SERIES.map((s, i) => [s.id, Array(i + 1).fill({})]));`, c);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/preview/offseason.js'), 'utf8'), c, {filename: 'offseason.js'});
  vm.runInContext(`
    newGame('Team', 'Driver', 'Car');
    saveToSlot(0);
    Object.assign(game, {currentSeries: ${series}, money: 1e9, reputation: ${reputation}});
    game.season = {year: 3, raceIndex: 0, calendar: generateCalendar(${series}), aiTeams: generateAITeams(${series}), standings: []};
    for (const id of ${JSON.stringify(staff)}) hireStaff(id);
    game.sponsorship = freshSponsorship();
    rebuildStandings();
    // A season of yours that finishes in this place, on points.
    function season(pos = ${pos}) {
      const s = game.sponsorship, all = game.season.standings, me = all.find(e => e.id === 'player'), others = all.filter(e => e !== me);
      others.forEach((e, i) => Object.assign(e, {points: 5000 - 10 * (i + (i + 1 >= pos ? 1 : 0)), races: 30}));
      Object.assign(me, {points: 5000 - 10 * (pos - 1), races: 30, wins: 2, top5: 9, top10: 15});
      for (const r of game.season.calendar) r.status = 'completed';
      game.season.raceIndex = game.season.calendar.length;
      s.recent = [2, 4, 9, 1, 6]; s.podiums = 3; s.hasDebuted = true;
      return endSeason();
    }
    const company = o => sponsorCompany(o.companyId), names = list => list.map(o => company(o).name);
    // Fills every spot with a deal that ends with the season.
    function fill(end = game.season.year) {
      const room = sponsorshipCapacity(), s = game.sponsorship;
      for (const tier of Object.keys(room)) for (const co of SPONSOR_CATALOG.filter(c => c.series === game.currentSeries && c.tier === tier).slice(0, room[tier]))
        s.contracts.push({id: 'contract' + ++s.sequence, companyId: co.id, pay: co.pay, bonus: co.pay / 4, endYear: end});
    }`, c);
  return async code => { const out = await vm.runInContext(`(async () => JSON.stringify(await (async () => { ${code} })() ?? null))()`, c); return JSON.parse(out); };
}

test('every deal that ends comes back once as an offer to extend, near what it paid', async () => {
  for (const series of [0, 1, 2]) for (const pos of [6, 12, 25]) {
    const r = await career({series, pos})(`fill(); const had = game.sponsorship.contracts.map(c => c.companyId); season(); const s = game.sponsorship, stay = wantToExtend();
      return {had, moved: game.currentSeries !== ${series}, stay: stay.map(o => o.companyId), fair: stay.every(o => { const w = sponsorWorth(company(o)), step = payStep(w); return o.pay >= w * .9 - step && o.pay <= w + step && o.renews.pay === company(o).pay && o.endYear >= game.season.year && o.guaranteed && o.expires > s.weekend; }),
        once: new Set(s.offers.map(o => o.companyId)).size === s.offers.length, starters: s.offers.filter(o => o.guaranteed && !o.renews).length, left: s.contracts.length, week: inOffseason()};`);
    assert.equal(r.week, true);
    assert.equal(r.left, 0);
    assert.equal(r.once, true);
    if (r.moved) assert.equal(r.stay.length, 0);
    else { assert.deepEqual(r.stay.sort(), r.had.sort()); assert.equal(r.fair, true); assert.equal(r.starters, 0); }
  }
});

test('a champion whose title sponsor is up for renewal hears from it once', async () => {
  const r = await career({pos: 1})(`const s = game.sponsorship; for (const co of SPONSOR_CATALOG.filter(c => c.series === 2 && c.gate === 'H').slice(0, 2)) s.contracts.push({id: 'c' + co.id, companyId: co.id, pay: co.pay, bonus: 1, endYear: 3});
    season(); return {ids: s.offers.map(o => o.companyId), stay: wantToExtend().length};`);
  assert.equal(new Set(r.ids).size, r.ids.length);
  assert.equal(r.stay, 2);
});

test('deals with years left stay, and new companies call for the open spots', async () => {
  const r = await career()(`fill(4); const s = game.sponsorship; s.contracts.splice(2); const kept = s.contracts.map(c => c.id); season(); const room = sponsorshipCapacity();
    return {same: s.contracts.map(c => c.id).join() === kept.join(), stay: wantToExtend().length, calls: s.offers.length, over: Object.keys(room).some(t => [...s.contracts, ...s.offers].filter(o => company(o).tier === t).length > room[t])};`);
  assert.deepEqual(r, {same: true, stay: 0, calls: 5, over: false});
});

test('moving to another series ends the old deals and brings its own first offers', async () => {
  const r = await career({series: 1, pos: 1})(`fill(9); season(); return {series: game.currentSeries, contracts: game.sponsorship.contracts.length, stay: wantToExtend().length, offers: game.sponsorship.offers.map(o => company(o).series), week: inOffseason(), makers: makersWait()};`);
  assert.equal(r.series, 2);
  assert.equal(r.contracts + r.stay, 0);
  assert.ok(r.offers.length >= 1 && r.offers.every(s => s === 2));
  assert.equal(r.week && r.makers, true);
});

test('the chance falls with every dollar, every extra season and every no, and their own terms are certain', async () => {
  for (const setup of [{reputation: 10, pos: 30}, {reputation: 60, pos: 12}, {reputation: 100, pos: 2, staff: ['director05']}]) {
    const r = await career(setup)(`fill(); season(); const o = wantToExtend()[0], own = dealLength(o), bad = [];
      const at = (raise, more = 0) => dealChance(o, o.pay * (1 + raise), own + more);
      for (let no = 0; no < 3; no++) { o.refused = no; let last = 1; if (at(0) !== 1) bad.push('own terms');
        for (let x = 0; x <= .6; x += .01) { const now = at(x); if (now > last || now < 0 || (x > 0 && now > .99)) bad.push([no, x, now]); if (at(x, 1) > now || at(x, -1) < now) bad.push(['length', no, x]); last = now; } }
      const row = no => { o.refused = no; return [.05, .1, .15, .2, .3, .4].map(x => Math.round(at(x) * 100)); }, first = row(0), second = row(1), third = row(2);
      return {bad, first, harder: second.every((n, i) => n <= first[i]) && third.every((n, i) => n <= second[i]), lost: at(.6)};`);
    assert.deepEqual(r.bad, []);
    assert.equal(r.harder, true);
    assert.equal(r.lost, 0);
    assert.ok(r.first[0] > 40 && r.first[5] < 60, String(r.first));
  }
});

test('the answers come as often as the bar says', async () => {
  const r = await career()(`fill(); season(); const o = wantToExtend()[0], ask = Math.round(o.pay * 1.15), own = dealLength(o), kept = JSON.stringify(o); let yes = 0; const chance = dealChance(o, ask, own), n = 6000;
    const save = saveGame; saveGame = () => true;
    for (let i = 0; i < n; i++) { const one = {...JSON.parse(kept)}; if (putTerms(one, ask, own).yes) yes++; }
    return {chance, rate: yes / n};`);
  assert.ok(Math.abs(r.chance - r.rate) < .025, JSON.stringify(r));
});

test('a yes changes the offer to the agreed terms and signs like any other; the third no ends it; both are saved', async () => {
  const r = await career()(`fill(); season(); const s = game.sponsorship, [a, b] = wantToExtend(), before = b.pay;
    const roll = sponsorRandom; sponsorRandom = () => 0; const said = putTerms(a, a.pay * 1.1, 4).yes, terms = {pay: a.pay, bonus: a.bonus, endYear: a.endYear, agreed: a.agreed};
    const signed = acceptSponsorOffer(a.id).ok, deal = s.contracts.find(c => c.companyId === a.companyId);
    sponsorRandom = () => .999; const nos = []; for (let i = 0; i < 3; i++) { nos.push(putTerms(b, before * 1.2, dealLength(b)).yes); nos.push(s.offers.includes(b), b.pay === before); }
    const wanted = game.sponsorship.offers.length; loadFromSlot(0);
    return {said, terms, signed, deal: [deal.pay, deal.endYear], year: game.season.year, nos, saved: game.sponsorship.offers.length === wanted && inOffseason()};`);
  assert.equal(r.said && r.signed && r.saved, true);
  assert.equal(r.terms.agreed, true);
  assert.equal(r.terms.endYear, r.year + 3);
  assert.deepEqual(r.deal, [r.terms.pay, r.terms.endYear]);
  assert.deepEqual(r.nos, [false, true, true, false, true, true, false, false, true]);
});

test('Begin Season asks while extensions or manufacturers wait, then ends the week and keeps the new offers', async () => {
  const r = await career()(`fill(); const s = game.sponsorship; s.contracts.splice(4, 3); season(); const fresh = s.offers.filter(o => !o.renews).length, out = [];
    answer = false; out.push(await ACTIONS.beginSeason(), inOffseason(), asked.length);
    answer = true; out.push(await ACTIONS.beginSeason(), inOffseason(), asked.length, wantToExtend().length, s.offers.length === fresh && s.offers.every(o => !o.renews), 'offseason' in game);
    return {out, words: asked[0].text};`);
  assert.deepEqual(r.out, ['nothing', true, 1, 'turn', false, 2, 0, true, false]);
  assert.match(r.words, /^4 sponsors still want to extend\. You have not answered the manufacturers\./);
});

test('with nothing waiting Begin Season does not ask', async () => {
  const r = await career({series: 0, pos: 12})(`season(); return {did: await ACTIONS.beginSeason(), asked: asked.length, week: inOffseason()};`);
  assert.deepEqual(r, {did: 'turn', asked: 0, week: false});
});

test('pay does not climb without end when every sponsor is talked up for twenty seasons', async () => {
  const r = await career({pos: 2, reputation: 100, staff: ['director05']})(`fill(); const s = game.sponsorship, best = {};
    for (let y = 0; y < 20; y++) {
      season(2);
      for (const o of wantToExtend()) { let ask = 1.35; while (s.offers.includes(o) && !o.agreed) { if (putTerms(o, Math.round(o.pay * ask), 1).yes) break; ask -= .1; if (o.refused === 2) break; } if (s.offers.includes(o)) acceptSponsorOffer(o.id); }
      for (const c of s.contracts) best[c.companyId] = Math.max(best[c.companyId] || 0, c.pay / company(c).pay);
      await ACTIONS.beginSeason();
    }
    return {most: Math.max(...Object.values(best)), deals: s.contracts.length};`);
  assert.ok(r.most > 1 && r.most < 2, JSON.stringify(r));
});
