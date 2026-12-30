// The manufacturers and the cars they build. Each maker has its own model in a series; one deal covers a whole team.
// Preview only, after js/preview/rims.js. The bodies come from tools/build_preview_cars.py (assets/preview/cars/).
//
// No car is better than another. Each is a touch quicker in one place and gives it back in the other:
//   speed: raw speed on its own in clean air. draft: how much it gets out of a draft.
// js/preview/drivers.js puts both to work, for every car in the field. js/preview/offers.js has the makers' season-end offers.
const MAKER_NAMES = {calder: 'Calder', stratton: 'Stratton', vander: 'Vander'};
const EVEN = {speed: 0, draft: 0};
// The first car of a series is its default, and has the series' wheel in its file.
const MAKER_CARS = {
  grassroots: [{maker: 'calder', name: 'Annex', file: 'grassroots', edge: EVEN}],
  challenger: [{maker: 'calder', name: 'Pursuit', file: 'challenger', edge: {speed: 0, draft: .02}}, {maker: 'stratton', name: 'Liberty', file: 'liberty', edge: {speed: .01, draft: 0}}],
  premier: [{maker: 'stratton', name: 'Venom', file: 'premier', edge: {speed: .01, draft: 0}}, {maker: 'calder', name: 'Phenom', file: 'phenom', edge: {speed: 0, draft: .02}},
    {maker: 'vander', name: 'Cheetah', file: 'cheetah', edge: {speed: .005, draft: .01}}],
};
const makerOf = car => Object.hasOwn(MAKER_NAMES, car?.maker || '') ? car.maker : null;
// The car a maker has in a series. One that builds none there, or no maker at all, gives the series' default.
const makerCar = (series, maker) => MAKER_CARS[series].find(c => c.maker === maker) || MAKER_CARS[series][0];
const makerCarName = car => `${MAKER_NAMES[car.maker]} ${car.name}`;
// Every rival keeps the same maker for good, and a team's cars all come from one.
function rivalMaker(identity, series) {
  let hash = 2166136261;
  for (const c of `maker ${identity}`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return MAKER_CARS[series][(hash >>> 9) % MAKER_CARS[series].length].maker;
}
// The files that hold a series' cars: all of them for a race, or the default and the ones named.
const carFile = file => `assets/preview/cars/${file}.js`;
const carFiles = (level, makers) => {
  const {id} = SERIES[level] || SERIES[0], all = MAKER_CARS[id];
  return [...new Set((makers ? [all[0], ...makers.map(m => makerCar(id, m))] : all).map(c => carFile(c.file)))];
};

// A maker travels with the rest of a car's look. In a career it belongs to the team, not to one car.
const plainAppearance = carAppearance;
carAppearance = car => ({...plainAppearance(car), maker: makerOf(typeof game !== 'undefined' && game?.cars?.includes(car) ? game : car)});

// Choosing a car in Quick Race, Split Screen and Party. A series with one car has nothing to choose.
function makerPart(car, series) {
  const now = makerCar(series, makerOf(car));
  return MAKER_CARS[series].length < 2 ? '' : `<section class="coat line maker"><h2>Manufacturer</h2>${segments('Manufacturer', 'maker', MAKER_CARS[series].map(c => [c.maker, makerCarName(c), c === now]))}</section>`;
}
