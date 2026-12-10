// Made-up careers for the race shop test, one per shop. The game's own rules build
// them, so standings, offers and repair bills are real maths. Nothing is ever saved.
const SHOP_NAMES = ['grassroots', 'challenger', 'premier'];

const SHOP_SAMPLES = [
  {
    seed: 1167, year: 1, money: 50000, reputation: 58, skill: 63,
    finishes: [7, 1, 11], contracts: 1, next: 'Pinewood Raceway',
    cars: [{name: 'Ridge Runner', number: '7', color: '#c91f39', condition: 82, parts: 2}],
    drivers: [], staff: ['chief01', 'mechanic02'], past: [],
  },
  {
    seed: 49, mates: .55, year: 2, money: 186400, reputation: 71, skill: 74,
    finishes: [9, 4, 12, 2, 7, 3, 6, 15, 8, 1, 5], contracts: 3,
    cars: [
      {name: 'Ridge Runner II', number: '7', color: '#c91f39', condition: 91, parts: 5},
      {name: 'Back Forty', number: '12', color: '#f5f5f2', stripeColor: '#c91f39', numberColor: '#202630', condition: 68, parts: 3},
    ],
    drivers: ['drv02'], staff: ['chief02', 'mechanic02', 'engineer02'],
    past: [{year: 1, series: 0, pos: 1, wins: 4, payout: 48000}],
  },
  {
    seed: 372, mates: .6, year: 4, money: 4280000, reputation: 88, skill: 89,
    finishes: [3, 11, 1, 6, 2, 18, 4, 1, 9, 7, 2, 5, 14, 1, 3, 8, 22, 4, 2, 6, 1], contracts: 6,
    cars: [
      {name: 'Iron Ridge Seven', number: '7', color: '#c91f39', condition: 96, parts: 3},
      {name: 'Back Forty', number: '12', color: '#f5f5f2', stripeColor: '#c91f39', numberColor: '#202630', condition: 88, parts: 2},
      {name: 'Night Shift', number: '21', color: '#252b33', stripeColor: '#c91f39', condition: 74, parts: 1},
      {name: 'Long Haul', number: '84', color: '#58a6ff', condition: 93, parts: 0},
    ],
    drivers: ['drv01', 'drv05', 'drv11'], staff: ['chief04', 'mechanic03', 'engineer04', 'analyst03'],
    past: [{year: 1, series: 0, pos: 1, wins: 4, payout: 48000}, {year: 2, series: 1, pos: 1, wins: 5, payout: 310000}, {year: 3, series: 2, pos: 2, wins: 3, payout: 1450000}],
  },
];

// The same career every visit, without disturbing anyone else's randomness. Owner's Calls
// load later and would use up random numbers, so they are left out while a sample is built.
function withSeed(seed, work) {
  const real = Math.random, calls = window.rollOwnerCall;
  window.rollOwnerCall = undefined;
  Math.random = () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = Math.imul(seed ^ seed >>> 15, seed | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  try { return work(); } finally { Math.random = real; if (calls) window.rollOwnerCall = calls; }
}

function startSample(level) {
  const plan = SHOP_SAMPLES[level];
  return withSeed(plan.seed, () => {
    newGame('Iron Ridge', 'Mason Reed', plan.cars[0].name);
    const rich = 1e9;
    Object.assign(game, {currentSeries: level, reputation: plan.reputation, playerSkill: plan.skill, money: rich, crewSeed: plan.seed, difficulty: 'amateur'});
    game.season = {year: plan.year, raceIndex: 0, calendar: sampleCalendar(level, plan), aiTeams: generateAITeams(level), standings: []};
    const used = new Set(plan.cars.map(c => c.number));
    for (const car of game.season.aiTeams.flatMap(t => t.cars)) while (used.has(String(car.number))) car.number = randInt(2, 99);
    game.cars = plan.cars.map(look => {
      const car = makeCar(look.name, SERIES[level].carClass, null, {color: look.color, number: look.number});
      Object.assign(car, {stripes: true, stripeColor: look.stripeColor || '#f2f3e9', numberColor: look.numberColor || '#f2f3e9'});
      return car;
    });
    game.cars[0].assignedDriverId = 'player';
    plan.drivers.forEach((id, i) => hireDriver(id, game.cars[i + 1].id));
    plan.staff.forEach(id => hireStaff(id));
    game.cars.forEach((car, i) => {
      const {parts} = planAllCarUpgrades(car);
      parts.slice(0, plan.cars[i].parts).forEach(part => fitCarUpgrade(car, part));
    });
    game.sponsorship = freshSponsorship();
    rebuildStandings();
    for (const season of plan.past) pastSeason(season);
    Object.assign(game.cars[0], {races: plan.past.reduce((n, s) => n + SERIES[s.series].racesPerSeason, 0), wins: plan.past.reduce((n, s) => n + s.wins, 0)});
    for (const finish of plan.finishes) runSampleRace(finish, plan);
    game.cars.forEach((car, i) => Object.assign(car, {condition: plan.cars[i].condition, lifetimeHealth: clamp(car.lifetimeHealth, 60, 100)}));
    for (const trophy of game.trophies) delete trophy.unclaimed;
    for (const key of ['pendingQuits', 'pendingRivalry', 'ownerCall', 'pendingRetirementNotice']) delete game[key];
    Object.assign(game, {money: plan.money, rivalries: [], lastDriverNotes: [], lastLoanNotes: [], _lastSaveNag: plan.finishes.length, winsByDifficulty: {amateur: game.trophies.filter(t => t.kind === 'win').length}});
    return game;
  });
}

// The rules shuffle tracks with a random sort, which browsers carry out differently.
// Dealing them by hand keeps the same season everywhere.
function sampleCalendar(level, plan) {
  return withSeed(plan.seed + 100, () => {
    const calendar = generateCalendar(level), tracks = TRACKS.filter(t => !t.finaleOnly && t.series.includes(level));
    let seed = plan.seed * 7919 + level;
    for (let i = tracks.length - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const k = seed % (i + 1);
      [tracks[i], tracks[k]] = [tracks[k], tracks[i]];
    }
    const now = plan.finishes.length % tracks.length, next = tracks.findIndex(t => t.name === plan.next);
    if (next >= 0) [tracks[now], tracks[next]] = [tracks[next], tracks[now]];
    calendar.forEach((race, i) => { const t = tracks[i % tracks.length]; Object.assign(race, {trackId: t.id, trackName: t.name, trackType: t.type}); });
    setChampionshipVenue(calendar, level);
    return calendar;
  });
}

// A finished weekend: the field sorted by strength and luck, with your result set by the plan.
function runSampleRace(finish, plan) {
  const series = SERIES[game.currentSeries], mine = game.cars[0];
  const field = [
    ...game.season.aiTeams.flatMap(t => t.cars).map(c => ({entrantId: c.id, pace: c.power})),
    ...game.cars.slice(1).filter(c => hireForCar(c.id)).map(c => ({entrantId: c.id, carId: c.id, pace: plan.mates + hiredDriverSkill(hireForCar(c.id)) / 320})),
  ].map(e => ({...e, pace: e.pace + (Math.random() - .5) * .34})).sort((a, b) => b.pace - a.pace);
  field.splice(finish - 1, 0, {entrantId: 'player', carId: mine.id, isPlayer: true});
  const results = field.map((e, i) => ({...e, position: i + 1, points: series.points[i] || 0, prize: series.prize[i] || 0, dnf: false, crashes: 0}));
  const me = results[finish - 1], race = currentRace();
  me.simulated = false;
  me.startingPosition = clamp(finish + randInt(-4, 9), 1, series.fieldSize);
  Object.assign(race, {status: 'completed', playerResult: me, playerPoints: me.points, earnings: me.prize});
  applyRaceResults(results);
  postRaceUpdate(me, me.prize, results);
  const offer = game.sponsorship.offers.find(o => {
    const {tier} = sponsorCompany(o.companyId);
    return game.sponsorship.contracts.filter(c => sponsorCompany(c.companyId).tier === tier).length < sponsorshipCapacity()[tier];
  });
  if (offer && game.sponsorship.contracts.length < plan.contracts) acceptSponsorOffer(offer.id);
}

function pastSeason({year, series, pos, wins, payout}) {
  const {name, racesPerSeason, prize, points} = SERIES[series], champion = pos === 1;
  game.history.push({year, series: name, finalPos: pos, wins, champion, payout});
  if (champion) game.titles = (game.titles || 0) + 1;
  const tracks = TRACKS.filter(t => !t.finaleOnly && t.series.includes(series));
  for (let i = 0; i < wins; i++) {
    const race = Math.round((i + .6) * racesPerSeason / wins);
    game.trophies.push({id: `win:${year}:${series}:${race}`, kind: 'win', series, year, race, track: tracks[(year * 3 + i * 2) % tracks.length].name,
      startingPosition: 2 + (i * 5) % 11, points: points[0], earnings: prize[0], simulated: false, difficulty: 'amateur', carName: 'Ridge Runner', carNumber: '7'});
  }
  if (champion) game.trophies.push({id: `title:${year}:${series}`, kind: 'championship', series, year, wins, points: Math.round(points[4] * racesPerSeason * 1.1), starts: racesPerSeason, top5: Math.round(racesPerSeason * .55), top10: Math.round(racesPerSeason * .8)});
}
