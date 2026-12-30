// Makes the light skies for Max graphics from four HDRI photos (CC0, polyhaven.com; the names are in SKIES).
//   node tools/pack_skies.cjs <folder with the 2k .hdr files>
// Only the sky above the horizon is kept. The sun is painted out (js/preview/max.js draws its own, much brighter than a
// picture can hold) and the light is stored as (light / top) ^ (1 / 2.6), so 8 bits keep both the clouds and the dark.
const fs = require('fs'), path = require('path');
const SKIES = {midday: 'kloofendal_48d_partly_cloudy_puresky', sunset: 'belfast_sunset_puresky', dusk: 'qwantani_dusk_2_puresky', night: 'qwantani_night_puresky'};
const OUT = path.join(__dirname, '../assets/preview/race'), ROWS = 512, CURVE = 2.6;
// Dusk and night are smooth and dark, where a packed picture shows its blocks: they are kept whole (1 is lossless).
const QUALITY = {midday: .9, sunset: .9, dusk: 1, night: 1};

function readHdr(file) {
  const b = fs.readFileSync(file);
  let at = b.indexOf('\n\n') + 2;
  const line = b.toString('latin1', at, b.indexOf('\n', at)), [, h, w] = line.match(/-Y (\d+) \+X (\d+)/).map(Number);
  at += line.length + 1;
  const out = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (b[at] !== 2 || b[at + 1] !== 2) throw new Error('Only the new run-length .hdr is read');
    at += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < w;) {
      let n = b[at++];
      if (n > 128) { n -= 128; const v = b[at++]; while (n--) row[c * w + x++] = v; } else while (n--) row[c * w + x++] = b[at++];
    }
    for (let x = 0; x < w; x++) { const f = row[3 * w + x] ? 2 ** (row[3 * w + x] - 136) : 0; for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = row[c * w + x] * f; }
  }
  return {w, h, data: out};
}

(async () => {
  const {chromium} = require('playwright'), browser = await chromium.launch({channel: 'chrome'}), page = await browser.newPage();
  for (const [name, source] of Object.entries(SKIES)) {
    const {w, h, data} = readHdr(path.join(process.argv[2], source + '.hdr')), light = i => data[i * 3] * .2126 + data[i * 3 + 1] * .7152 + data[i * 3 + 2] * .0722;
    // The brightest spot is the sun.
    let peak = 0, spot = 0;
    for (let i = 0; i < w * h / 2; i++) if (light(i) > peak) { peak = light(i); spot = i; }
    const all = Float32Array.from({length: w * ROWS}, (_, i) => light(i)).sort(), pick = q => all[Math.floor(q * (all.length - 1))];
    const top = pick(.997), bytes = Buffer.alloc(w * ROWS * 4);
    for (let i = 0; i < w * ROWS; i++) {
      const l = light(i), hold = l > top ? top / l : 1;
      for (let c = 0; c < 3; c++) bytes[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, data[i * 3 + c] * hold / top)) ** (1 / CURVE));
      bytes[i * 4 + 3] = 255;
    }
    const webp = await page.evaluate(async ([text, w, h, quality]) => {
      const raw = Uint8ClampedArray.from(atob(text), c => c.charCodeAt(0)), canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d').putImageData(new ImageData(raw, w, h), 0, 0);
      const out = new Uint8Array(await (await canvas.convertToBlob({type: 'image/webp', quality})).arrayBuffer());
      let s = ''; for (const v of out) s += String.fromCharCode(v); return btoa(s);
    }, [bytes.toString('base64'), w, ROWS, QUALITY[name]]);
    fs.writeFileSync(path.join(OUT, `sky-${name}.webp`), Buffer.from(webp, 'base64'));
    const x = spot % w, y = Math.floor(spot / w);
    console.log(name, {top: +top.toFixed(4), middle: +pick(.5).toFixed(4), peak: +peak.toFixed(1), sunAcross: +((x + .5) / w).toFixed(4), sunUp: +(90 - (y + .5) / h * 180).toFixed(1), kb: Math.round(webp.length * .75 / 1024)});
  }
  await browser.close();
})();
