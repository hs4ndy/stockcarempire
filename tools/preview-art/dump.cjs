// Writes the game's own tracks and grandstands, and the preview's own cars, to a work folder, so Blender can take pictures of them.
// node tools/preview-art/dump.cjs <work folder>   (needs `node test/static-server.cjs` running)
const fs = require('fs'), path = require('path');
const {chromium} = require(path.resolve(__dirname, '../../node_modules/playwright'));
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, {recursive: true});
const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));

(async () => {
  const browser = await chromium.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist']});
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4174/index.html', {waitUntil: 'domcontentloaded', timeout: 60000});
  // The preview's cars from assets/preview/cars, put in by js/preview/cars.js as on the preview pages.
  for (const src of ['grassroots', 'challenger', 'premier', 'liberty', 'phenom', 'cheetah'].map(s => `assets/preview/cars/${s}.js`).concat('js/preview/rims.js', 'js/preview/makers.js', 'js/preview/cars.js')) await page.addScriptTag({url: src});
  const world = await page.evaluate(() => {
    const lean = parts => Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, {position: v.position, uv: v.uv, index: v.index}]));
    return {
      track: Object.fromEntries([['grassroots', SC_GRASSROOTS_TRACK_MODEL], ['challenger', SC_TRACK_MODEL], ['premier', SC_TRACK_MODEL]].map(([k, t]) => [k, {length: t.moduleLength, parts: lean(t.parts), finish: lean(t.finishParts)}])),
      stands: Object.fromEntries(Object.entries(SC_GRANDSTANDS.models).map(([k, m]) => [k, {pitch: m.pitch, frontX: m.frontX, parts: lean(m.parts)}])),
      ground: Object.fromEntries(Object.entries(SC_ENVIRONMENT.models).map(([k, m]) => [k, {parts: lean(m.parts)}])),
      colors: SC_GRANDSTANDS.materials,
      pictures: {'track-new-asphalt': SC_TRACK_TEXTURES['speedway-asphalt'], 'track-new-wall': SC_TRACK_TEXTURES['speedway-wall'], 'track-new-mesh': SC_TRACK_TEXTURES['speedway-mesh'],
        'track-old-asphalt': SC_GRASSROOTS_TRACK_TEXTURES['speedway-asphalt'], 'track-old-wall': SC_GRASSROOTS_TRACK_TEXTURES['speedway-wall'], 'track-old-mesh': SC_GRASSROOTS_TRACK_TEXTURES['speedway-mesh'],
        crowd: SC_GRANDSTANDS.crowdTexture, grass: SC_ENVIRONMENT.textures.grass, pavement: SC_ENVIRONMENT.textures.concrete},
    };
  });
  for (const [name, url] of Object.entries(world.pictures)) save(`${name}.png`, url);
  delete world.pictures;
  fs.writeFileSync(path.join(out, 'world.json'), JSON.stringify(world));

  const cars = await page.evaluate(async () => {
    const list = {}, pictures = {};
    const looks = [['#e8001d', 24, '#f2f3e9', '#f2f3e9'], ['#1e5bd6', 8, '#f2f3e9', '#f2f3e9'], ['#f0b323', 41, '#17191c', '#17191c'], ['#f5f5f2', 12, '#e8001d', '#17191c'], ['#1f8a4c', 77, '#f2f3e9', '#f2f3e9'], ['#17191c', 3, '#e8001d', '#f2f3e9'],
      ['#ff7e35', 55, '#17191c', '#f2f3e9'], ['#7a3fd0', 19, '#f2f3e9', '#f2f3e9'], ['#3aa6d8', 66, '#17191c', '#17191c'], ['#8b1a2b', 5, '#e3b341', '#e3b341'], ['#d9dde0', 31, '#1e5bd6', '#1e5bd6'], ['#2d4a3a', 90, '#e3b341', '#f2f3e9']];
    for (const series of SERIES) {
      const classId = series.carClass, engine = Object.create(Race3DEngine.prototype);
      Object.assign(engine, {preview: true, isGrassroots: classId === 'stock', isPremier: classId === 'premier', scene: new THREE.Group()});
      engine._initGeometries();
      const made = looks.map(([color, number, stripeColor, numberColor], i) => engine._makeCar(0, 0, {color, number, power: .75, isPlayer: true, appearance: {maker: MAKER_CARS[series.id][i % MAKER_CARS[series.id].length].maker, stripes: i % 3 !== 1, stripeColor, numberColor, hoodSponsorId: aiSponsorPools[series.level][i * 2 % aiSponsorPools[series.level].length]}}));
      await new Promise(done => setTimeout(done, 2500));
      list[series.id] = made.map(({mesh}, i) => {
        mesh.updateMatrixWorld(true);
        const parts = [];
        mesh.traverse(m => {
          if (!m.isMesh || !m.visible) return;
          const g = m.geometry, position = [], v = new THREE.Vector3(), wheel = m.name === 'Rolling stock-car wheel', home = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
          for (let k = 0; k < g.attributes.position.count; k++) { v.fromBufferAttribute(g.attributes.position, k).applyMatrix4(m.matrixWorld); if (wheel) v.sub(home); position.push(...v.toArray().map(n => +n.toFixed(5))); }
          const map = m.material.map?.image;
          let picture = null;
          if (map) {
            picture = `${series.id}-${i}-${m.name.includes('number') ? 'number' : 'sponsor'}`;
            if (!pictures[picture]) {
              const c = Object.assign(document.createElement('canvas'), {width: map.width, height: map.height});
              c.getContext('2d').drawImage(map, 0, 0);
              pictures[picture] = c.toDataURL();
            }
          }
          // The rim and the tire are pictured as two parts, because only the rim shines.
          const mark = wheel && g.attributes.rim, all = [...g.index.array];
          for (const rim of mark ? [0, 1] : [0]) parts.push({name: wheel ? rim ? 'rim' : 'wheel' : m.name, at: wheel ? home.toArray() : null, position, index: mark ? all.filter((_, k) => mark.getX(all[k - k % 3]) === rim) : all, uv: map ? [...g.attributes.uv.array] : null, tone: m.material.vertexColors && g.attributes.color ? [...g.attributes.color.array].map(n => +n.toFixed(3)) : null, color: '#' + m.material.color.getHexString(), picture});
        });
        return parts;
      });
    }
    return {list, pictures};
  });
  for (const [name, url] of Object.entries(cars.pictures)) save(`${name}.png`, url);
  fs.writeFileSync(path.join(out, 'cars.json'), JSON.stringify(cars.list));
  console.log(Object.entries(cars.list).map(([k, v]) => `${k}: ${v.length} cars, ${v[0].length} parts`).join('; '), `${Object.keys(cars.pictures).length} pictures`);
  await browser.close();
})();
