// Keeps the race quick on slow computers such as school Chromebooks. Preview only; the game's race engine is left as it is.
//  - On Medium a car far from you is drawn as one piece instead of eleven (numbers and logos are too small to read there
//    anyway). On Low the cars around you are drawn all together: js/preview/field.js.
//  - The mirror looks a shorter way back, and on Low graphics is redrawn every other frame. In Split Screen each player has
//    a mirror picture of their own, and the two take turns.
//  - The mirror and the screen are measured once and again only when the window changes, not every frame.
//  - On Low and Medium the picture drops to fewer pixels while frames are slow, and comes back when they are quick.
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
  // How far away, in meters, a car becomes one piece. High graphics keeps every car whole.
  const FAR = {low: 45, medium: 70};
  const MIRROR_REACH = {low: 260, medium: 520};
  // The fewest pixels the picture may drop to, as a share of its full size across.
  const LEAST = {low: .6, medium: .6};

  // One mesh for the whole car, its colors painted onto its points. Number and logo decals are left off.
  function onePiece(engine, car) {
    const group = car.mesh, parts = [], shown = [];
    group.updateMatrixWorld(true);
    const back = new THREE.Matrix4().copy(group.matrixWorld).invert();
    group.traverse(m => {
      if (!m.isMesh || m === group || !m.visible || m.isInstancedMesh) return;
      shown.push(m);
      const mat = m.material;
      if (Array.isArray(mat) || mat.transparent || (mat.map && mat.type === 'MeshBasicMaterial')) return;
      parts.push(m);
    });
    if (!parts.length) return null;
    let count = 0, indices = 0;
    for (const m of parts) { count += m.geometry.attributes.position.count; indices += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), idx = new Uint32Array(indices);
    const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), local = new THREE.Matrix4(), turn = new THREE.Matrix3();
    let at = 0, ip = 0;
    for (const m of parts) {
      const g = m.geometry, p = g.attributes.position, nn = g.attributes.normal, cc = m.material.vertexColors && g.attributes.color, base = m.material.color || c.setRGB(1, 1, 1);
      local.multiplyMatrices(back, m.matrixWorld);
      turn.getNormalMatrix(local);
      // Lamps make their own light, so they keep their full color under the shading.
      const lift = m.material.type === 'MeshBasicMaterial' ? 1.6 : 1;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(local).toArray(pos, (at + i) * 3);
        (nn ? n.fromBufferAttribute(nn, i) : n.set(0, 1, 0)).applyMatrix3(turn).normalize().toArray(nor, (at + i) * 3);
        c.copy(base);
        if (cc) c.multiply(new THREE.Color().fromBufferAttribute(cc, i));
        c.multiplyScalar(lift).toArray(col, (at + i) * 3);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[ip++] = g.index.getX(i) + at;
      else for (let i = 0; i < p.count; i++) idx[ip++] = i + at;
      at += p.count;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    geometry.computeBoundingSphere();
    engine._onePieceMaterial ||= new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
    const whole = new THREE.Mesh(geometry, engine._onePieceMaterial);
    whole.name = 'one-piece car';
    whole.visible = false;
    whole.castShadow = false;
    group.add(whole);
    return {whole, parts, decals: shown.filter(m => !parts.includes(m))};
  }

  // Each car is whole near either player and one piece beyond.
  function setPieces(engine) {
    const reach = FAR[engine.graphicsMode];
    if (!reach || !engine.cars?.length || !engine.player || engine._field) return;
    if (!engine._pieces) {
      engine._pieces = new Map();
      for (const car of engine.cars) { const made = car === engine.player || car === engine.player2 ? null : onePiece(engine, car); if (made) engine._pieces.set(car, {...made, far: null}); }
    }
    // On Low the other cars are always one piece; near you they keep their numbers and logos.
    const always = engine.graphicsMode === 'low';
    const near = [engine.player, engine.player2].filter(Boolean).map(c => c.mesh.position), far2 = reach * reach;
    for (const [car, piece] of engine._pieces) {
      const p = car.mesh.position, far = near.every(q => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 > far2);
      if (far === piece.far) continue;
      piece.far = far;
      piece.whole.visible = far || always;
      for (const m of piece.parts) m.visible = !far && !always;
      for (const m of piece.decals) m.visible = !far;
    }
  }

  // Frame times decide how many pixels the picture uses.
  function pace(engine, now) {
    if (!LEAST[engine.graphicsMode]) return;
    const s = engine._pace ||= {last: now, sum: 0, frames: 0, since: now, scale: 1, changed: now};
    const gap = now - s.last;
    s.last = now;
    if (gap > 250) return;
    s.sum += gap;
    s.frames++;
    if (now - s.since < 1500) return;
    const average = s.sum / s.frames;
    s.sum = s.frames = 0;
    s.since = now;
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
      try { setPieces(this); pace(this, performance.now()); } catch (error) { console.warn(error); this._pieces = new Map(); }
    }
    return loop.call(this);
  };

  P._resizeGraphics = function () {
    resize.call(this);
    this._mirrorBoxes = this._panes = null;
    const scale = this._pace?.scale || 1;
    if (scale >= 1 || this.graphicsMode === 'high') return;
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
    const mirrorRatio = this.graphicsMode === 'high' ? Math.max(2, window.devicePixelRatio || 1) : this.lowPower ? 1 : 1.5;
    const rtW = Math.max(2, Math.round(mw * mirrorRatio)), rtH = Math.max(2, Math.round(mh * mirrorRatio));
    let fresh = false;
    holdMirror(this, id);
    if (!this.mirrorRT || this.mirrorRTSize.w !== rtW || this.mirrorRTSize.h !== rtH) { this._initMirrorTarget(rtW, rtH); fresh = true; }
    const r = this.renderer, sz = this._mirrorSz ||= new THREE.Vector2();
    r.getSize(sz);
    this.mirrorSize.value.set(mw, mh);
    // On Low the view behind is drawn every other frame; the last one is shown in between.
    this._mirrorTurn = (this._mirrorTurn || 0) + 1;
    const turn = this.player2 ? this._dualTurn + (id.endsWith('2') ? 1 : 0) : this._mirrorTurn;
    if (fresh || !this.lowPower || turn % 2) {
      const aspect = mw / mh, hFov = R3D.MIRROR_HFOV * Math.PI / 180, vFov = 2 * Math.atan(Math.tan(hFov / 2) / aspect);
      const reach = MIRROR_REACH[this.graphicsMode];
      this.mirrorCam.aspect = aspect;
      this.mirrorCam.fov = vFov * 180 / Math.PI;
      if (reach) this.mirrorCam.far = reach;
      this.mirrorCam.updateProjectionMatrix();
      r.setRenderTarget(this.mirrorRT);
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
    for (const piece of this._pieces?.values() || []) piece.whole.geometry.dispose();
    this._onePieceMaterial?.dispose();
    for (const [id, mirror] of Object.entries(this._mirrorSet || {})) if (id !== this._mirrorId) mirror.rt?.dispose();
    this._mirrorSet = null;
    this._pieces = null;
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
