// The offseason offers from the other manufacturers. Every maker with a car in the series you race next, but your own,
// offers to pay for your whole team to change to it. Your car stands beside theirs in your own paint, front and back.
// Loaded by js/preview/career.js when you open them, after js/preview/reveal.js, whose studio takes the pictures.

// What a maker pays grows with your reputation and where you finished.
const OFFER_PAY = [null, [25000, 75000], [200000, 600000]];
function offerPay(maker, year, level, pos) {
  const [low, high] = OFFER_PAY[level], good = .5 * clamp(game.reputation / 100, 0, 1) + .5 * clamp(1 - (pos - 1) / (SERIES[level].fieldSize - 1), 0, 1);
  let hash = 0;
  for (const c of `${maker} ${year} ${game.teamName}`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return Math.round((low + (high - low) * good) * (.9 + (hash >>> 8) % 201 / 1000) / 1000) * 1000;
}

const edgeWord = part => part ? `+${+(part * 100).toFixed(1)}%` : 'Standard';

// Answers with the maker the team races for next, or nothing when there is nobody to ask or you would rather decide later.
async function offerCard(year, level, pos) {
  const {id} = SERIES[level], mine = makerCar(id, ownMaker()), others = MAKER_CARS[id].filter(c => c !== mine);
  if (!others.length) return;
  const cars = [mine, ...others], pay = new Map(others.map(c => [c, offerPay(c.maker, year, level, pos)]));
  const column = (car, i) => `<section class="bid" aria-labelledby="bid-${i}">
    <div class="views"><img width="760" height="350" alt=""><img width="760" height="350" alt=""></div>
    <h2 id="bid-${i}">${makerCarName(car)}</h2>
    ${ledger([['Signing bonus', pay.has(car) ? fmt$(pay.get(car)) : 'None', pay.has(car) ? 'in' : ''], ['Raw speed', edgeWord(car.edge.speed)], ['Draft', edgeWord(car.edge.draft)]])}
    <button type="button" class="pill${pay.has(car) ? '' : ' calm'}" data-answer="${car.maker}">${pay.has(car) ? 'Accept Offer' : `Stay with ${MAKER_NAMES[car.maker]}`}</button></section>`;
  const asked = splash(`offers${others.length > 1 ? '' : ' one'}`, `<div class="sheet"><header><h1 id="moment-title">${others.length > 1 ? 'Manufacturer Offers' : 'Manufacturer Offer'}</h1><button type="button" class="pill calm" data-answer="later">Decide Later</button></header>
    <div class="bids" style="--n:${cars.length}">${cars.map(column).join('')}</div></div>`, 'later');
  // The pictures take a slow computer a moment, so the card is up before they are taken.
  setTimeout(() => {
    const views = [...document.querySelectorAll('#moment .bid .views')];
    if (!views.length) return;
    try {
      carPhotos(cars.map(c => ({...garageLook(), classId: SERIES[level].carClass, maker: c.maker}))).forEach((shots, i) => views[i].querySelectorAll('img').forEach((img, k) => { img.src = shots[k]; }));
      for (const view of views) view.classList.add('taken');
    } catch (error) { console.warn(error); for (const view of views) view.remove(); }
  }, stillness.matches ? 60 : 800);
  const answer = await asked;
  if (answer === 'later') return;
  game.money += pay.get(cars.find(c => c.maker === answer)) || 0;
  return answer;
}

// Your car's paint and rims, without its sponsor.
const garageLook = () => {
  const car = playerCar() || game.cars[0] || {color: '#e8001d', number: 1};
  return {color: car.color, number: car.number, ...carAppearance(car)};
};

// Two pictures of each car, from the front and from the back, on a clear ground so the card shows through.
function carPhotos(looks, width = 760, height = 350) {
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true}), studio = Object.create(Reveal.prototype), camera = new THREE.PerspectiveCamera(11.6, width / height, .1, 60);
  try {
    renderer.debug.checkShaderErrors = false;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0, 0);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    Object.assign(studio, {scene: new THREE.Scene(), lit: [], shine: null});
    studio.shine = studio.studio();
    const {scene} = studio, floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({opacity: .55})), key = new THREE.DirectionalLight(0xffffff, 1.5);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    key.position.set(1.5, 9, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 5;
    Object.assign(key.shadow.camera, {left: -4, right: 4, top: 4, bottom: -4, near: 2, far: 14});
    scene.add(floor, key, new THREE.HemisphereLight(0xc9d4e2, 0x33383e, .75));
    for (const [x, y, z, power] of [[-6, 3, 7, .75], [-6, 3, -7, .75]]) { const light = new THREE.DirectionalLight(0xf2f5ff, power); light.position.set(x, y, z); scene.add(light); }
    return looks.map(look => {
      studio.lit = [];
      studio.makeCar(look);
      for (const [material, gloss] of studio.lit) material.reflectivity = gloss;
      const shots = [1, -1].map(end => {
        camera.position.copy(studio.at(-7.8, 2.3, 9.4 * end));
        camera.lookAt(0, .6, 0);
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/webp', .9);
      });
      scene.remove(studio.car);
      return shots;
    });
  } finally { renderer.dispose(); renderer.forceContextLoss(); }
}
