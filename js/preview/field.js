// The cars around you, drawn so slow computers such as school Chromebooks can keep up. Preview only, after js/preview/speed.js.
//  - Every car of the same model is drawn together: one draw for the nearest, one each for three lighter copies further
//    away. The last copy is so small that every maker's cars share one. How big a car is in the picture being drawn
//    decides which copy it gets, so the mirrors use light ones too.
//  - The lighter copies and the list of what can be seen come from tools/build_light_race.py.
//  - Your own car, and Player 2's, keep every part and their shine.
//  - On High and Max the shared cars shine as your own does, each kind of part in its own way, and a light copy of every
//    car throws its shadow.
(() => {
  const P = Race3DEngine.prototype;
  // The smallest a car may be, in points of picture for each meter of car, to get the full car and the lighter copies.
  const SIZES = {light: [24, 9, 3.6], high: [30, 12, 5]}, MARKS = {light: 12, high: 6};
  const PAINT = 1, ACCENT = 2, STRIPES = 3, RIM = 4, SPOILER = 5;

  // ── Only what can be seen ───────────────────────────────
  function bits(text) {
    const raw = atob(text);
    return i => raw.charCodeAt(i >> 3) >> (i & 7) & 1;
  }
  // Leaves out triangles that never face or reach a race camera, and the points only they used. keep picks some more of
  // them out by where they are in the index.
  function trim(geometry, seen, keep) {
    if (!seen && !keep) return geometry;
    const shows = seen ? bits(seen) : () => true, on = i => shows(i) && (!keep || keep(i * 3)), old = geometry.index.array, home = new Map(), index = [];
    for (let i = 0; i < old.length; i += 3) if (on(i / 3)) for (let k = i; k < i + 3; k++) {
      if (!home.has(old[k])) home.set(old[k], home.size);
      index.push(home.get(old[k]));
    }
    for (const [name, a] of Object.entries(geometry.attributes)) {
      const out = new a.array.constructor(home.size * a.itemSize);
      for (const [from, to] of home) for (let c = 0; c < a.itemSize; c++) out[to * a.itemSize + c] = a.array[from * a.itemSize + c];
      geometry.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
    }
    geometry.setIndex(index);
    return geometry;
  }

  // Three draws a see-through thing with two sides twice and looks its shader up again each time. With its own back it
  // needs neither.
  function bothSides(mesh) {
    const g = mesh.geometry, n = g.attributes.position.count, index = [...g.index.array];
    for (const [name, a] of Object.entries(g.attributes)) {
      const out = new a.array.constructor(a.array.length * 2), sign = name === 'normal' ? -1 : 1;
      out.set(a.array);
      for (let i = 0; i < a.array.length; i++) out[a.array.length + i] = a.array[i] * sign;
      g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
    }
    for (let i = 0, all = index.length; i < all; i += 3) index.push(n + index[i], n + index[i + 2], n + index[i + 1]);
    g.setIndex(index);
    mesh.material.side = THREE.FrontSide;
  }

  const buildTrack = P._buildTrack, buildStands = P._buildGrandstands;
  P._buildTrack = function () {
    if (this.renderer) this.renderer.debug.checkShaderErrors = false;
    buildTrack.call(this);
    for (const mesh of this.trackGroup.children) run(mesh, this._trackLayout.length, (mesh.count - 1) / 2, {each: 1});
    if (!globalThis.SC_SEEN) return;
    const seen = SC_SEEN.track[this.isGrassroots ? 'grassroots' : 'speedway'];
    // The finish line is drawn once and the track many times over, which takes two kinds of shader. Sharing a material
    // between them makes Three pick again for every picture.
    for (const mesh of this.finishGroup.children) mesh.material = mesh.material.clone();
    if (this.graphicsMode !== 'high') for (const mesh of this.trackGroup.children) if (mesh.name === 'track:fence') bothSides(mesh);
    for (const mesh of this.trackGroup.children) trim(mesh.geometry, seen[mesh.name.split(':')[1]]);
  };
  P._buildGrandstands = function () {
    buildStands.call(this);
    const seen = globalThis.SC_SEEN?.stands[this._grandstandModel.id];
    if (!seen || this.preview && this.graphicsMode === 'high') return;
    for (const mesh of this.grandstandGroup.children) { const [, lod, name] = mesh.name.split(':'); if (lod === 'near' || name !== 'seats') trim(mesh.geometry, seen[lod]?.[name]); }
    if (this.lowPower) lightStands(this); else if (this.graphicsMode === 'high') mirrorStands(this);
  };

  // A run of the same thing down both sides of the track. Only the places the camera could see are drawn: not behind it,
  // not past where it stops, and for the parts of the stands that fade (stands.js), not where every dot of them is left
  // out: nearer than from and further than to. Matrices go from the furthest place behind to the furthest ahead, a pair to
  // a place or as many as each says; gap leaves out the middle.
  const run = globalThis.sceneryRun = (mesh, pitch, reach, {gap = 0, from = 0, to = Infinity, each = 2} = {}) => {
    // The box round one place, both sides of the track, measured from the place itself.
    const all = mesh.count, box = new THREE.Box3(), one = new THREE.Matrix4();
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < each; i++) { mesh.getMatrixAt(i, one); box.union(mesh.geometry.boundingBox.clone().applyMatrix4(one)); }
    const {min, max} = box.translate(new THREE.Vector3(0, 0, reach * pitch));
    mesh.frustumCulled = false;
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      const [, , , , , , , , x, y, z, , cx, cy, cz] = camera.matrixWorld.elements, home = mesh.matrixWorld.elements[14], step = -z * pitch;
      // Looking across the track, as no race camera does, everything is drawn.
      if (!camera.isPerspectiveCamera || Math.abs(z) < .2) return;
      // How far ahead of the camera the nearest and the furthest corner of the place at home are. Half a meter to spare.
      const at = x * cx + y * cy + z * (cz - home), near = at - Math.max(x * min.x, x * max.x) - Math.max(y * min.y, y * max.y) - Math.max(z * min.z, z * max.z);
      const far = at - Math.min(x * min.x, x * max.x) - Math.min(y * min.y, y * max.y) - Math.min(z * min.z, z * max.z);
      const seen = (from - .5 - far) / step, gone = (Math.min(camera.far, to) + .5 - near) / step;
      let first = Math.max(-reach, Math.ceil(Math.min(seen, gone))), last = Math.min(reach, Math.floor(Math.max(seen, gone)));
      if (gap) { if (first <= -gap && last >= gap) return; if (first > -gap) first = Math.max(gap, first); if (last < gap) last = Math.min(-gap, last); }
      mesh.count = Math.max(0, last - first + 1) * each;
      // Past the gap the matrices carry on without it.
      mesh.matrixWorld.elements[14] = home + (first + reach) * pitch;
    };
    mesh.onAfterRender = () => { mesh.count = all; mesh.matrixWorld.elements[14] = mesh.parent.matrixWorld.elements[14]; };
    return mesh;
  };

  // The same piece of the stands on both sides of the track, from inner to outer stands away.
  const standRun = globalThis.standRun = (model, from, name, inner, outer, material = from.material, seen = {}) => {
    const places = [], spot = new THREE.Matrix4();
    for (let k = -outer; k <= outer; k++) if (Math.abs(k) >= inner) places.push(k);
    if (!places.length) return null;
    const mesh = new THREE.InstancedMesh(from.geometry, material, places.length * 2);
    places.forEach((k, i) => [-1, 1].forEach((side, j) => mesh.setMatrixAt(i * 2 + j, spot.makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * model.frontX, 0, k * model.pitch + (side < 0 ? SC_GRANDSTANDS.moduleLength : 0)))));
    mesh.name = name;
    return run(mesh, model.pitch, outer, {gap: inner, ...seen});
  };

  // On Low the benches and people are modeled as far as the next stand; after that the plain ones take over. The mirrors
  // are so small that they show the plain ones all the way.
  function lightStands(engine) {
    const group = engine.grandstandGroup, model = engine._grandstandModel, {pitch} = model, lay = (...piece) => standRun(model, ...piece), made = [];
    for (const mesh of [...group.children]) {
      const [, lod, name] = mesh.name.split(':'), fine = name === 'steel' || name === 'aluminum';
      // The people go further than the benches, so the change is hard to see coming.
      if (lod === 'near') made.push(lay(mesh, mesh.name, 0, name === 'crowd' ? 4 : 1));
      else made.push(lay(mesh, mesh.name, name === 'crowd' ? 5 : 2, Math.ceil((fine ? 600 : 2400) / pitch)));
      // The mirrors have the plain stands with the real rows of people in them.
      if (name === 'crowd' ? lod === 'near' : lod === 'far') made.push(lay(mesh, `grandstand:mirror:${name}`, 0, Math.ceil(260 / pitch)));
      group.remove(mesh);
      mesh.dispose();
    }
    group.add(...made);
    engine._standSets = {mirror: made.filter(m => m.name.includes(':mirror:')), road: made.filter(m => !m.name.includes(':mirror:'))};
  }

  // On High and Max the mirror shows the full stands for 300 m behind you, and the plain ones with the people after. On a
  // slow computer (js/preview/speed.js) the full ones are the first two.
  function mirrorStands(engine) {
    const group = engine.grandstandGroup, model = engine._grandstandModel, {pitch} = model, made = [], whole = engine._pace.eased ? 1 : Math.floor(300 / pitch);
    for (const mesh of group.children) {
      const [, lod, name] = mesh.name.split(':'), fine = name === 'steel' || name === 'aluminum', near = name === 'crowd' ? Math.max(4, whole) : whole;
      made.push(standRun(model, mesh, `grandstand:mirror:${name}`, lod === 'near' ? 0 : near + 1, lod === 'near' ? near : Math.ceil((fine ? 600 : 2400) / pitch)));
    }
    group.add(...made);
    engine._standSets = {mirror: made, road: []};
  }

  // Lamps under the stand roofs. On Low and Medium only the side that shows, and their housings only as far as they can be
  // made out.
  const canopy = P._buildCanopyLights;
  P._buildCanopyLights = function (look, group, size) {
    const before = group.children.length;
    canopy.call(this, look, group, size);
    const {pitch} = this._grandstandModel, reach = Math.ceil(900 / pitch);
    for (const mesh of group.children.slice(before)) {
      const boxes = this.graphicsMode !== 'high' && mesh.material.isMeshLambertMaterial, keep = boxes ? Math.min(reach, Math.ceil(300 / pitch)) : reach;
      if (boxes) {
        // Seen from the road below, a housing is its bottom and the side toward the track.
        const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, at = [], up = [];
        for (let i = 0; i < p.count; i++) if (n.getY(i) < -.5 || n.getX(i) < -.5) { at.push(p.getX(i), p.getY(i), p.getZ(i)); up.push(n.getX(i), n.getY(i), n.getZ(i)); }
        mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
        mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
        const m = mesh.instanceMatrix, from = (reach - keep) * 2 * 16;
        m.array.copyWithin(0, from, from + (2 * keep + 1) * 2 * 16);
        mesh.count = (2 * keep + 1) * 2;
      }
      run(mesh, pitch, keep);
    }
  };

  // ── The shared cars ─────────────────────────────────────
  // What a point of the car is made of: its own color, and whose paint goes over it.
  function toneOf(engine, kind, y, up, out) {
    const M = engine.M;
    if (kind === 'paint') { const k = .56 + .10 * clamp((y - .15) / .9, 0, 1); out.push(k, k, k); return PAINT; }
    if (kind === 'spoiler') { out.push(1, 1, 1); return SPOILER; }
    if (kind === 'accent' || kind === 'stripes') { out.push(1, 1, 1); return kind === 'accent' ? ACCENT : STRIPES; }
    if (kind.startsWith('rim ')) { const k = +kind.slice(4); out.push(k, k, k); return RIM; }
    if (kind.startsWith('wheel ')) { out.push(...kind.split(' ').slice(1).map(Number)); return 0; }
    const c = M[kind].color;
    if (kind === 'glass') {
      const k = clamp(.7 * clamp((y - .86) / .42, 0, 1) + .3 * clamp(up, 0, 1), 0, 1);
      out.push(c.r * (.6 + .3 * k), c.g * (.75 + .25 * k), c.b * (.8 + .2 * k));
    } else out.push(c.r, c.g, c.b);
    return 0;
  }

  // What a part is made of, for its shine.
  const STUFF = {paint: 1, glass: 2, metal: 3};
  function geometryOf(position, normal, color, dye, stuff, index) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('dye', new THREE.Float32BufferAttribute(dye, 1));
    if (stuff) g.setAttribute('stuff', new THREE.Float32BufferAttribute(stuff, 1));
    g.setIndex(index);
    return g;
  }

  // The whole car, without its wheels, which turn on their own this close.
  function nearCar(engine, {G, carModel}, file) {
    // A car thrown about in a High crash shows its underside.
    const high = engine.graphicsMode === 'high', seen = !high && globalThis.SC_SEEN?.cars[file] || {}, blade = i => carModel.spoiler.some(([a, b]) => i >= a && i < b);
    const list = [...Object.entries(G.parts), ...G.racingStripes ? [['stripes', G.racingStripes]] : []];
    const position = [], normal = [], color = [], dye = [], stuff = [], index = [];
    // The spoiler, part of the trim, is colored on its own: a playoff car has a green one.
    const cuts = list.flatMap(([kind, part]) => kind === 'trim' && carModel.spoiler ? [[kind, part, i => !blade(i), 'trim'], ['spoiler', part, blade, 'trim']] : [[kind, part, null, kind]]);
    for (const [kind, part, keep, mask] of cuts) {
      const g = trim(part.clone(), seen[mask], keep), p = g.attributes.position, n = g.attributes.normal, base = dye.length;
      for (let i = 0; i < p.count; i++) {
        position.push(p.getX(i), p.getY(i), p.getZ(i));
        normal.push(n.getX(i), n.getY(i), n.getZ(i));
        dye.push(toneOf(engine, kind, p.getY(i), n.getY(i), color));
        stuff.push(STUFF[kind] || 0);
      }
      for (const i of g.index.array) index.push(base + i);
    }
    return geometryOf(Float32Array.from(position), Float32Array.from(normal), color, dye, high && stuff, index);
  }

  function farCar(engine, {kinds, position, normal, kind, index}) {
    const color = [], dye = kind.map((k, i) => toneOf(engine, kinds[k], position[i * 3 + 1] / 1000, normal[i * 3 + 1] / 127, color));
    return geometryOf(Float32Array.from(position, v => v / 1000), Float32Array.from(normal, v => v / 127), color, dye, engine.graphicsMode === 'high' && kind.map(k => STUFF[kinds[k]] || 0), index);
  }

  function fieldMaterial(engine) {
    const shiny = engine.graphicsMode === 'high', material = new THREE[shiny ? 'MeshPhongMaterial' : 'MeshLambertMaterial']({vertexColors: true, side: THREE.DoubleSide});
    material.userData.linear = true;
    if (shiny) engine._polish(material, 1, 1);
    const polish = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      polish.call(material, shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float dye;\nattribute vec3 paintTone;\nattribute vec3 accentTone;\nattribute vec4 stripeTone;\nattribute vec3 rimTone;\nattribute vec3 spoilerTone;\nvoid main() {')
        .replace('#include <color_vertex>', `#include <color_vertex>
  if ( dye > 4.5 ) vColor.rgb *= spoilerTone; else if ( dye > 3.5 ) vColor.rgb *= rimTone; else if ( dye > 2.5 ) vColor.rgb *= stripeTone.rgb; else if ( dye > 1.5 ) vColor.rgb *= accentTone; else if ( dye > 0.5 ) vColor.rgb *= paintTone;`)
        // A green spoiler keeps some light of its own, like the player's (js/preview/cars.js), so it reads against the sun.
        .replace('#include <lights_lambert_vertex>', '#include <lights_lambert_vertex>\n  if ( dye > 4.5 && spoilerTone.g > 0.2 ) { vLightFront += 1.26; vLightBack += 1.26; }')
        // A car with no stripes folds them away to nothing.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  if ( stripeTone.a < 0.5 && dye > 1.5 && dye < 3.5 && ( dye > 2.5 || accentTone.r < 0.0 ) ) transformed = vec3( 0.0, 0.4, 0.0 );');
    };
    if (shiny) shine(engine, material);
    material.customProgramCacheKey = () => shiny ? 'race field shine' : 'race field';
    return material;
  }

  // The paint, the glass and the metal of the shared cars each mirror and gleam as they do on a car of its own.
  function shine(engine, material) {
    const dyed = material.onBeforeCompile, {carShine, M, player} = engine, paint = player.mesh.children.find(m => m.name === 'paint').material;
    const number = n => n.toFixed(5), of = list => `vec${list.length}(${list.map(number).join()})`, gleam = m => of([...m.specular.toArray(), m.shininess]);
    material.onBeforeCompile = (shader, renderer) => {
      dyed.call(material, shader, renderer);
      const OWN = 'varying vec3 vShine;\nvarying vec4 vGleam;\nvarying float vOwnLight;\n';
      shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute float stuff;\n${OWN}void main() {
  vShine = vec3( 0.0 ); vGleam = vec4( vec3( 0.0 ), 1.0 ); vOwnLight = dye > 4.5 && spoilerTone.g > 0.2 ? 0.4 : 0.0;
  if ( stuff > 2.5 ) { vShine = ${of(carShine.metal)}; vGleam = ${gleam(M.metal)}; } else if ( stuff > 1.5 ) { vShine = ${of(carShine.glass)}; vGleam = ${gleam(M.glass)}; } else if ( stuff > 0.5 ) { vShine = ${of(carShine.paint)}; vGleam = ${gleam(paint)}; }`);
      const [head, body] = shader.fragmentShader.split('void main() {');
      shader.fragmentShader = `${head}${OWN}void main() {${body.replace(/\breflectivity\b/g, 'vShine.x').replace(/\bpolishBlur\b/g, 'vShine.y').replace(/\bpolishFresnel\b/g, 'vShine.z')
        .replace('#include <specularmap_fragment>', 'float specularStrength = step( 0.01, vShine.x );').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vOwnLight;')
        .replace('#include <lights_phong_fragment>', 'BlinnPhongMaterial material = BlinnPhongMaterial( diffuseColor.rgb, vGleam.rgb, vGleam.a, specularStrength );')}`;
    };
  }

  // The three numbers of a car in one piece: they share one picture.
  function numbers({G}) {
    const parts = [G.decalRoof, ...G.doors], position = [], normal = [], uv = [], index = [];
    for (const g of parts) {
      const base = position.length / 3;
      position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
      for (const i of g.index.array) index.push(base + i);
    }
    const out = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) out.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    out.setIndex(index);
    return out;
  }

  const fileOf = body => Object.keys(SC_PREVIEW_CARS).find(k => SC_PREVIEW_CARS[k] === body.carModel);
  const batch = P._batchRunningGear;
  P._batchRunningGear = function () {
    batch.call(this);
    const bodies = [...new Set(this.cars.map(c => c.body))].filter(Boolean);
    if (!this.preview) for (const {G: {hoodLogo: g}} of bodies) {
      // Logos lie on the outside of the car, so one side is enough: every triangle faces away from the car's middle.
      const index = [...g.index.array], corner = i => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i);
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = index.slice(i, i + 3).map(corner), out = a.clone().add(b).add(c).divideScalar(3);
        out.y -= .3;
        if (b.sub(a).cross(c.sub(a)).dot(out) < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      }
      g.setIndex(index);
      for (const car of this.cars) for (const m of car.mesh.children) if (m.geometry === g) m.material.side = THREE.FrontSide;
    }
    const files = new Map(bodies.map(b => [b, fileOf(b)]));
    if (!bodies.length || bodies.some(b => !globalThis.SC_FAR_CARS?.[files.get(b)]) || !this.carModel?.preview || this.preview) return;
    const high = this.graphicsMode === 'high', sizes = SIZES[high ? 'high' : 'light'], marked = MARKS[high ? 'high' : 'light'];
    const field = this.cars.filter(c => c !== this.player && c !== this.player2), material = fieldMaterial(this), marks = new Map(bodies.map(b => [b, numbers(b)])), white = new THREE.Color(1, 1, 1);
    for (const car of field) {
      const named = name => car.mesh.children.find(m => m.name === name), accent = named('accent'), stripes = named('Racing stripes'), roof = named('Roof number'), logo = named('Primary hood sponsor');
      const tone = c => [c.r, c.g, c.b], plain = accent && !accent.visible;
      car._livery = {paint: tone(named('paint').material.color), accent: plain ? [-1, 0, 0] : tone(accent?.material.color || white), stripes: [...tone(stripes?.material.color || white), stripes?.visible && stripes ? 1 : 0], rim: tone(rimFar(car.rims)), spoiler: tone((named('spoiler') || named('trim')).material.color)};
      // Only its number, its logo and a teammate's or rival's band are still the car's own.
      const keep = [];
      for (const m of [...car.mesh.children]) {
        if (m === roof) { m.geometry = marks.get(car.body); keep.push(m); continue; }
        if (m === logo || m.geometry === car.body.G.teamBand) { keep.push(m); continue; }
        car.mesh.remove(m);
      }
      car._marks = keep.filter(m => m.visible);
      car._spin = 0;
    }
    const level = (geometry, name, room) => {
      const mesh = new THREE.InstancedMesh(geometry, material, room);
      mesh.name = `field:cars ${name}`;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const tones = [['paintTone', 3], ['accentTone', 3], ['stripeTone', 4], ['rimTone', 3], ['spoilerTone', 3]].map(([name, size]) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(room * size), size);
        a.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, a);
        return a;
      });
      return {mesh, tones, count: 0};
    };
    // Each model has room for the cars that wear it, and the last level for all of them.
    const levels = [], last = level(farCar(this, SC_FAR_CARS[files.get(bodies[0])].at(-1)), 'far', Math.max(1, field.length));
    for (const body of bodies) {
      const file = files.get(body), wearing = field.filter(c => c.body === body);
      if (!wearing.length) continue;
      const own = [nearCar(this, body, file), ...SC_FAR_CARS[file].slice(0, -1).map(data => farCar(this, data))].map((geometry, i) => level(geometry, `${file} ${i}`, wearing.length));
      levels.push(...own);
      for (const car of wearing) car._levels = [...own, last];
    }
    levels.push(last);
    // Shadows: a light copy of every car near enough, drawn only into the shadow picture.
    const casters = high ? bodies.map(body => {
      const wearing = this.cars.filter(c => c.body === body), shape = wearing[0]._levels?.[1].mesh.geometry || farCar(this, SC_FAR_CARS[files.get(body)][0]);
      const mesh = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({side: THREE.DoubleSide}), wearing.length);
      Object.assign(mesh, {name: `field:shadow ${files.get(body)}`, castShadow: true, frustumCulled: false, visible: false});
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return {mesh, wearing};
    }) : [];
    if (casters.length) {
      const map = this.renderer.shadowMap, draw = map.render;
      map.render = function (...args) {
        for (const {mesh} of casters) mesh.visible = true;
        try { draw.apply(this, args); } finally { for (const {mesh} of casters) mesh.visible = false; }
      };
    }
    const group = this.scene.getObjectByName('field:wheels').parent, wheels = this.scene.getObjectByName('field:wheels'), shadows = this.scene.getObjectByName('field:contact-shadows');
    group.add(...levels.map(l => l.mesh), ...casters.map(c => c.mesh));
    if (high) { wheels.castShadow = false; for (const car of this.cars) for (const m of car.mesh.children) m.castShadow = false; }
    this._field = {levels, field};

    const view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 3.5), spot = new THREE.Matrix4(), hub = new THREE.Matrix4(), turn = new THREE.Matrix4(), half = new THREE.Matrix4().makeRotationY(Math.PI), size = new THREE.Vector2();
    this.scene.onBeforeRender = (renderer, scene, camera) => {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const inMirror = camera === this.mirrorCam, plain = inMirror || !high && camera.parent === this.shineCamera;
      if (this._standSets) { for (const m of this._standSets.mirror) m.visible = plain; for (const m of this._standSets.road) m.visible = !plain; }
      const eye = camera.matrixWorld.elements, tall = inMirror ? this.mirrorRTSize?.h || 100 : high ? renderer.getDrawingBufferSize(size).y : renderer.getSize(size).y, reach = camera.projectionMatrix.elements[5] * tall / 2;
      let wheel = 0, shadow = 0;
      // Where a car is, measured from the camera: far down the track, a point measured from the start is a few millimeters
      // off, and badges sink into the paint.
      const from = ({matrixWorld}) => { spot.copy(matrixWorld).elements[14] -= eye[14]; return spot; }, place = mesh => { mesh.position.z = eye[14]; mesh.updateMatrixWorld(); };
      for (const level of levels) level.count = 0;
      for (const car of this.cars) {
        const p = car.mesh.position;
        ball.center.copy(p);
        const there = car.mesh.visible && frustum.intersectsSphere(ball);
        if (!car._livery) {
          if (!there) continue;
          for (const w of car.wheels) { wheels.setRim(wheel, car.rims); wheels.setMatrixAt(wheel++, w.matrixWorld); }
        } else {
          const big = there ? reach / Math.max(1, Math.hypot(p.x - eye[12], p.y - eye[13], p.z - eye[14])) : 0;
          for (const m of car._marks) m.visible = big >= marked;
          if (!there) continue;
          const pick = big >= sizes[0] ? 0 : big >= sizes[1] ? 1 : big >= sizes[2] ? 2 : 3, level = car._levels[pick], at = level.count++, {paint, accent, stripes, rim, spoiler} = car._livery;
          level.mesh.setMatrixAt(at, from(car.mesh));
          level.tones[0].array.set(paint, at * 3);
          level.tones[1].array.set(accent, at * 3);
          level.tones[2].array.set(stripes, at * 4);
          level.tones[3].array.set(rim, at * 3);
          level.tones[4].array.set(spoiler, at * 3);
          if (!pick) this.carModel.wheelPositions.forEach(([x, y, z], i) => {
            hub.makeTranslation(x, y, z).premultiply(car.mesh.matrixWorld).multiply(turn.makeRotationX(car._spin));
            if (x < 0) hub.multiply(half);
            // A blown tire sits flat.
            if (car.wheels[i]) hub.scale(car.wheels[i].scale);
            wheels.setRim(wheel, car.rims);
            wheels.setMatrixAt(wheel++, hub);
          });
        }
        spot.makeRotationY(car.mesh.rotation.y);
        spot.setPosition(p.x, 0, p.z);
        shadows.setMatrixAt(shadow++, spot);
      }
      for (const {mesh, tones, count} of levels) {
        mesh.count = count;
        mesh.visible = count > 0;
        if (count) { place(mesh); mesh.instanceMatrix.needsUpdate = true; for (const a of tones) a.needsUpdate = true; }
      }
      if (renderer.shadowMap.autoUpdate) for (const {mesh, wearing} of casters) {
        mesh.count = 0;
        place(mesh);
        for (const car of wearing) if (car.mesh.visible && Math.abs(car.mesh.position.z - eye[14] - 40) < 90) mesh.setMatrixAt(mesh.count++, from(car.mesh));
        mesh.instanceMatrix.needsUpdate = true;
      }
      wheels.count = wheel;
      wheels.rimsDone();
      shadows.count = shadow;
      wheels.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
      this._previewFollow(camera);
    };
  };

  // What stands in front is drawn first, so little is colored in only to be drawn over.
  const FIRST = [[/^field:(cars|wheels)/, -4], [/^grandstand:.*:crowd/, -3], [/^grandstand:.*:seats/, -2], [/^grandstand:/, -1]], shared = P._batchRunningGear;
  P._batchRunningGear = function () {
    shared.call(this);
    if (!this.preview) this.scene.traverse(o => { const first = FIRST.find(([name]) => name.test(o.name)); if (first) o.renderOrder = first[1]; });
  };

  // Wheels are only turned where they can be seen turning.
  const animate = P._animateCars;
  P._animateCars = function (dt) {
    if (!this._field) return animate.call(this, dt);
    for (const car of this.cars) {
      const roll = car.speed * dt / R3D.WHEEL_R;
      if (car._livery) car._spin = (car._spin - roll) % (Math.PI * 2);
      else for (const w of car.wheels || []) w.rotation.x -= roll;
    }
  };
})();
