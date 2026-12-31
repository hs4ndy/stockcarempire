// Race day and everything that follows it: the result, the news, trophies, crew
// decisions, sponsors calling and the end of the season. The steps and their order
// match the real game, each as one full-screen moment.
const RACE_FILES = ['js/race.js', 'js/owner-calls-data.js', 'js/owner-calls.js', 'js/news-data.js', 'js/news.js'];
const NEWS_FILES = [['grassroots'], ['challenger-front', 'challenger-back'], ['premier-front', 'premier-back']];
const loadRaceFiles = async () => { await Promise.all(RACE_FILES.map(f => load(f, true))); await Promise.all(NEWS_FILES[game.currentSeries].map(f => load(`js/news-data/${f}.js`, true))); };

// One moment at a time. Resolves with whichever button was pressed.
function ask({title, over = '', text = '', body = '', kind = '', buttons, out}) {
  const box = $('#moment');
  box.className = `moment ${kind}`;
  box.innerHTML = `<div class="stage">${over ? `<p class="over">${over}</p>` : ''}${headline(title).replace('<h1', '<h1 id="moment-title"')}${text ? `<p class="lead">${text}</p>` : ''}${body}${
    buttons ? `<div class="answers">${buttons.map(([value, label, calm]) => `<button type="button" class="pill ${calm ? 'calm' : ''}" data-answer="${value}">${label}</button>`).join('')}</div>` : ''}</div>`;
  return answered(box, out);
}
// out is what leaving with Escape answers. Without one, Escape does nothing.
function answered(box, out) {
  return new Promise(done => {
    const finish = value => { box.onclick = box.oncancel = box.onclose = null; done(value); };
    box.onclick = e => { const b = e.target.closest('[data-answer]'); if (b && !b.disabled) finish(b.dataset.answer); };
    box.oncancel = e => { e.preventDefault(); if (out !== undefined) finish(out); };
    // A browser may force a dialog shut on a second Escape. An unanswered one comes back.
    box.onclose = () => box.showModal();
    if (!box.open) box.showModal();
    box.scrollTop = 0;
    (box.querySelector('[data-answer]:not(:disabled)') || box).focus({preventScroll: true});
  });
}

function leaveMoment() {
  const box = $('#moment');
  if (!box.open) return Promise.resolve();
  box.classList.add('leave');
  return new Promise(done => setTimeout(() => {
    box.close();
    // The button that opened this is gone or covered by now, so focus goes to the main action.
    ($('#screen .go') || $('#screen')).focus({preventScroll: true});
    done();
  }, stillness.matches ? 0 : 480));
}

// Runs steps in order. A step returns nothing to move on, 'again' to run once more,
// or the name of a place to go to when everything is done.
async function runMoments(steps, onDark) {
  let goTo = '';
  for (const step of steps) {
    let answer;
    do answer = await step(); while (answer === 'again');
    goTo = answer || goTo;
  }
  await onDark?.();
  redrawAll();
  if (goTo) visit(goTo);
  await leaveMoment();
}

// ── Getting to the track ─────────────────────────────────
function raceStop(car) {
  if (!game.cars.length) return 'You need a car. Buy one in the Garage.';
  if (!car || hireForCar(car.id)) return 'Every car has a driver. Release one to race.';
  const worn = raceFeatureRules(game.difficulty, game.raceRules).damage && raceEntries().find(c => c.condition <= 0);
  if (worn) return `Repair #${worn.number} before racing.`;
  const gap = SERIES[game.currentSeries].entryFee * raceEntries().length - game.money;
  return gap > 0 ? `You need ${fmt$(gap)} more to enter.` : '';
}

// Plays a trip out of the shop or back into it. It is over when it ends, when you skip it, when the 3D is lost, or when
// the picture has stood still for five seconds with someone looking, so the day always goes on.
async function playTrip(stage, start) {
  let seen = stage.frames, quiet = 0, watch;
  await Promise.race([new Promise(start), stage.gone, new Promise(done => {
    watch = setInterval(() => {
      if (document.hidden || stage.frames !== seen) { seen = stage.frames; quiet = 0; } else if (++quiet > 9) done();
    }, 500);
  })]);
  clearInterval(watch);
}

async function goRacing(simulated) {
  if (racing) return;
  shop.note = raceStop(playerCar());
  if (shop.note) return drawScreen();
  racing = true;
  const ready = loadRaceFiles().catch(() => {}), backToShop = () => { racing = false; document.body.classList.remove('racing'); if (scene?.data) { scene.afterLaunch(); look(true); } };
  if (!simulated) {
    if (scene?.data && !scene.still) {
      const stage = scene;
      document.body.classList.add('racing');
      // The camera walks all the way to where it was going before the car sets off.
      await stage.settle();
      if (scene === stage && stage.here !== stage.shop) stage.travel('shop', shopView(), {instant: true});
      if (scene === stage) await playTrip(stage, done => stage.launch(done));
    }
  }
  let day = null;
  if (!simulated && typeof driveRace === 'function') {
    // Inside the Version 1.0 Preview the real race runs here.
    day = await driveRace(ready);
    if (!day) { backToShop(); shop.note = 'The race could not load. Check your connection and try again.'; return drawScreen(); }
  } else if (!simulated) {
    const answer = await ask({title: currentRace().trackName, text: 'The race would start here.', buttons: [['result', 'See the Result'], ['back', 'Back to Shop', true]], out: 'back'});
    if (answer === 'back') { backToShop(); return leaveMoment(); }
  }
  await ready;
  if (typeof simulateRace !== 'function') { backToShop(); shop.note = 'The race could not load. Check your connection and try again.'; drawScreen(); return leaveMoment(); }
  if (!day) {
    day = runRace(simulated);
    if (typeof afterSkipped === 'function') await afterSkipped();
  }
  await runMoments([() => resultMoment(day), newsMoment, trophyMoment, rivalryMoment, quitMoment, ownerMoment, retiredMoment, sponsorMoment, saveMoment], () => {
    racing = false;
    document.body.classList.remove('racing');
    shop.tab.dashboard = 'home';
    if (shop.place !== 'dashboard') { shop.place = 'dashboard'; history.replaceState(null, '', location.search + '#dashboard'); }
    if (scene?.data) scene.afterLaunch();
  });
}

// The same calls, in the same order, as the real game's Simulate Race. That leaves out the last cars of a field that
// is over the series' size; the preview takes everyone, as a race you drive does.
function runRace(simulated) {
  const book = enterRace(), sim = simulateRace({playerCarId: book.car.id, trackId: book.race.trackId, fullField: inPreview});
  return closeRace(book, sim, {simulated});
}

// Puts you in your car and pays to enter.
function enterRace() {
  const race = currentRace(), car = playerCar(), start = game.money, fee = SERIES[game.currentSeries].entryFee * raceEntries().length, crew = weeklyExpenses(), idle = freeCars();
  for (const c of game.cars) if (c.assignedDriverId === 'player' && c !== car) c.assignedDriverId = null;
  car.assignedDriverId = 'player';
  game.money -= fee;
  return {race, car, start, fee, crew, idle};
}

// Writes the result into the career: points, money, crew, news.
function closeRace({race, start, fee, crew, idle}, {results, playerResult: mine}, {simulated = false, photo = null, quit = false, rivals = null}) {
  mine.simulated = simulated;
  applyRaceResults(results);
  Object.assign(race, {status: 'completed', playerResult: mine, playerPoints: mine.unscored ? 0 : mine.points, earnings: mine.prize});
  if (rivals && !quit) declareContactRivalry(rivals);
  postRaceUpdate(mine, mine.prize, results);
  saveGame();
  if (typeof prepareCareerNews === 'function') prepareCareerNews(race, mine, photo, !rivals, quit);
  if (typeof playoffNews === 'function' && typeof pendingRaceNews !== 'undefined') playoffNews(pendingRaceNews);
  const sponsors = game.sponsorship.lastPayment || 0;
  const notes = [...(game.lastDriverNotes || []), ...(game.lastLoanNotes || [])].map(n => n);
  if (game.lastCrashReputationPenalty) notes.unshift(`Repeated crashes cost ${game.lastCrashReputationPenalty} reputation.`);
  if (idle.length) notes.unshift(`${idle.map(c => '#' + c.number).join(' and ')} stayed home without a driver.`);
  Object.assign(game, {lastDriverNotes: [], lastLoanNotes: [], lastCrashReputationPenalty: 0});
  return {race, mine, results: [...results].sort((a, b) => a.position - b.position), notes, money: {prize: mine.prize, sponsors, fee, crew, loans: start - fee - crew + mine.prize + sponsors - game.money, total: game.money - start}};
}

// ── After the race ───────────────────────────────────────
async function resultMoment({race, mine, results, notes, money}) {
  const top = results.slice(0, 10), line = r => {
    const [team, driver] = String(r.displayName).split(' / ');
    return `<li class="${r.isPlayer ? 'me' : r.isTeammate || game.cars.some(c => c.id === r.carId) ? 'ours' : ''}"><span>${r.position}</span><b>${esc(driver || team)}<small>${esc(driver ? team : '')}</small></b><span>${r.dnf ? '<em>Out</em>' : `${r.points} pts`}</span><span>${fmt$(r.prize)}</span></li>`;
  };
  await ask({kind: 'wide result', over: esc(race.trackName), title: mine.position === 1 ? 'Race Winner' : `Finished ${place(mine.position)}`, out: 'next',
    body: `<div class="split"><div>${mine.dnf ? '<p class="flag bad">Out of the race early</p>' : ''}${tiles([tile('Points', `+${mine.points}`), tile('Championship', place(getPlayerStandingPos()))])}${
      title('Money')}${ledger([['Prize money', signed(money.prize), 'in'], ['Sponsors', signed(money.sponsors), 'in'], ['Entry fee', signed(-money.fee), 'out'], ['Crew pay', signed(-money.crew), 'out'], money.loans && ['Loan payment', signed(-money.loans), 'out'], [money.total < 0 ? 'You lost' : 'You made', signed(money.total), `total ${money.total < 0 ? 'out' : 'in'}`]])}${
      notes.length ? `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>
      <ol class="finish" aria-label="Top 10">${top.map(line).join('')}${mine.position > 10 ? line(results.find(r => r.isPlayer)) : ''}</ol></div>`,
    buttons: [['next', 'Next']]});
}

const reporterPhoto = name => `assets/reporters/${name.toLowerCase().replace(/ /g, '-')}.jpg`;
function newsPage({over, report, next, photo}) {
  const words = report.paragraphs.map(p => `<p>${esc(p)}</p>`), said = photo ? `<figure class="finish-photo">${report.quote ? `<blockquote>&ldquo;${esc(report.quote)}&rdquo;<cite>${esc(report.playerName)}</cite></blockquote>` : ''}</figure>` : report.quote ? `<figure><img src="${reporterPhoto(report.reporter)}" width="600" height="400" alt="${esc(report.reporter)} interviewing a racing driver."><blockquote>&ldquo;${esc(report.quote)}&rdquo;<cite>${esc(report.playerName)}</cite></blockquote></figure>` : '';
  const read = ask({kind: 'wide news', over, title: report.headline, body: `<p class="by">By ${esc(report.reporter)}</p><div class="split"><div class="copy">${words.join('')}${report.closing ? `<p>${esc(report.closing)}</p>` : ''}</div>${said}</div>`, buttons: [['next', next]], out: 'next'});
  if (photo) {
    photo.canvas.setAttribute('role', 'img');
    photo.canvas.setAttribute('aria-label', `${photo.leaderName} crossing the finish line`);
    $('#moment .finish-photo').prepend(photo.canvas);
  }
  return read;
}

async function newsMoment() {
  if (typeof pendingRaceNews === 'undefined' || !pendingRaceNews) return;
  const {reports: [report], photo} = pendingRaceNews;
  pendingRaceNews = null;
  await newsPage({over: 'Race News', report, next: 'Next', photo: photo?.canvas && photo});
}

async function trophyMoment() {
  const award = allTrophies().find(t => t.unclaimed);
  if (!award) return;
  await ask({kind: 'award', over: trophyTitle(award), title: trophyName(award), body: `<img class="cup" src="assets/${award.kind === 'regular' ? 'preview/' : 'trophies/'}${trophyModelKey(award)}.${award.kind === 'regular' ? 'webp' : 'png'}" width="480" height="400" alt="${esc(trophyTitle(award))}">`, buttons: [['claim', 'Claim Trophy']], out: 'claim'});
  delete award.unclaimed;
  saveGame();
  return 'again';
}

async function rivalryMoment() {
  const name = game.pendingRivalry;
  if (!name) return;
  await ask({title: 'Rivalry Declared', text: `${esc(name)} called you out after contact on track. Expect them to race you harder for the rest of the season.`, buttons: [['next', 'Next']], out: 'next'});
  delete game.pendingRivalry;
  saveGame();
}

async function quitMoment() {
  const key = game.pendingQuits?.find(crewByKey);
  if (!key) { delete game.pendingQuits; return; }
  const name = crewName(crewByKey(key));
  await ask({title: `${name} Quit`, text: `${esc(name)} was unhappy and has left your team.`, buttons: [['next', 'Next']], out: 'next'});
  game.pendingQuits = game.pendingQuits.filter(k => k !== key);
  releaseCrew(key);
  return 'again';
}

async function ownerMoment() {
  const call = typeof openOwnerCall === 'function' && openOwnerCall();
  if (!call) { delete game.ownerCall; return; }
  const chips = list => `<span class="chips">${list.map(([text, good]) => `<span class="${good === null ? '' : good ? 'good' : 'bad'}">${esc(text)}</span>`).join('')}</span>`;
  const people = [call.who, call.other].filter(Boolean).map(m => `<li>${icon('crew')}<b>${esc(crewName(m))}</b><span>${esc(crewRole(m))}</span>${moodBar(crewMorale(m))}</li>`).join('');
  const answer = await ask({kind: 'call', title: 'Owner’s Call', text: esc(call.text), body: `${people ? `<ul class="people">${people}</ul>` : ''}<div class="options">${call.choices.map(([label, effects], i) => {
    const open = ownerCallAffordable(effects);
    return `<button type="button" data-answer="${i}"${open ? '' : ' disabled'}><b>${esc(ownerCallText(label, call))}</b>${chips(open ? ownerCallChips(effects, call) : [['Not enough cash', null]])}</button>`;
  }).join('')}</div>`});
  const result = decideOwnerCall(+answer);
  if (result?.text) await ask({kind: 'call', title: 'Owner’s Call', text: esc(result.text), body: chips(result.chips), buttons: [['next', 'Next']], out: 'next'});
}

async function retiredMoment() {
  const names = game.pendingRetirementNotice;
  if (!names) return;
  delete game.pendingRetirementNotice;
  const answer = await ask({title: 'Car Retired', text: `${esc(names)} is worn out and has run its last race.`, buttons: [['buy', 'Buy a New Car'], ['next', 'Next', true]], out: 'next'});
  if (answer !== 'buy') return;
  shop.tab.garage = 'buy';
  show.keep = true;
  return 'garage';
}

// Only a primary sponsor is big enough to stop you in the shop. The rest wait on the Sponsors tab.
async function sponsorMoment() {
  const waiting = game.sponsorship.offers.filter(o => !o.read && !o.announced);
  for (const o of waiting) o.announced = true;
  const offer = waiting.find(o => sponsorCompany(o.companyId).tier === 'primary');
  if (!offer) return;
  const co = sponsorCompany(offer.companyId), logo = typeof SC_HOOD_LOGOS !== 'undefined' && SC_HOOD_LOGOS[co.id];
  const answer = await ask({kind: 'award', over: 'Primary Sponsor Offer', title: co.name, body: `${logo ? `<img class="logo" src="${logo}" alt="${esc(co.name)} logo">` : ''}${tiles([tile('Each race', fmt$(offer.pay)), tile('Win bonus', fmt$(offer.bonus)), tile('Ends after', `<small>Year</small> ${offer.endYear}`)])}`, buttons: [['see', 'Review Offer'], ['later', 'Later', true]], out: 'later'});
  if (answer !== 'see') return;
  return 'sponsors';
}

async function saveMoment() {
  const done = game.season.calendar.filter(r => r.status === 'completed').length;
  if (currentSlot !== null || !done || (done !== 1 && done - (game._lastSaveNag || 0) < 3)) return;
  game._lastSaveNag = done;
  if (await ask({title: 'Save Your Career', text: 'This career has not been saved yet.', buttons: [['save', 'Choose a Slot'], ['later', 'Later', true]], out: 'later'}) === 'save') setTimeout(openSaves, stillness.matches ? 0 : 520);
}

// ── End of the season ────────────────────────────────────
async function offSeason() {
  if (!isSeasonOver() || racing) return;
  racing = true;
  const was = shop.level, info = endSeason();
  game.pendingSeasonNews = info;
  saveGame();
  const purse = info.playerPayout + info.teamPayout, moved = game.currentSeries !== was;
  await ask({kind: 'wide result', over: `${esc(info.seriesName)}, Year ${info.year}`, title: info.champion ? 'Champion' : `Finished ${place(info.playerPos)}`, text: esc(info.message), out: 'next',
    body: `<div class="split"><div>${tiles([tile('Wins', info.wins), tile('Top 5s', info.top5), tile('Points', info.points)])}${ledger([['Races', info.races], ['Titles', info.titles], ['Season payout', fmt$(purse), 'total in']])}</div>
      <ol class="finish" aria-label="Season payouts">${info.payouts.map(p => `<li class="${p.isPlayer ? 'me' : p.isTeamCar ? 'ours' : ''}"><span>${p.pos}</span><b>${esc(p.isPlayer ? info.driver : whoIs({name: p.name}).driver)}</b><span></span><span>${fmt$(p.amount)}</span></li>`).join('')}</ol></div>`,
    buttons: [['next', 'Next']]});
  let ready = null;
  if (moved) { careers[was] = null; ready = takeCareer(game.currentSeries, game, {dark: info.promoted, place: 'dashboard'}); }
  const welcome = async () => { if (info.promoted) await ask({title: `Welcome to the ${SERIES[game.currentSeries].name}`, body: newShop(game.currentSeries), buttons: [['open', 'Open the Shop']], out: 'open'}); };
  await runMoments([seasonNewsMoment, welcome], async () => { racing = false; await ready; if (info.promoted) lightShop(); });
}

async function seasonNewsMoment() {
  const data = game.pendingSeasonNews;
  if (!data) return;
  await load('js/news-data.js');
  const pos = place(data.playerPos);
  await newsPage({over: 'Season News', next: 'Next', report: {headline: `${data.driver} finishes ${pos} in the ${data.seriesName}`, reporter: RACE_NEWS_REPORTERS[data.year % RACE_NEWS_REPORTERS.length], playerName: data.driver, paragraphs: [
    `${data.driver} completed Year ${data.year} in the ${data.seriesName}, finishing ${pos} in the championship with ${plural(data.wins, 'win')}.`, data.message,
    "The season is now part of the career record. Preparation begins for the next campaign, with sponsorship offers and vehicle condition among the team's decisions."]}});
  delete game.pendingSeasonNews;
  saveGame();
}

async function retirementNews(r) {
  await load('js/news-data.js');
  await newsPage({over: 'Retirement News', next: 'Hall of Fame', report: {headline: `${r.driverName} closes a chapter in racing`, reporter: RACE_NEWS_REPORTERS[r.seasons % RACE_NEWS_REPORTERS.length], playerName: r.driverName, paragraphs: [
    `${r.driverName} has retired from ${r.teamName}, ending a career with ${plural(r.wins, 'win')} and ${plural(r.titles, 'championship')}.`,
    `${plural(r.seasons, 'completed season')} ${r.seasons === 1 ? 'is' : 'are'} preserved in the Hall of Fame. The final campaign was Year ${r.year} in the ${r.series}.`,
    `${plural(r.season.races, 'start')} and ${plural(r.season.points, 'point')} were recorded in the final season.`]}});
}

// Test control: run the season up to its last race, keeping the cars in one piece.
async function toLastRace() {
  if (racing || isSeasonOver()) return;
  await loadRaceFiles();
  while (game.season.raceIndex < game.season.calendar.length - 1) {
    repairAllCars();
    if (raceStop(playerCar())) break;
    runRace(true);
    pendingRaceNews = null;
    for (const key of ['ownerCall', 'pendingQuits', 'pendingRivalry', 'pendingRetirementNotice']) delete game[key];
    for (const t of allTrophies()) delete t.unclaimed;
  }
  shop.tab.dashboard = 'home';
  redrawAll();
  visit('dashboard');
}
