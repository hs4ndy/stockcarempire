// The preview's own cars: Grassroots ARCA-style, Challenger O'Reilly-style and Premier Next Gen cars, by maker
// (js/preview/makers.js). They come from assets/preview/cars/ and replace the game's bodies only on preview pages.
(() => {
  const P = Race3DEngine.prototype, gameMakeCar = P._makeCar;
  // The race engine still names the game's models when it starts; the preview cars take over right after.
  for (const name of ['SC_STOCK_CAR_MODEL', 'SC_LEGACY_STOCK_CAR_MODEL']) if (!(name in globalThis)) globalThis[name] = null;
  const seriesOf = engine => engine.isGrassroots ? 'grassroots' : engine.isPremier ? 'premier' : 'challenger';
  // The series' default car, or whichever preview car is here if a page asks before its file arrives.
  const carFor = engine => { const cars = globalThis.SC_PREVIEW_CARS || {}; return cars[seriesOf(engine)] || Object.values(cars).find(c => c.wheel); };

  const decode = data => {
    const geometry = new THREE.BufferGeometry();
    for (const key of ['position', 'normal', 'color', 'uv', 'rim']) if (data[key]) geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], {uv: 2, rim: 1}[key] || 3));
    geometry.setIndex(data.index);
    if (!data.normal) geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  };

  // ── Rims ───────────────────────────────────────────────
  // How each finish looks: its color, how much it mirrors, how blurred, and how strong its highlights are.
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  globalThis.rimStuff = look => {
    const {rims, rimColor, rimFinish} = rimsOf(look), matte = rimFinish === 'matte';
    if (rims === 'polished') return {tone: lin('#7f858b'), shine: [.6, .3, 1]};
    if (rims === 'glossy') return {tone: lin('#08090a'), shine: [.055, .3, 1]};
    return {tone: lin(rimColor), shine: matte ? [0, 5, 0] : [.09, .3, 1]};
  };
  // Seen from far off the rim is one flat color, so what it would mirror is mixed in.
  globalThis.rimFar = ({tone, shine: [mirror]}) => tone.clone().addScalar(mirror * .3);

  // A wheel in one car's own colors, for places that draw each car by itself. The car lets go of it when it leaves.
  function wheelFor(engine, look) {
    const {tone} = rimStuff(look), own = engine.G.wheel.clone(), color = own.attributes.color, mark = own.attributes.rim;
    for (let i = 0; i < color.count; i++) if (mark.getX(i)) color.setXYZ(i, color.getX(i) * tone.r, color.getY(i) * tone.g, color.getZ(i) * tone.b);
    return own;
  }

  // The rim shines and the tire does not. each: every wheel in one draw brings its own rim (rimTone, rimShine).
  // Goes over whatever reflection the place has already given the material.
  globalThis.rimMaterial = (each, shine = [0, 0, 0]) => {
    const material = new THREE.MeshPhongMaterial({vertexColors: true, shininess: 60, specular: 0x4a4e54, side: THREE.DoubleSide});
    material.userData.linear = true;
    // Call again after changing the reflection.
    material.userData.dress = () => {
      const before = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);
        if (!each) shader.uniforms.rimShine = {value: new THREE.Vector3(...shine)};
        shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute float rim;\n${each ? 'attribute vec3 rimTone;\nattribute vec3 rimShine;' : 'uniform vec3 rimShine;'}\nvarying vec3 vRim;\nvoid main() {\n  vRim = rim > 0.5 ? rimShine : vec3( 0.0 );`)
          .replace('#include <color_vertex>', '#include <color_vertex>' + (each ? '\n  if ( rim > 0.5 ) vColor.rgb *= rimTone;' : ''));
        const [head, body] = shader.fragmentShader.split('void main() {');
        // The place's own reflection, with this wheel's figures in it, and none of it on the tire. What a spoke sees
        // below it is darker than any room's picture shows, and that is what gives metal its dark and light sides.
        const own = body.replace(/\breflectivity\b/g, 'vRim.x').replace(/\bpolishBlur\b/g, 'vRim.y').replace('#include <specularmap_fragment>', 'float specularStrength = vRim.z;')
          .replace(/outgoingLight \+= /, 'outgoingLight += vRim.z * ( 0.12 + 0.88 * smoothstep( -0.25, 0.75, normalize( polishBounce ).y ) ) * ')
          // A soft light of its own along each spoke, so black rims keep their shape in a dark room.
          .replace('vec3 polishBounce', 'outgoingLight += vRim.z * ( 0.03 + 0.35 * vRim.x ) * smoothstep( 0.05, 0.5, dot( polishSide, vec3( 0.0, 0.75, 0.65 ) ) );\n  vec3 polishBounce');
        shader.fragmentShader = `${head}varying vec3 vRim;\nvoid main() {${own}`;
      };
      material.customProgramCacheKey = () => `${key} rims ${each}`;
      material.needsUpdate = true;
    };
    return material;
  };
  // Room for each wheel's rim in a mesh that draws many.
  globalThis.rimSlots = mesh => {
    const slots = ['rimTone', 'rimShine'].map(name => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute(name, a);
      return a;
    });
    mesh.setRim = (i, {tone, shine}) => { tone.toArray(slots[0].array, i * 3); slots[1].array.set(shine, i * 3); };
    mesh.rimsDone = () => { for (const a of slots) a.needsUpdate = true; };
  };

  // In a race every wheel is one draw.
  const batch = P._batchRunningGear;
  P._batchRunningGear = function () {
    batch.call(this);
    if (!this.carModel?.preview) return;
    const wheels = this.scene.getObjectByName('field:wheels'), shadows = this.scene.getObjectByName('field:contact-shadows');
    wheels.material = this.M.rims = rimMaterial(true);
    rimSlots(wheels);
    const view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 3.5), spot = new THREE.Matrix4();
    this.scene.onBeforeRender = (_renderer, _scene, camera) => {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      let wheel = 0, shadow = 0;
      for (const car of this.cars) {
        const p = car.mesh.position;
        ball.center.copy(p);
        if (!car.mesh.visible || !frustum.intersectsSphere(ball)) continue;
        for (const w of car.wheels) { wheels.setRim(wheel, car.rims); wheels.setMatrixAt(wheel++, w.matrixWorld); }
        spot.makeRotationY(car.mesh.rotation.y);
        spot.setPosition(p.x, 0, p.z);
        shadows.setMatrixAt(shadow++, spot);
      }
      wheels.count = wheel;
      shadows.count = shadow;
      wheels.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
      wheels.rimsDone();
    };
  };

  // One body, ready to draw: its model and its shapes. Every car of a series rolls on the same wheel.
  function bodyOf(car, wheel) {
    const parts = Object.fromEntries(Object.entries(car.parts).map(([name, data]) => [name, decode(data)]));
    // Glass: the game's tint at the sill, picking up the sky toward the roof.
    const glass = parts.glass, tint = [];
    for (let i = 0; i < glass.attributes.position.count; i++) {
      const up = clamp((glass.attributes.position.getY(i) - .86) / .42, 0, 1), flat = clamp(glass.attributes.normal.getY(i), 0, 1);
      const k = clamp(.7 * up + .3 * flat, 0, 1);
      tint.push(.6 + .3 * k, .75 + .25 * k, .8 + .2 * k);
    }
    glass.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    // Paint keeps bright liveries from clipping under the arcade lighting.
    const paint = parts.paint, reflectance = new Float32Array(paint.attributes.position.count * 3);
    for (let i = 0; i < paint.attributes.position.count; i++) reflectance.fill(.56 + .10 * clamp((paint.attributes.position.getY(i) - .15) / .9, 0, 1), i * 3, i * 3 + 3);
    paint.setAttribute('color', new THREE.BufferAttribute(reflectance, 3));
    const G = {
      parts, wheel, doors: car.doors.map(decode),
      decalRoof: decode(car.roofDecal), teamBand: decode(car.teamBand), hoodLogo: decode(car.hoodLogo),
    };
    // The spoiler is part of the black trim. On a playoff car it is drawn on its own, in green.
    if (car.spoiler) {
      const {trim} = parts, on = i => car.spoiler.some(([a, b]) => i >= a && i < b), cut = want => {
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(trim.attributes)) g.setAttribute(name, a);
        return g.setIndex([...trim.index.array].filter((_, i) => on(i) === want));
      };
      G.playoff = {trim: cut(false), spoiler: cut(true)};
    }
    G.decalDoor = G.doors[0];
    if (car.stripes) G.racingStripes = decode(car.stripes);
    return {carModel: car, G};
  }

  // The body a maker's car has on this engine, made the first time one is needed.
  function bodyFor(engine, maker) {
    const {file} = makerCar(seriesOf(engine), maker), car = globalThis.SC_PREVIEW_CARS?.[file];
    if (!car || car === engine.carModel) return engine.bodies.main;
    return engine.bodies[file] ||= bodyOf(car, engine.G.wheel);
  }

  P._initGeometries = function () {
    const car = carFor(this), main = bodyOf(car, decode(car.wheel));
    Object.assign(this, main);
    this.bodies = {main};
    this.M = {
      trim: new THREE.MeshLambertMaterial({color: 0x191d23, side: THREE.DoubleSide}),
      spoiler: new THREE.MeshLambertMaterial({color: 0x17b34e, emissive: 0x17b34e, emissiveIntensity: .4, side: THREE.DoubleSide}),
      glass: new THREE.MeshPhongMaterial({color: 0x3c5568, vertexColors: true, shininess: 80, specular: 0x5a6670, side: THREE.DoubleSide}),
      metal: new THREE.MeshPhongMaterial({color: 0x8d989e, shininess: 48, side: THREE.DoubleSide}),
      // Race cars have no lamps, only pictures of them: they take the light round them like the rest of the car and never shine.
      headlight: new THREE.MeshLambertMaterial({color: 0xe5ece3, side: THREE.DoubleSide}),
      taillight: new THREE.MeshLambertMaterial({color: 0x9c1223, side: THREE.DoubleSide}),
      wheel: new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide}),
    };
  };

  P._makeCar = function (x, z, options) {
    if (!this.carModel?.preview) return gameMakeCar.call(this, x, z, options);
    const {appearance, isPlayer, isTeammate, entrantId, teamName, label, number} = options, series = seriesOf(this);
    const {maker, edge} = makerCar(series, makerOf(appearance) || (isPlayer || isTeammate ? null : rivalMaker(teamName || entrantId || label || number, series)));
    const body = bodyFor(this, maker), {main} = this.bodies;
    // The game builds a car from the engine's one body, so the engine wears this car's while it is made.
    Object.assign(this, body);
    let made;
    try { made = gameMakeCar.call(this, x, z, options); } finally { Object.assign(this, main); }
    const group = made.mesh;
    Object.assign(made, {body, maker, edge});
    // The preview cars are built at their real size, numbers already shaped to each door.
    group.scale.set(1, 1, 1);
    let side = 0;
    for (const m of group.children) if (m.name === 'Door number') { m.geometry = body.G.doors[side++]; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); }
    // One wheel serves all four corners; on the left side it turns round so its face looks out.
    for (const wheel of made.wheels) if (wheel.position.x < 0) wheel.rotation.y = Math.PI;
    // Green for the playoffs: a race knows who is in them, and anywhere else the car's look says so (playoff).
    if (body.G.playoff && (appearance?.playoff || this.config?.playoffs?.has(isPlayer ? 'player' : entrantId))) {
      const trim = group.children.find(m => m.name === 'trim');
      // The shop and the stages turn this engine's colors to linear light; its own glow follows.
      this.M.spoiler.emissive.copy(this.M.spoiler.color);
      if (this.preview) this.M.spoiler.emissiveIntensity = .18;
      trim.geometry = body.G.playoff.trim;
      const blade = new THREE.Mesh(body.G.playoff.spoiler, this.M.spoiler);
      blade.name = 'spoiler';
      blade.castShadow = trim.castShadow;
      group.add(blade);
      made.inPlayoffs = true;
    }
    made.rims = rimStuff(options.appearance);
    // Away from a race each car is drawn by itself, wheels and all.
    if (this.preview) {
      const geometry = wheelFor(this, options.appearance), material = rimMaterial(false, made.rims.shine);
      material.reflectivity = made.rims.shine[0];
      material.userData.dress();
      for (const wheel of made.wheels) Object.assign(wheel, {geometry, material});
    }
    // The race sun's shadow map is far too coarse to shade a car's own paint: it only drew stripes on it.
    // The cars still cast their shadows on the track.
    group.traverse(m => { if (m.isMesh) m.receiveShadow = false; });
    // Stripes, numbers and logos sit just off the paint. The game also pulls them toward the camera by how steeply they
    // are seen, which let the ones on the back deck show through the spoiler; here the pull is small and always the same.
    group.traverse(m => { if (m.isMesh && m.material.polygonOffset) Object.assign(m.material, {polygonOffsetFactor: 0, polygonOffsetUnits: m.name === 'Primary hood sponsor' ? -12 : -8}); });
    // A car in a race is measured once it has its size on the track (js/preview/track.js).
    if (this.preview || !this.config) this._measureCar(made, x, z);
    made.wallHull = body.carModel.hull || made.wallHull;
    return made;
  };

  // How much room the car takes up, for the walls.
  P._measureCar = (made, x, z) => {
    made.mesh.updateMatrixWorld(true);
    const {min, max} = new THREE.Box3().setFromObject(made.mesh);
    made.wallHalfX = (max.x - min.x) / 2;
    made.wallHalfZ = (max.z - min.z) / 2;
    made.wallBounds = {minX: min.x - x, maxX: max.x - x, minY: min.y, maxY: max.y, minZ: min.z - z, maxZ: max.z - z};
  };
})();
