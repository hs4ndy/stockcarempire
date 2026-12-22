// Version 1.0 Preview: how big the screen's words and buttons are, and fonts that always arrive.
// Loaded first in <head>, before the page swaps its storage out, so the UI size is remembered on this computer under
// its own name, apart from any save. On garage-test.html it only runs inside the preview (?preview).
{
  const inPreview = !/garage-test/.test(location.pathname) || new URLSearchParams(location.search).has('preview');
  let kept = null;
  try { kept = window.localStorage; kept.length; } catch { kept = null; }
  const KEY = 'sce_preview_ui_size', SIZES = ['small', 'full', 'large'];
  const show = size => { if (size === 'full') delete document.documentElement.dataset.ui; else document.documentElement.dataset.ui = size; };
  const sizeNow = () => { let size = null; try { size = kept?.getItem(KEY); } catch {} return SIZES.includes(size) ? size : 'full'; };
  const setSize = size => {
    if (!SIZES.includes(size)) return;
    try { kept?.setItem(KEY, size); } catch {}
    show(size);
    // The 3D names over the menu are placed by measuring the page, so they are placed again.
    dispatchEvent(new Event('resize'));
  };
  // Settings offers it only where these exist (js/garage-test/settings.js).
  if (inPreview) { window.uiSize = sizeNow; window.setUiSize = setSize; show(sizeNow()); }

  // ── Careers from before Preview 49 ─────────────────────
  // They were kept in the tab. One still open moves its careers to where they stay, each into a free slot.
  if (inPreview && kept) try {
    const MARK = 'sce_preview_localStorage_', SLOT = `${MARK}sce_slot_`, META = `${MARK}sce_meta`, tab = window.sessionStorage;
    const list = store => { try { return JSON.parse(store.getItem(META)) || []; } catch { return []; } };
    const old = list(tab), now = Array.from({length: 5}, (_, i) => list(kept)[i] || null), from = new URLSearchParams(location.search), mine = from.get('slot');
    for (const [i, about] of old.entries()) {
      const career = about && tab.getItem(SLOT + i), free = now[i] ? now.indexOf(null) : i;
      if (!career || free < 0) continue;
      kept.setItem(SLOT + free, career);
      now[free] = about;
      kept.setItem(META, JSON.stringify(now));
      tab.removeItem(SLOT + i);
      if (mine === String(i) && free !== i) { from.set('slot', free); history.replaceState(null, '', `?${from}${location.hash}`); }
    }
    for (const key of Object.keys(tab)) if (key.startsWith(MARK) && !key.startsWith(SLOT)) { if (key !== META && kept.getItem(key) === null) kept.setItem(key, tab.getItem(key)); tab.removeItem(key); }
  } catch (error) { console.warn(error); }

  // ── Fonts ──────────────────────────────────────────────
  // The page shows text in a stand-in font until its own arrives. A font whose download fails (a slow or dropped
  // connection) would otherwise stay missing until the page is loaded again, so it is asked for again, a little later
  // each time, until it comes. When it does, the text switches to it on its own, and the shop's painted signs are
  // painted again (js/preview/career.js).
  const FONTS = [
    ['Archivo Wide', '800', 'assets/fonts/archivo-wide-800.woff2'],
    ['Barlow', '400', 'assets/preview/fonts/barlow-400.woff2'],
    ['Barlow', '600', 'assets/preview/fonts/barlow-600.woff2'],
    ['Barlow', '700', 'assets/preview/fonts/barlow-700.woff2'],
    ['Newsreader', '400 800', 'assets/fonts/newsreader-latin.woff2'],
  ];
  const pause = ms => new Promise(done => setTimeout(done, ms));
  const facesOf = (family, weight) => [...document.fonts].filter(f => f.family.replace(/["']/g, '') === family && String(f.weight) === weight);
  async function bring([family, weight, src]) {
    const tried = new Set();
    for (let n = 0; n < 40; n++) {
      const faces = facesOf(family, weight);
      // This page doesn't use it.
      if (!faces.length) return;
      if (faces.some(f => f.status === 'loaded')) return;
      // The page's own copy first, even one still on its way; after that a fresh one each time.
      let face = faces.find(f => f.status !== 'error' && !tried.has(f));
      if (!face) {
        face = new FontFace(family, `url("/${src}?again=${n}") format("woff2")`, {weight, display: 'swap'});
        document.fonts.add(face);
      }
      tried.add(face);
      try { await Promise.race([face.load(), pause(15000)]); } catch {}
      if (face.status === 'loaded') return;
      await pause(Math.min(30000, 1000 * 2 ** Math.min(n, 5)));
    }
  }
  if (inPreview && document.fonts && typeof FontFace === 'function') {
    const start = () => { for (const font of FONTS) bring(font); };
    // By then the style sheets, and the fonts they name, are known.
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, {once: true}); else start();
  }
}
