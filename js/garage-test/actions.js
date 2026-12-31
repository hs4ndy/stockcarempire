// What every button does. Each returns what changed, so the shop knows what to redraw:
// view (camera), turn (a new page slides in), cars, paint, signs, cup, "go place", "said Word", or nothing at all.
const short = cost => { const gap = cost - game.money; if (gap <= 0) return false; shop.note = `You need ${fmt$(gap)} more.`; return true; };
const tell = done => { if (!done.ok) shop.note = done.msg; return done.ok; };

const ACTIONS = {
  tab(value) { shop.tab[shop.place] = value; shop.top = null; if (value === 'paint') window.paintAt = 'paint'; return 'view'; },
  job(value) {
    const job = shopTasks()[value];
    if (job.act) return ACTIONS[job.act]();
    if (job.tab) shop.tab[job.go] = job.tab;
    return 'go ' + job.go;
  },

  // Dashboard and race weekend
  carJob(value) {
    shop.pick.garage = +value;
    shop.tab.garage = carPrompt(pickedCar()).tab;
    return 'go garage';
  },
  backHome() { shop.tab.dashboard = 'home'; return 'turn'; },
  weekend() { shop.tab.dashboard = 'weekend'; return 'turn focus'; },
  drive(value) {
    for (const car of game.cars) if (car.id === value) car.assignedDriverId = 'player'; else if (car.assignedDriverId === 'player') car.assignedDriverId = null;
    shop.pick.garage = 0;
    saveGame();
    return 'cars signs';
  },
  drive3d() { goRacing(false); return 'nothing'; },
  simulate() { goRacing(true); return 'nothing'; },
  offseason() { offSeason(); return 'nothing'; },
  claim() { runMoments([trophyMoment]); return 'nothing'; },
  seasonNews() { runMoments([seasonNewsMoment]); return 'nothing'; },

  // Garage
  newCar() { shop.tab.garage = 'buy'; return 'go garage'; },
  // Another car in the same page: its Overview, Upgrades or Paint Booth, whichever you were on.
  bay(value) {
    const again = shop.pick.garage === +value && !['buy', 'retired'].includes(shop.tab.garage);
    Object.assign(shop.pick, {garage: +value, tier: 1});
    if (['buy', 'retired'].includes(shop.tab.garage)) shop.tab.garage = 'cars';
    return again ? '' : 'view';
  },
  // You take this car. Its driver, if it has one, takes the car you were in, or waits for a seat if you had none.
  switchCar() {
    const car = pickedCar(), mine = ownCar(), hire = car && hireForCar(car.id);
    if (!car || car === mine) return;
    if (hire) hire.carId = mine?.id ?? null;
    if (mine) mine.assignedDriverId = hire?.driverId ?? null;
    car.assignedDriverId = 'player';
    shop.pick.garage = parkedCars().indexOf(car);
    saveGame();
    return 'cars signs said Switched';
  },
  // The car moves to that bay; a car already there moves to the one it left.
  moveBay(value) {
    const car = pickedCar(), other = shopCars()[+value];
    if (!car || !other || car === other) return;
    // The order you see is the one that changes, so a car in storage stays there.
    const mine = ownCar(), list = parkedCars(), a = list.indexOf(car), b = list.indexOf(other);
    if (mine) mine.assignedDriverId = 'player';
    [list[a], list[b]] = [other, car];
    game.cars = list;
    shop.pick.garage = parkedCars().indexOf(car);
    saveGame();
    return 'cars view signs';
  },
  backToCars() { shop.tab.garage = 'cars'; return 'view turn'; },
  tier(value) { shop.pick.tier = +value; },
  repair() { const car = pickedCar(); if (short(carRepairCost(car))) return; return tell(repairCar(car.id)) && 'said Repaired'; },
  repairAll() { if (short(game.cars.reduce((n, c) => n + carRepairCost(c), 0))) return; return tell(repairAllCars()) && 'said Repaired'; },
  buy() {
    if (game.cars.length >= bayCount()) { shop.note = `The ${SERIES[game.currentSeries].name} allows ${bayCount()} cars.`; return; }
    const name = $('#new-name').value.trim();
    if (!name) { shop.note = 'Give the car a name.'; return; }
    if (short(carClass().buyCost)) return;
    const look = playerCar(), done = buyCar(name);
    if (!tell(done)) return;
    Object.assign(done.car, {...carAppearance(look), color: teamColor(), stripes: true});
    shop.pick.garage = parkedCars().indexOf(done.car);
    shop.tab.garage = 'cars';
    saveGame();
    return 'cars view turn signs said Bought';
  },
  async sell() {
    const car = pickedCar(), value = Math.round(CAR_CLASSES[car.classId].sellValue * car.condition / 100);
    if (!await sure({title: `Sell ${car.name}?`, text: `You get ${fmt$(value)}.`, yes: 'Sell Car'})) return 'nothing';
    if (!tell(sellCar(car.id))) return;
    for (const h of game.hiredDrivers) if (h.carId === car.id) h.carId = null;
    shop.pick.garage = 0;
    shop.tab.garage = 'cars';
    return 'cars view turn signs said Sold';
  },
  async retire() {
    const car = pickedCar();
    if (!await sure({title: `Retire ${car.name}?`, text: `You get no cash for it, and it cannot race again. ${game.cars.length === 1 ? 'You will need a new car before the next race.' : 'Its record stays in Retired Cars.'}`, yes: 'Retire Car'})) return 'nothing';
    if (!tell(retireOwnedCar(car.id))) return;
    Object.assign(shop.pick, {garage: 0, retired: 0});
    shop.tab.garage = 'retired';
    return 'cars view turn signs said Retired';
  },
  retired(value) { shop.pick.retired = +value; return 'view'; },
  part(value) { const car = pickedCar(); if (short(CAR_CLASSES[car.classId].upgrades.find(u => u.id === value).cost)) return; return tell(upgradeCar(car.id, value)) && 'said Fitted'; },
  fit() { const car = pickedCar(), plan = planAllCarUpgrades(car); if (short(plan.cost)) return; upgradeAllCarParts(car.id, plan); return 'said Fitted'; },
  body(value) { setCarColor(pickedCar().id, value); return 'paint'; },
  stripes() { const car = pickedCar(); car.stripes = !carAppearance(car).stripes; saveGame(); return 'paint'; },
  stripe(value) { Object.assign(pickedCar(), {stripes: true, stripeColor: value}); saveGame(); return 'paint'; },
  ink(value) { pickedCar().numberColor = value; saveGame(); return 'paint'; },
  paintSide(value) { window.paintAt = value; shop.note = ''; return 'view'; },
  rims(value) { pickedCar().rims = value; saveGame(); return 'paint'; },
  rimColor(value) { pickedCar().rimColor = value; saveGame(); return 'paint'; },
  rimFinish(value) { pickedCar().rimFinish = value; saveGame(); return 'paint'; },
  copyPaint() {
    const look = {color: pickedCar().color, ...carAppearance(pickedCar())};
    for (const car of game.cars) Object.assign(car, look);
    saveGame();
    return 'paint said Painted';
  },

  // Team
  // The numbers behind a name, and which car they get, before you pay.
  offer(value) {
    const who = hireList(shop.tab.team).find(c => c.key === value), {driver: d, staff: s} = who, seats = freeCars();
    openBox(`${heading(`Hire ${esc(who.name)}`)}<p>${esc(who.small)}</p>
      ${tiles(d ? [tile('OVR', d.skill), tile('Potential', d.potential), tile('Aggression', d.aggression)] : [tile('OVR', s.overall)])}${s ? `<p class="gives">${esc(staffBenefitText(s))}</p>` : `<div class="bars">${moodBar(d.morale)}</div>`}
      ${ledger([['Pay once to sign', fmt$(who.fee)], ['Then pay each race', fmt$(who.pay)]])}
      ${d ? select('seat', 'Car', seats.map(c => [c.id, `#${esc(c.number)} ${esc(c.name)}`]), seats[0].id) : ''}
      <div class="answers">${pill('hire', 'Hire', {price: fmt$(who.fee), value})}<button type="button" class="pill calm" data-shut>Cancel</button></div>`, {shut: ''});
    return 'nothing';
  },
  hire(value) {
    const driver = driverOf(value), done = driver ? hireDriver(value, $('#seat').value) : hireStaff(value);
    $('#box').close();
    return tell(done) && 'said Hired';
  },
  seat(value) {
    const hire = game.hiredDrivers.find(h => h.driverId === value), car = freeCars()[0];
    if (!hire || !car) return;
    hire.carId = car.id;
    car.assignedDriverId = hire.driverId;
    saveGame();
    return 'said Assigned';
  },
  async release(value) {
    const m = crewByKey(value), name = crewName(m);
    if (!await sure({title: `Release ${name}?`, text: `${name} leaves the team today. To get them back you would pay the signing fee again.`, yes: 'Release'})) return 'nothing';
    releaseCrew(value);
    return 'said Released';
  },

  // Finances
  loanSize(value) { shop.pick.loan = value; },
  borrow(value) { return tell(takeLoan(value)) && 'said Borrowed'; },
  payHalf(value) { const l = getLoans().find(x => x.id === value); return tell(repayLoan(value, Math.min(l.balance, Math.max(500, Math.round(l.balance / 2))))) && 'said Paid'; },
  payAll(value) { return tell(repayLoan(value)) && 'said Paid'; },
  cause(value) { shop.pick.cause = value; },
  donate(value) { if (short(charityCost(CHARITY_CAUSES.find(c => c.id === value), game.currentSeries))) return; return tell(donateToCharity(value)) && 'said Donated'; },

  // Sponsors
  async sign(value) {
    const deal = game.sponsorship.offers.find(o => o.id === value), {tier} = sponsorCompany(deal.companyId), rivals = [...tierContracts(tier)].sort((a, b) => a.pay - b.pay);
    let out = null;
    if (rivals.length >= sponsorshipCapacity()[tier]) {
      const names = rivals.map(c => [c.id, `${esc(sponsorCompany(c.companyId).name)}, ${fmt$(c.pay)} each race`]);
      out = await choose({title: `Sign ${sponsorCompany(deal.companyId).name}`, label: 'Takes the place of', list: names, yes: 'Sign'});
      if (!out) return 'nothing';
    }
    return tell(acceptSponsorOffer(value, out)) && 'signs cars said Signed';
  },
  decline(value) { if (!declineSponsorOffer(value)) { shop.note = 'Could not save this change.'; return; } return 'said Declined'; },

  // Season and trophies
  driver(value) { openDriver(value); return 'nothing'; },
  format() { openFormat(); return 'nothing'; },
  trophy(value) {
    const again = shop.pick.trophy === value;
    shop.pick.trophy = again ? null : value;
    if (!again) shop.floor = trophyShelf(value).floor;
    return again ? 'view' : 'view cup';
  },
  solo() { shop.solo = true; return 'view turn focus'; },
  unsolo() { shop.solo = false; return 'view turn'; },
  floor(value) { Object.assign(shop, {floor: +value}); shop.pick.trophy = null; return 'view'; },
  stock(value) { Object.assign(shop, {stock: value, floor: 0, cups: {kind: 'all', series: 'all'}}); shop.pick.trophy = null; return 'view'; },
  fame(value) { shop.pick.fame = +value; },
  retireNews(value) { runMoments([() => retirementNews([...getHallOfFame()].reverse()[+value])]); return 'nothing'; },
  async retireCareer() {
    if (!await sure({title: `Retire ${game.driverName}?`, text: 'This ends the career for good and frees its save slot. The record stays in the Hall of Fame.', yes: 'Retire from Racing'})) return 'nothing';
    if (!tell(retireCareer())) return;
    startOver('trophies', 'fame');
    await runMoments([() => retirementNews(getHallOfFame().at(-1))]);
    return 'nothing';
  },
};

// Pull-down lists, by id.
const PICKS = {
  'find-sort': value => { shop.find.sort = value; drawScreen(); },
  'find-role': value => { shop.find.role = value; drawScreen(); },
  'cup-kind': value => sortCups('kind', value),
  'cup-series': value => sortCups('series', value),
};

// The list gets shorter, the shelves stay as they are.
function sortCups(by, value) {
  shop.cups[by] = value;
  if (!shownTrophies().includes(pickedTrophy())) shop.pick.trophy = null;
  drawScreen();
  look();
}

// Opening the offers marks them as seen, the way opening the real tab does.
function readOffers() {
  for (const offer of game.sponsorship.offers) offer.read = true;
  saveGame();
}
