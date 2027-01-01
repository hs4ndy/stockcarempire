// Keeps the race quick on slow computers such as school Chromebooks. Preview only; the game's race engine is left as it is.
//  - On Low and Medium the cars around you are drawn all together: js/preview/field.js.
//  - The mirror looks a shorter way back, and on Low graphics is redrawn every other frame. In Split Screen each player has
//    a mirror picture of their own, and the two take turns.
//  - The mirror and the screen are measured once and again only when the window changes, not every frame.
//  - The picture drops to fewer pixels while frames are slow, and comes back when they are quick. High and Max first let go
//    of what is hardest to see, and only on a computer that cannot hold 30 frames a second.
(() => {
  const P = Race3DEngine.prototype, loop = P._loop, resize = P._resizeGraphics, destroy = P.destroy, configure = P._configureGraphics;
  // Medium is made for Chromebooks too: the same light scenery, cars and pixel count as Low, with smoothed edges (the race
  // turns those on for everything but Low) and a picture that stays sharper before it drops pixels.
  P._configureGraphics = function () {
    configure.call(this);
    if (this.graphicsMode !== 'medium') return;
    this.lowPower = true;
    for (const camera of [this.camera, this.mirrorCam, this.camera2]) if (camera) { camera.far = 2000; camera.updateProjectionMatrix(); }
    if (this.scene?.fog) this.scene.fog.density = 2.9 / 2000;
    this._resizeGraphics();
  };
  const MIRROR_REACH = {low: 260, medium: 520, high: 2400};
  // The fewest pixels the picture may drop to, as a share of its full size across.
  const LEAST = {low: .6, medium: .6, high: .5, max: .5};

  // ── High and Max on a slow computer ────────────────────
  // A computer that holds 30 frames a second gets every bit of High and Max. One that cannot is eased, and a Chromebook
  // starts that way: the picture is drawn at the screen's own size and not larger, the shadows and the mirror are as sharp
  // as that size can show, and the full stands reach less far. After that only the number of pixels changes. What a
  // computer needed is kept a day, so its next race starts with it.
  const KEPT = 'sce_preview_pace', DAY = 864e5, levelOf = engine => engine.max ? 'max' : engine.graphicsMode;
  const recall = () => { try { return JSON.parse(localStorage.getItem(KEPT)) || {}; } catch { return {}; } };
  const rich = engine => engine.graphicsMode === 'high' && !engine.preview;
  const startPace = (engine, now) => {
    const s = {last: now, sum: 0, frames: 0, since: now, scale: 1, changed: now, eased: false, born: now, slow: 0, rest: 0};
    if (!rich(engine)) return s;
    const kept = recall()[levelOf(engine)], {canvas} = engine, el = canvas.parentElement;
    if (kept && Date.now() - kept.at < DAY) return {...s, scale: kept.scale, eased: kept.eased, stuck: kept.stuck};
    // A Chromebook's first race starts with about as many pixels as Medium has.
    const pixels = (el?.clientWidth || innerWidth) * (el?.clientHeight || innerHeight) * (window.devicePixelRatio || 1) ** 2;
    return slowComputer ? {...s, eased: true, scale: Math.max(LEAST[levelOf(engine)], Math.min(1, Math.sqrt(1.6e6 / pixels)))} : s;
  };
  // Slow is under 30 a second. A race that is only just starting up does not count.
  function paceRich(engine, s, average, now) {
    if (now - s.born < 4000) return;
    const level = levelOf(engine), least = LEAST[level], was = `${s.eased} ${s.scale}`;
    s.slow = average > 1000 / 29.5 ? s.slow + 1 : 0;
    if (!s.slow) s.top = null;
    if (!s.eased) {
      if (s.slow > 1) { s.eased = true; s.slow = 0; s.stuck = s.tried; }
    } else if (s.slow) {
      s.top ||= {scale: s.scale, average};
      if (now < s.rest) return;
      if (s.scale > least) s.scale = Math.max(least, s.scale * clamp(Math.sqrt(30 / average), .78, .95));
      // All the way down and hardly quicker: the pixels are not what is slow, so it gets them back.
      else if (average > s.top.average * .9) { s.scale = s.top.scale; s.rest = now + 300000; }
    } else if (average < 1000 / 48 && now - s.changed > 6000) {
      if (s.scale < 1) s.scale = Math.min(1, s.scale + .06);
      // A quick computer that was only busy with something else gets everything back, once a race.
      else if (!s.stuck && !s.tried && !slowComputer && average < 1000 / 55) { s.eased = false; s.tried = true; }
    }
    if (was === `${s.eased} ${s.scale}`) return;
    s.changed = now;
    try { localStorage.setItem(KEPT, JSON.stringify({...recall(), [level]: {eased: s.eased, scale: s.scale, stuck: s.stuck, at: Date.now()}})); } catch {}
    engine._easeShadow();
    engine._resizeGraphics();
  }
  P._easeShadow = function () {
    const shadow = this.keyLight?.shadow, size = Math.min(this.max && !this._pace?.eased ? 4096 : 2048, this.renderer.capabilities.maxTextureSize);
    if (!shadow || shadow.mapSize.x === size) return;
    shadow.mapSize.setScalar(size);
    shadow.map?.dispose();
    shadow.map = null;
  };

  // Frame times decide how many pixels the picture uses. At /preview?fps the tab's name says how many pictures a second.
  const told = /[?&]fps\b/.test(location.search);
  function pace(engine, now) {
    if (engine.preview && engine.graphicsMode === 'high') return;
    const s = engine._pace ||= startPace(engine, now), gap = now - s.last;
    s.last = now;
    // A long gap is the page being put away. Max on a weak enough computer has gaps like that all the time, though.
    if (gap > (rich(engine) ? 2000 : 250)) return;
    s.sum += Math.min(gap, 250);
    s.frames++;
    if (now - s.since < 1500) return;
    const average = s.sum / s.frames;
    s.sum = s.frames = 0;
    s.since = now;
    if (told) document.title = `${Math.round(1000 / average)} fps`;
    if (rich(engine)) return paceRich(engine, s, average, now);
    let scale = s.scale;
    if (average > 1000 / 42 && scale > LEAST[engine.graphicsMode]) scale = Math.max(LEAST[engine.graphicsMode], scale - .1);
    else if (average < 1000 / 56 && scale < 1 && now - s.changed > 5000) scale = Math.min(1, scale + .05);
    if (scale === s.scale) return;
    s.scale = scale;
    s.changed = now;
    engine._resizeGraphics();
  }

  P._loop = function () {
    if (this.renderer && !this._disposed) {
      try { pace(this, performance.now()); } catch (error) { console.warn(error); }
    }
    return loop.call(this);
  };

  P._resizeGraphics = function () {
    resize.call(this);
    this._mirrorBoxes = this._panes = null;
    // Known from the first picture on.
    const scale = (this._pace ||= startPace(this, performance.now())).scale;
    // Max has its own number of pixels (js/preview/max.js).
    if (scale >= 1 || this.max) return;
    const el = this.canvas.parentElement;
    this._pixelRatio *= scale;
    this.renderer.setPixelRatio(this._pixelRatio);
    this.renderer.setSize(el?.clientWidth || this.canvas.clientWidth || innerWidth, el?.clientHeight || this.canvas.clientHeight || innerHeight, false);
  };

  // Split Screen: both views, with where they sit on the page measured now and then instead of four times a frame.
  P._renderDual = function (dt) {
    const r = this.renderer, size = r.getSize(this._dualSize ||= new THREE.Vector2()), now = performance.now();
    if (!this._panes || now - this._panes.at > 2000 || !this._panes.els[0].isConnected) {
      const els = [1, 2].map(n => document.getElementById(`dual-view-${n}`)), frame = this.canvas.getBoundingClientRect();
      this._panes = {at: now, els, boxes: els.map(el => {
        const b = el.getBoundingClientRect();
        return [(b.left - frame.left) / frame.width, (frame.bottom - b.bottom) / frame.height, b.width / frame.width, b.height / frame.height];
      })};
    }
    this._dualTurn = (this._dualTurn || 0) + 1;
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.autoClear = false;
    r.clear();
    const view = n => {
      const [x, y, w, h] = this._panes.boxes[n - 1].map((v, i) => Math.round(v * (i % 2 ? size.y : size.x)));
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this._updateCamera(dt);
      r.setScissorTest(true);
      r.setScissor(x, y, w, h);
      r.setViewport(x, y, w, h);
      r.render(this.scene, this.camera);
      r.setScissorTest(false);
      this._mirrorWrapId = `dual-mirror-${n}`;
      this._renderMirror();
      this._mirrorWrapId = null;
      // Nothing on the track moves between one player's picture and the other's.
      this.scene.autoUpdate = false;
    };
    try { view(1); this._withSecond(() => view(2)); } finally { this.scene.autoUpdate = true; }
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.autoClear = true;
  };

  // Each mirror on the page keeps its own picture.
  function holdMirror(engine, id) {
    const all = engine._mirrorSet ||= {}, was = engine._mirrorId || id;
    if (was !== id) {
      all[was] = {rt: engine.mirrorRT, size: engine.mirrorRTSize};
      engine.mirrorRT = all[id]?.rt || null;
      engine.mirrorRTSize = all[id]?.size || null;
      if (engine.mirrorRT) engine.mirrorQuadMat.map = engine.mirrorRT.texture;
    }
    engine._mirrorId = id;
  }

  // The game's mirror, with the measuring done once and a shorter reach behind.
  P._renderMirror = function () {
    const id = this._mirrorWrapId || 'r3d-mirror-wrap';
    // After the line the mirror is put away.
    if (!this.scene || !this.mirrorCam || !this.renderer || this._afterFinish || this.player?._after) return;
    const boxes = this._mirrorBoxes ||= {};
    let box = boxes[id];
    if (!box || !box.wrap.isConnected || performance.now() - box.at > 2000) {
      const wrap = document.getElementById(id);
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect(), cr = this.canvas.getBoundingClientRect();
      box = boxes[id] = { wrap, at: performance.now(), left: rect.left + wrap.clientLeft - cr.left, top: rect.top + wrap.clientTop - cr.top, mw: wrap.clientWidth, mh: wrap.clientHeight, cw: cr.width, ch: cr.height};
    }
    const {mw, mh} = box;
    if (mw < 2 || mh < 2) return;
    const mirrorRatio = this.graphicsMode === 'high' ? this._pace?.eased ? this._pixelRatio : Math.max(2, window.devicePixelRatio || 1) : this.lowPower ? 1 : 1.5;
    const rtW = Math.max(2, Math.round(mw * mirrorRatio)), rtH = Math.max(2, Math.round(mh * mirrorRatio));
    let fresh = false;
    holdMirror(this, id);
    if (!this.mirrorRT || this.mirrorRTSize.w !== rtW || this.mirrorRTSize.h !== rtH) { this._initMirrorTarget(rtW, rtH); fresh = true; }
    const r = this.renderer, sz = this._mirrorSz ||= new THREE.Vector2();
    r.getSize(sz);
    this.mirrorSize.value.set(mw, mh);
    // On Low the view behind is drawn every other frame; the last one is shown in between. High and Max do the same once
    // they have had to let go of many pixels.
    this._mirrorTurn = (this._mirrorTurn || 0) + 1;
    const turn = this.player2 ? this._dualTurn + (id.endsWith('2') ? 1 : 0) : this._mirrorTurn;
    if (fresh || !this.lowPower && !(this._pace?.eased && this._pace.scale < .75) || turn % 2) {
      const aspect = mw / mh, hFov = R3D.MIRROR_HFOV * Math.PI / 180, vFov = 2 * Math.atan(Math.tan(hFov / 2) / aspect);
      const reach = MIRROR_REACH[this.graphicsMode];
      this.mirrorCam.aspect = aspect;
      this.mirrorCam.fov = vFov * 180 / Math.PI;
      if (reach) this.mirrorCam.far = reach;
      this.mirrorCam.updateProjectionMatrix();
      r.setRenderTarget(this.mirrorRT);
      // Its depth is only for drawing. On High and Max it was copied out with the picture, which took longer than the picture.
      this.mirrorRT.depthBuffer = this.mirrorRT.stencilBuffer = false;
      const hidden = this.cars.filter(c => c === this.player || c.z - this.player.z > R3D.CAR_SEP_Z / 2).map(c => [c.mesh, c.mesh.visible]);
      // The lamp glow is sized for the full screen, so it would wash out the small mirror.
      const shadows = r.shadowMap.autoUpdate, glow = this._glow, moves = this.scene.autoUpdate, exposure = r.toneMappingExposure;
      // The cars were put in place for the view just drawn; only the mirror's own camera is new.
      this.scene.autoUpdate = false;
      if (glow) glow.visible = false;
      try {
        for (const [mesh] of hidden) mesh.visible = false;
        r.shadowMap.autoUpdate = false;
        r.toneMappingExposure = exposure * (this.look?.mirror || 1);
        r.clear(true, true, true);
        r.render(this.scene, this.mirrorCam);
      } finally {
        for (const [mesh, visible] of hidden) mesh.visible = visible;
        if (glow) glow.visible = true;
        r.shadowMap.autoUpdate = shadows;
        r.toneMappingExposure = exposure;
        this.scene.autoUpdate = moves;
        r.setRenderTarget(null);
      }
    }
    const scaleX = sz.x / box.cw, scaleY = sz.y / box.ch;
    const mx = Math.round(box.left * scaleX), my = Math.round(box.top * scaleY), vw = Math.round(mw * scaleX), vh = Math.round(mh * scaleY);
    const glY = Math.round(sz.y - my - vh);
    r.setScissorTest(true);
    r.setScissor(mx, glY, vw, vh);
    r.setViewport(mx, glY, vw, vh);
    r.render(this.mirrorScene, this.mirrorQuadCam);
    r.setScissorTest(false);
    r.setViewport(0, 0, sz.x, sz.y);
  };

  P.destroy = function () {
    for (const [id, mirror] of Object.entries(this._mirrorSet || {})) if (id !== this._mirrorId) mirror.rt?.dispose();
    this._mirrorSet = null;
    const renderer = this.renderer;
    this._letGo = true;
    destroy.call(this);
    // Numbers and logos are kept for the next race, and each one kept hold of every race it had been in: about 17 MB more
    // after each. Letting them go from the graphics chip lets the race go too; the next one loads them again.
    for (const kept of [_r3dRoundelCache, typeof _hoodLogoTextures === 'undefined' ? null : _hoodLogoTextures]) for (const texture of kept?.values() || []) texture.dispose();
    // The chip gets its memory back now, not whenever the browser next tidies up.
    if (renderer && !renderer.getContext().isContextLost()) renderer.forceContextLoss();
  };
})();

// ── The rolling start ────────────────────────────────────
// Nobody steers until the countdown is over: your car, Player 2 and every Party driver keep their places on the grid.
(() => {
  const P = Race3DEngine.prototype, pace = P._updatePaceLap, still = {a: false, d: false, s: false};
  P._updatePaceLap = function (dt) {
    const {keys, keys2, remoteHumans} = this;
    this.keys = still;
    if (keys2) this.keys2 = still;
    if (remoteHumans) this.remoteHumans = remoteHumans.map(({car}) => ({car, keys: still}));
    try { return pace.call(this, dt); } finally { Object.assign(this, {keys, keys2, remoteHumans}); }
  };
})();
