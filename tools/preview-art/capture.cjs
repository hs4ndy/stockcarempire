// Takes the Career and Multiplayer menu pictures from the 3D rooms.
// Run with the static server up: node tools/preview-art/capture.cjs assets/preview [menu-career or menu-online]
const {chromium} = require('playwright'), fs = require('fs');
const [, , out, only] = process.argv;
(async () => {
  const b = await chromium.launch({channel:'chrome', args:['--use-angle=d3d11','--ignore-gpu-blocklist']});
  const p = await b.newPage({viewport: {width: 1920, height: 1080}});
  p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 400)));
  const save = async name => {
    if (only && only !== name) return;
    const png = (await p.screenshot()).toString('base64');
    const webp = await p.evaluate(async png => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', .82).split(',')[1]; }, png);
    fs.writeFileSync(`${out}/${name}.webp`, Buffer.from(webp, 'base64')); console.log(name, webp.length * .75 | 0);
  };
  const bare = () => p.addStyleTag({content: 'body > *:not(#shop) { display: none !important; } .shade { display: none !important; }'});
  await p.goto('http://127.0.0.1:4174/garage-test.html?preview&sample=premier');
  await p.waitForFunction(() => scene?.data && typeof _hoodLogoImages !== 'undefined', null, {timeout: 60000}); await p.waitForTimeout(3000);
  await bare();
  await p.evaluate(v => { scene.still = true; scene.centered = false; scene.go(v, {instant: true}); scene.draw?.(); }, {eye: [-4.6, 1.25, 4.2], at: [2, .95, -2.4], fov: 40, shift: .13});
  await p.waitForTimeout(700); await save('menu-career');
  await p.goto('http://127.0.0.1:4174/preview.html#quick');
  await p.waitForFunction(() => scene?.cars.length, null, {timeout: 60000}); await p.evaluate(() => { rules.fieldSize = 40; return loadLogoArt().then(() => Promise.all([..._hoodLogoImages.values()].map(i => i.decode().catch(() => {})))); });
  await p.evaluate(async v => {
    for (const id of _hoodLogoImages.keys()) hoodLogoTexture(id).anisotropy = 8;
    await load('assets/preview/cars/premier.js'); dressStage.token = {}; scene.still = true;
    const pool = aiSponsorPools[2], colors = ['#c91f39', '#2f6fc4', '#e3a61e', '#f5f5f2', '#2f9a4c', '#ef6c21', '#252b33', '#6a3fb0'], nums = [24, 8, 17, 3, 77, 45, 12, 31];
    scene.setSeries('premier'); scene.hold(null); scene.setBoxes(GRID.map(spot => ({spot, light: 'on'})));
    scene.park(colors.map((color, i) => ({id: 'x' + i, spot: GRID[i], light: 'on', look: {color, number: String(nums[i]), stripes: true, stripeColor: i === 3 ? '#c91f39' : '#f5f5f2', numberColor: i === 3 || i === 2 ? '#20252c' : '#f5f5f2', classId: 'premier', hoodSponsorId: pool[i % pool.length]}})), {instant: true});
    scene.go(v, {instant: true});
  }, {eye: [-3.0, 2.5, 15.6], at: [0, .85, -1.8], fov: 37, shift: .15});
  await bare(); await p.waitForTimeout(1200); await save('menu-online');
  await b.close();
})();
