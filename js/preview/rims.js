// Rims: every car's are Glossy (black, the default), Polished (silver) or Colored (any color, glossy or matte).
// Preview only. Loaded before anything draws a car or its paint page; js/preview/cars.js puts them on the 3D wheels.
const RIM_KINDS = [['glossy', 'Glossy'], ['polished', 'Polished'], ['colored', 'Colored']], RIM_FINISHES = [['glossy', 'Glossy'], ['matte', 'Matte']];
const RIM_COLORS = ['#c91f39', '#ef6c21', '#e3a91f', '#2f9a4c', '#2f6fc4', '#6a3fb0', '#e2559b', '#f2f3e9', '#202630'];
const rimsOf = car => ({
  rims: RIM_KINDS.some(([id]) => id === car?.rims) ? car.rims : 'glossy',
  rimColor: /^#[0-9a-f]{6}$/i.test(car?.rimColor || '') ? car.rimColor : RIM_COLORS[0],
  rimFinish: car?.rimFinish === 'matte' ? 'matte' : 'glossy',
});

// They travel with the rest of a car's look: to the shop, the tunnel, a race and the other players in a Party.
const gameAppearance = carAppearance;
carAppearance = car => ({...gameAppearance(car), ...rimsOf(car)});

// A paint page has two sides, Paint and Rims. The camera moves in on a wheel for the rims.
var paintAt = 'paint';
const paintSides = () => segments('Paint booth', 'paintSide', [['paint', 'Paint', paintAt === 'paint'], ['rims', 'Rims', paintAt === 'rims']]);
const RIM_BOOTH = {eye: [-2.75, .82, -3.3], at: [-.62, .47, -1.2], fov: 37, shift: .17}, RIM_TUNNEL = {eye: [-3.5, 1, 6.1], at: [-.75, .47, 3.85], fov: 32, shift: .17};
function rimPage(car) {
  const {rims, rimColor, rimFinish} = rimsOf(car), part = (name, body) => `<section class="coat"><h2>${name}</h2>${body}</section>`;
  return `<div class="paint rims">${part('Rims', segments('Rims', 'rims', RIM_KINDS.map(([id, name]) => [id, name, id === rims])))}${rims === 'colored' ?
    part('Color', swatches('rimColor', 'Rims', rimColor, RIM_COLORS)) + part('Finish', segments('Rim finish', 'rimFinish', RIM_FINISHES.map(([id, name]) => [id, name, id === rimFinish]))) : ''}</div>`;
}
