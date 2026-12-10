// What every button does. Each returns what changed, so the shop knows what to redraw:
// view (camera), cars, paint, signs, shelf, "go place", "said Word", or nothing at all.
const short = cost => { const gap = cost - game.money; if (gap <= 0) return false; shop.note = `You need ${fmt$(gap)} more.`; return true; };
const tell = done => { if (!done.ok) shop.note = done.msg; return done.ok; };

const ACTIONS = {
  tab(value) {
    shop.tab[shop.place] = value;
    if (shop.place === 'sponsors') { shop.pick.sponsors = null; readOffers(); }
    return shop.place === 'garage' || shop.place === 'sponsors' ? 'view cars signs' : 'view';
  },
  job(value) {
    const job = shopTasks()[value];
    if (job.act) return ACTIONS[job.act]();
    if (job.tab) shop.tab[job.go] = job.tab;
    if (job.pick !== undefined) shop.pick[job.go === 'team' ? job.tab : job.go] = job.go === 'team' && job.tab === 'staff' ? crewByKey(job.pick).id : job.pick;
    return 'go ' + job.go;
  },

  // Race
  weekend() { shop.tab.race = 'weekend'; return 'focus'; },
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
  newCar() { shop.tab.garage = 'cars'; shop.pick.garage = game.cars.length; return 'go garage'; },
  bay(value) { shop.pick.garage = +value; return 'view cars'; },
  tier(value) { shop.pick.tier = +value; },
  repair() { const car = pickedCar(); if (short(carRepairCost(car))) return; return tell(repairCar(car.id)) && 'said Repaired'; },
  repairAll() { if (short(game.cars.reduce((n, c) => n + carRepairCost(c), 0))) return; return tell(repairAllCars()) && 'said Repaired'; },
  buy() {
    const name = $('#new-name').value.trim();
    if (!name) { shop.note = 'Give the car a name.'; return; }
    if (short(carClass().buyCost)) return;
    const look = playerCar(), done = buyCar(name);
    if (!tell(done)) return;
    Object.assign(done.car, {color: teamColor(), stripes: true, stripeColor: look?.stripeColor || '#f2f3e9', numberColor: look?.numberColor || '#f2f3e9'});
    shop.pick.garage = parkedCars().indexOf(done.car);
    saveGame();
    return 'cars view signs said Bought';
  },
  async sell() {
    const car = pickedCar(), value = Math.round(CAR_CLASSES[car.classId].sellValue * car.condition / 100);
    if (!await sure({title: `Sell ${car.name}?`, text: `You get ${fmt$(value)}.`, yes: 'Sell Car'})) return 'nothing';
    if (!tell(sellCar(car.id))) return;
    shop.pick.garage = 0;
    return 'cars view signs said Sold';
  },
  async retire() {
    const car = pickedCar();
    if (!await sure({title: `Retire ${car.name}?`, text: `You get no cash for it, and it cannot race again. ${game.cars.length === 1 ? 'You will need a new car before the next race.' : 'Its record stays in Retired.'}`, yes: 'Retire Car'})) return 'nothing';
    if (!tell(retireOwnedCar(car.id))) return;
    Object.assign(shop.pick, {garage: 0, retired: 0});
    shop.tab.garage = 'retired';
    return 'cars view signs said Retired';
  },
  retired(value) { shop.pick.retired = +value; },
  part(value) { const car = pickedCar(); if (short(CAR_CLASSES[car.classId].upgrades.find(u => u.id === value).cost)) return; return tell(upgradeCar(car.id, value)) && 'said Fitted'; },
  fit() { const car = pickedCar(), plan = planAllCarUpgrades(car); if (short(plan.cost)) return; upgradeAllCarParts(car.id, plan); return 'said Fitted'; },
  body(value) { setCarColor(pickedCar().id, value); return 'paint'; },
  stripe(value) { Object.assign(pickedCar(), value ? {stripes: true, stripeColor: value} : {stripes: false}); saveGame(); return 'paint'; },
  ink(value) { pickedCar().numberColor = value; saveGame(); return 'paint'; },
  copyPaint() {
    const {color, stripes, stripeColor, numberColor} = {...pickedCar(), ...carAppearance(pickedCar())};
    for (const car of game.cars) Object.assign(car, {color, stripes, stripeColor, numberColor});
    saveGame();
    return 'paint said Painted';
  },

  // Team
  person(value) { shop.pick[shop.tab.team] = value; },
  candidate(value) { shop.pick.hire = value; },
  findWho(value) { Object.assign(shop.find, {who: value, name: ''}); shop.pick.hire = null; },
  findStaff() { shop.tab.team = 'hire'; return ACTIONS.findWho('staff'); },
  async release(value) {
    const m = crewByKey(value), name = crewName(m);
    if (!await sure({title: `Release ${name}?`, text: `${name} leaves the team today. To get them back you would pay the signing fee again.`, yes: 'Release'})) return 'nothing';
    releaseCrew(value);
    Object.assign(shop.pick, {drivers: 'player', staff: null});
    return 'said Released';
  },
  hire(value) {
    const who = hireList().find(c => c.key === value), seat = $('#seat')?.value;
    if (!who || who.stop || !tell(who.driver ? hireDriver(value, seat) : hireStaff(value))) return;
    const member = crewMembers().find(m => (m.driverId || m.candidateId) === value);
    shop.tab.team = who.driver ? 'drivers' : 'staff';
    shop.pick[shop.tab.team] = who.driver ? value : member.id;
    shop.pick.hire = null;
    return 'said Hired';
  },
  assign(value) {
    const hire = game.hiredDrivers.find(h => h.driverId === shop.pick.drivers), car = freeCars().find(c => c.id === value);
    if (!hire || !car) return;
    hire.carId = car.id;
    car.assignedDriverId = hire.driverId;
    saveGame();
    return 'said Assigned';
  },

  // Office
  loanSize(value) { shop.pick.loan = value; },
  borrow(value) { return tell(takeLoan(value)) && 'said Borrowed'; },
  payHalf(value) { const l = getLoans().find(x => x.id === value); return tell(repayLoan(value, Math.min(l.balance, Math.max(500, Math.round(l.balance / 2))))) && 'said Paid'; },
  payAll(value) { return tell(repayLoan(value)) && 'said Paid'; },
  cause(value) { shop.pick.cause = value; },
  donate(value) { if (short(charityCost(CHARITY_CAUSES.find(c => c.id === value), game.currentSeries))) return; return tell(donateToCharity(value)) && 'said Donated'; },

  // Sponsors
  deal(value) { shop.pick.sponsors = value; return 'view signs'; },
  sign(value) {
    const deal = game.sponsorship.offers.find(o => o.id === value), full = tierContracts(sponsorCompany(deal.companyId).tier).length >= sponsorshipCapacity()[sponsorCompany(deal.companyId).tier];
    if (!tell(acceptSponsorOffer(value, full ? shop.pick.replace : null))) return;
    shop.tab.sponsors = 'partners';
    shop.pick.sponsors = game.sponsorship.contracts.find(c => c.companyId === deal.companyId).id;
    return 'view signs cars said Signed';
  },
  decline(value) { if (!declineSponsorOffer(value)) { shop.note = 'Could not save this change.'; return; } shop.pick.sponsors = null; return 'view signs said Declined'; },

  // Standings and trophies
  driver(value) { openDriver(value); return 'nothing'; },
  trophy(value) { shop.pick.trophies = +value; return 'view shelf'; },
  fame(value) { shop.pick.fame = +value; },
  retireNews(value) { runMoments([() => retirementNews([...getHallOfFame()].reverse()[+value])]); return 'nothing'; },
  async retireCareer() {
    if (!await sure({title: `Retire ${game.driverName}?`, text: 'This ends the career for good and frees its save slot. The record stays in the Hall of Fame.', yes: 'Retire from Racing'})) return 'nothing';
    if (!tell(retireCareer())) return;
    Object.assign(shop.tab, {trophies: 'fame'});
    startOver('trophies');
    await runMoments([() => retirementNews(getHallOfFame().at(-1))]);
    return 'nothing';
  },
};

// Pull-down lists, by id.
const PICKS = {
  assign: value => act('assign', value),
  seat: value => { shop.pick.seat = value; },
  replace: value => { shop.pick.replace = value; },
  'find-sort': value => { shop.find.sort = value; drawScreen(); },
  'find-role': value => { shop.find.role = value; shop.pick.hire = null; drawScreen(); },
  'cup-kind': value => { shop.cups.kind = value; shop.pick.trophies = 0; act('trophy', 0); },
  'cup-series': value => { shop.cups.series = value; shop.pick.trophies = 0; act('trophy', 0); },
};

// Opening the offers marks them as seen, the way opening the real tab does.
function readOffers() {
  if (shop.place !== 'sponsors' || shop.tab.sponsors !== 'offers') return;
  for (const offer of game.sponsorship.offers) offer.read = true;
  saveGame();
}
