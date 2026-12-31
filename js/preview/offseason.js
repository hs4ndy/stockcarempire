// The offseason week. Begin Offseason runs the ceremonies and turns the year over as it always has, and the new year then
// waits one week before its first race. In that week sponsors whose deals ended offer to extend, new ones call for the
// spots you have open, the other manufacturers make their offers (js/preview/offers.js), and any sponsor's offer can be
// talked up. Begin Season ends it. Loaded before js/preview/career.js; the plain race shop test never sees it.
//   game.offseason    {year} while the week is open
//   offer.renews      on an offer to extend: {pay, endYear} of the deal that ended
//   offer.refused     how many times they have said no to you
//   offer.agreed      they said yes, so there is nothing left to talk about
// A career moved to the real game races on from there: its own rules read these as ordinary offers.
const inOffseason = () => !!game?.offseason && game.offseason.year === game.season.year && !game.season.raceIndex;
const TIERS = Object.keys(TIER_WORDS);
const wantToExtend = () => inOffseason() ? game.sponsorship.offers.filter(o => o.renews) : [];
const makersWait = () => inOffseason() && MAKER_CARS[SERIES[game.currentSeries].id].length > 1 && !(game.makerDeal?.year >= game.season.year - 1);

// ── What sponsors think of you ───────────────────────────
// How good the team looks from outside, 0 to 1: half its reputation, half where it finished last season.
function teamStanding() {
  const last = game.history?.at(-1), field = SERIES.find(s => s.name === last?.series)?.fieldSize || 40;
  return .5 * clamp((game.reputation ?? 50) / 100, 0, 1) + .5 * (last ? clamp(1 - (last.finalPos - 1) / (field - 1), 0, 1) : 0);
}
// What a company would pay you for each race today, around its usual figure.
const sponsorWorth = company => company.pay * (1 + staffTotal('sponsorBonus')) * (.9 + .35 * teamStanding());
const payStep = pay => [5, 10, 25, 50, 100, 250, 500, 1000, 2500].find(s => s * 100 >= pay) || 5000;
const dealBonus = (company, pay) => Math.round(pay * (company.tier === 'primary' ? .5 : .25));
const dealLength = o => o.endYear - game.season.year + 1;

// ── Turning the year over ────────────────────────────────
// Who would call is read from the season just run, before the game clears it.
const turnYear = endSeason;
endSeason = function () {
  const from = game.currentSeries, year = game.season.year, ended = game.sponsorship.contracts.filter(c => c.endYear <= year), callers = SPONSOR_CATALOG.filter(sponsorEligibility);
  const info = turnYear();
  game.offseason = {year: game.season.year};
  // A new series ends every deal, and its own companies have called already.
  if (game.currentSeries === from) callSponsors(ended, callers);
  saveGame();
  return info;
};

function callSponsors(ended, callers) {
  const s = game.sponsorship, room = sponsorshipCapacity(), tierOf = o => sponsorCompany(o.companyId).tier;
  // The game's own starter deal is for a team left with nobody on the hood, and a company asks once.
  const kept = ended.some(c => tierOf(c) === 'primary');
  s.offers = s.offers.filter(o => !(kept && o.guaranteed && tierOf(o) === 'primary') && !ended.some(c => c.companyId === o.companyId));
  s.offers.unshift(...ended.map(extension));
  const keen = callers.map(c => [c, c.pay * (.6 + .8 * sponsorRandom())]).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  for (const tier of TIERS) {
    const taken = [...s.contracts, ...s.offers].filter(o => tierOf(o) === tier).length;
    // One call for each open spot, and somebody to weigh against the sponsor on your hood.
    let calls = Math.max(room[tier] - taken, tier === 'primary' && taken < 2 && ended.some(c => tierOf(c) === tier) ? 1 : 0);
    for (const company of keen) if (calls > 0 && s.offers.length < 8 && company.tier === tier && addSponsorOffer(company, 'They liked your last season')) calls--;
  }
}

// They open near what they paid you, moved toward what you are worth now.
function extension(deal) {
  const s = game.sponsorship, company = sponsorCompany(deal.companyId), worth = sponsorWorth(company), step = payStep(worth), pay = Math.round(clamp(deal.pay, worth * .9, worth) / step) * step;
  return {id: 'offer' + ++s.sequence, companyId: company.id, pay, bonus: dealBonus(company, pay), endYear: game.season.year + company.seasons - 1, expires: s.weekend + 3, reason: 'Contract extension', guaranteed: true, read: false, renews: {pay: deal.pay, endYear: deal.endYear}};
}

// ── The Dashboard ────────────────────────────────────────
function offseasonPanel() {
  const {contracts} = game.sponsorship, room = sponsorshipCapacity(), last = game.history.at(-1);
  if (makersWait()) fetchLater(offerFiles(game.currentSeries));
  return pageTitle('Dashboard', `${SERIES[game.currentSeries].name}, Year ${game.season.year}`) +
    `<section class="next"><h2>Offseason</h2>${note()}<button type="button" class="pill go" data-act="beginSeason" data-key="beginSeason">Begin Season</button></section>` +
    tiles([tile('Last season', place(last.finalPos)), tile('Wins', last.wins), tile('Sponsors', `${contracts.length}<small> of ${TIERS.reduce((n, t) => n + room[t], 0)}</small>`)]) +
    `<div class="scroller">${taskList()}${game.cars.length ? carList() : ''}</div>`;
}

const raceTasks = shopTasks;
shopTasks = function () {
  const jobs = raceTasks();
  if (!inOffseason()) return jobs;
  const stay = wantToExtend().length, fresh = game.sponsorship.offers.length - stay, many = MAKER_CARS[SERIES[game.currentSeries].id].length > 2;
  return [makersWait() && {act: 'makers', icon: 'bay', name: many ? 'Manufacturer offers' : 'Manufacturer offer'}, stay && {go: 'sponsors', icon: 'offer', name: `${plural(stay, 'sponsor')} to extend`}, fresh && {go: 'sponsors', icon: 'offer', name: plural(fresh, 'new sponsor offer')},
    ...jobs.filter(j => j.go !== 'sponsors')].filter(Boolean);
};

ACTIONS.makers = async () => {
  if (ACTIONS.makers.open) return 'nothing';
  ACTIONS.makers.open = true;
  try { await seasonOffers(game.season.year - 1, game.currentSeries, game.history.at(-1).finalPos); } catch (error) {
    console.warn(error);
    shop.note = 'The offers could not load. Check your connection and try again.';
    drawScreen();
    return 'nothing';
  } finally { ACTIONS.makers.open = false; }
  // The cars change to the new maker's behind the card, before it goes.
  redrawAll();
  await leaveMoment();
  return 'nothing';
};

ACTIONS.beginSeason = async () => {
  const stay = wantToExtend(), makers = makersWait();
  if ((stay.length || makers) && !await sure({title: 'Begin the season?', yes: 'Begin Season', text: [
    stay.length === 1 ? `${sponsorCompany(stay[0].companyId).name} still wants to extend.` : stay.length ? `${stay.length} sponsors still want to extend.` : '',
    makers ? 'You have not answered the manufacturers.' : '', 'These offers end when the season begins.'].filter(Boolean).join(' ')})) return 'nothing';
  game.sponsorship.offers = game.sponsorship.offers.filter(o => !stay.includes(o));
  delete game.offseason;
  saveGame();
  return 'turn';
};

// ── The Sponsors page ────────────────────────────────────
const callWords = offerWords, callButtons = offerButtons;
offerWords = o => o.renews ? `Wants to extend your deal<br>You had ${fmt$(o.renews.pay)} each race` : callWords(o);
offerButtons = o => !inOffseason() ? callButtons(o) : smallPill('decline', 'Decline', o.id, {calm: true}) + (o.agreed ? '' : smallPill('negotiate', 'Negotiate', o.id, {calm: true})) + smallPill('sign', o.renews ? 'Extend' : 'Sign', o.id);
ACTIONS.negotiate = value => { openTalks(value); return 'nothing'; };

// ── Negotiating ──────────────────────────────────────────
// Three tries at better terms. Every no makes them harder to move, and after the third they walk away.
const TRIES = 3, LONGEST = 5;

// The chance they say yes, in whole hundredths, so the bar never shows more than it means. Their own terms are always a
// yes. Past those it falls off slowly at first and then fast, and a team in good standing, a Commercial Director and a
// deal that pays you too little all give you more room. More seasons cost you some of it and fewer give a little back.
function dealChance(o, pay, seasons) {
  const more = seasons - dealLength(o), asked = pay / o.pay - 1 + more * (more > 0 ? .05 : .03);
  if (asked <= 0) return 1;
  const short = o.renews ? Math.max(0, sponsorWorth(sponsorCompany(o.companyId)) / o.pay - 1) : 0;
  const room = (.1 + .16 * teamStanding() + .5 * directorApproachBonus() + .6 * short) * .8 ** (o.refused || 0), x = clamp(asked / (2 * room), 0, 1);
  return Math.min(.99, Math.round((1 - x * x * (3 - 2 * x)) * 100) / 100);
}

// Puts the terms to them. at is where the needle stops: inside the chance is a yes. Kept at once, so a page closed on a
// no still has the no.
function putTerms(o, pay, seasons) {
  const s = game.sponsorship, company = sponsorCompany(o.companyId), chance = dealChance(o, pay, seasons), at = sponsorRandom(), yes = at < chance;
  if (yes) Object.assign(o, {pay, bonus: dealBonus(company, pay), endYear: game.season.year + seasons - 1, agreed: true});
  else if ((o.refused = (o.refused || 0) + 1) >= TRIES) s.offers = s.offers.filter(x => x !== o);
  saveGame();
  return {yes, at};
}

let talk = null;
function openTalks(id) {
  const o = game.sponsorship.offers.find(x => x.id === id);
  if (!o || o.agreed || !inOffseason()) return;
  const company = sponsorCompany(o.companyId), step = payStep(o.pay);
  talk = {o, company, pay: o.pay, seasons: dealLength(o)};
  openBox(`<fieldset class="talks"><div class="with">${brandChip(company)}${heading(esc(company.name))}</div>
    <div class="ask"><label for="ask-pay">Each race</label><output id="ask-sum" for="ask-pay"></output>
      <input type="range" id="ask-pay" data-key="ask-pay" min="0" max="${Math.round(o.pay * .6 / step)}" step="1" value="0"></div>
    ${choice('Seasons', 'askSeasons', Array.from({length: LONGEST}, (_, i) => [i + 1, i + 1, false]))}
    <div class="terms"></div>
    <div class="odds"><p><span>Chance of Acceptance</span><b></b></p><div class="track"><i></i><span class="needle" hidden></span></div></div>
    <p class="note" role="alert"></p>
    <div class="answers"><button type="button" class="pill" data-act="makeOffer" data-key="makeOffer">Make Offer</button><button type="button" class="pill calm" data-shut>Cancel</button></div></fieldset>`, {kind: 'talking', shut: ''});
  drawTalk();
  $('#ask-pay').focus();
}

function drawTalk() {
  const {o, company, pay, seasons} = talk, box = $('#box'), chance = Math.round(dealChance(o, pay, seasons) * 100), slide = $('#ask-pay'), left = TRIES - (o.refused || 0);
  $('#ask-sum').textContent = fmt$(pay);
  slide.setAttribute('aria-valuetext', `${fmt$(pay)} each race, ${chance}% chance`);
  slide.style.setProperty('--at', slide.value / slide.max);
  for (const button of box.querySelectorAll('[data-act="askSeasons"]')) button.setAttribute('aria-pressed', +button.dataset.value === seasons);
  box.querySelector('.terms').innerHTML = ledger([['Their offer', `${fmt$(o.pay)}, ${plural(dealLength(o), 'season')}`], [BONUS_WORDS[company.tier], fmt$(dealBonus(company, pay))], ['Ends after', `Year ${game.season.year + seasons - 1}`], ['Tries left', `<span class="${left === 1 ? 'bad' : ''}">${left}</span>`]]);
  const odds = box.querySelector('.odds');
  odds.className = `odds ${chance >= 60 ? 'good' : chance >= 30 ? 'warn' : 'bad'}`;
  odds.style.setProperty('--chance', chance / 100);
  odds.querySelector('b').textContent = `${chance}%`;
}
$('#box').addEventListener('input', e => {
  if (e.target.id !== 'ask-pay' || !talk) return;
  talk.pay = talk.o.pay + e.target.value * payStep(talk.o.pay);
  $('#box .needle').hidden = true;
  drawTalk();
});
$('#box').addEventListener('close', () => { talk = null; });

BOX_ACTIONS.askSeasons = value => { talk.seasons = +value; $('#box .needle').hidden = true; drawTalk(); };
BOX_ACTIONS.makeOffer = async () => {
  const now = talk, {o, company, pay, seasons} = now, box = $('#box'), set = box.querySelector('.talks'), needle = box.querySelector('.needle'), said = box.querySelector('.note');
  const {yes, at} = putTerms(o, pay, seasons), spot = x => ({transform: `translateX(${x * 100}%)`});
  set.disabled = true;
  box.focus({preventScroll: true});
  said.textContent = '';
  needle.hidden = false;
  needle.style.transform = spot(at).transform;
  // The needle sweeps the bar and settles: in the lit part they take it, past it they do not.
  if (!stillness.matches) await needle.animate([{...spot(0), easing: 'ease-in-out'}, {...spot(1), offset: .25, easing: 'ease-in-out'}, {...spot(.08), offset: .52, easing: 'ease-in-out'}, {...spot(.92), offset: .78, easing: 'cubic-bezier(.3, 0, .1, 1)'}, spot(at)], 1700).finished.catch(() => {});
  // Closed before the answer came: it is on their card.
  if (talk !== now) return drawScreen();
  if (yes) {
    said.classList.add('yes');
    said.textContent = `${company.name} said yes.`;
    await new Promise(done => setTimeout(done, 1100));
    if (talk !== now) return;
    // Signing can open this box again to ask which deal it replaces, so it has to be shut first.
    await new Promise(done => { box.addEventListener('close', done, {once: true}); box.close(); });
    return act('sign', o.id);
  }
  if (o.refused >= TRIES) return openBox(`${heading(`${esc(company.name)} Walked Away`)}`);
  set.disabled = false;
  drawTalk();
  said.textContent = `${company.name} said no.${o.refused === TRIES - 1 ? ' One more no and they walk away.' : ''}`;
  $('#ask-pay').focus({preventScroll: true});
};
