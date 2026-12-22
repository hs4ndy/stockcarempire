// The preview's own cars: a Grassroots ARCA-style car, a Challenger O'Reilly-style car and a Premier Next Gen car.
// They come from assets/preview/cars/<series>.js and replace the game's bodies only on preview pages.
(() => {
  const P = Race3DEngine.prototype, gameMakeCar = P._makeCar;
  // The race engine still names the game's models when it starts; the preview cars take over right after.
  for (const name of ['SC_STOCK_CAR_MODEL', 'SC_LEGACY_STOCK_CAR_MODEL']) if (!(name in globalThis)) globalThis[name] = null;
  const seriesOf = engine => engine.isGrassroots ? 'grassroots' : engine.isPremier ? 'premier' : 'challenger';
  // The series' own car, or whichever preview car is here if a page asks before its file arrives.
  const carFor = engine => { const cars = globalThis.SC_PREVIEW_CARS || {}; return cars[seriesOf(engine)] || Object.values(cars)[0]; };

  const decode = data => {
    const geometry = new THREE.BufferGeometry();
    for (const key of ['position', 'normal', 'color', 'uv']) if (data[key]) geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], key === 'uv' ? 2 : 3));
    geometry.setIndex(data.index);
    if (!data.normal) geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  };

  P._initGeometries = function () {
    const car = carFor(this);
    this.carModel = car;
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
    this.G = {
      parts, wheel: decode(car.wheel), doors: car.doors.map(decode),
      decalRoof: decode(car.roofDecal), teamBand: decode(car.teamBand), hoodLogo: decode(car.hoodLogo),
    };
    this.G.decalDoor = this.G.doors[0];
    if (car.stripes) this.G.racingStripes = decode(car.stripes);
    this.M = {
      trim: new THREE.MeshLambertMaterial({color: 0x191d23, side: THREE.DoubleSide}),
      glass: new THREE.MeshPhongMaterial({color: 0x3c5568, vertexColors: true, shininess: 80, specular: 0x5a6670, side: THREE.DoubleSide}),
      metal: new THREE.MeshPhongMaterial({color: 0x8d989e, shininess: 48, side: THREE.DoubleSide}),
      headlight: new THREE.MeshBasicMaterial({color: 0xe5ece3, side: THREE.DoubleSide}),
      taillight: new THREE.MeshBasicMaterial({color: 0x9c1223, side: THREE.DoubleSide}),
      wheel: new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide}),
    };
  };

  P._makeCar = function (x, z, options) {
    const made = gameMakeCar.call(this, x, z, options), group = made.mesh;
    if (!this.carModel?.preview) return made;
    // The preview cars are built at their real size, numbers already shaped to each door.
    group.scale.set(1, 1, 1);
    let side = 0;
    for (const m of group.children) if (m.name === 'Door number') { m.geometry = this.G.doors[side++]; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); }
    // One wheel serves all four corners; on the left side it turns round so its face looks out.
    for (const wheel of made.wheels) if (wheel.position.x < 0) wheel.rotation.y = Math.PI;
    // The race sun's shadow map is far too coarse to shade a car's own paint: it only drew stripes on it.
    // The cars still cast their shadows on the track.
    group.traverse(m => { if (m.isMesh) m.receiveShadow = false; });
    // Stripes, numbers and logos sit just off the paint. The game also pulls them toward the camera by how steeply they
    // are seen, which let the ones on the back deck show through the spoiler; here the pull is small and always the same.
    group.traverse(m => { if (m.isMesh && m.material.polygonOffset) Object.assign(m.material, {polygonOffsetFactor: 0, polygonOffsetUnits: m.name === 'Primary hood sponsor' ? -12 : -8}); });
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    made.wallHalfX = (box.max.x - box.min.x) / 2;
    made.wallHalfZ = (box.max.z - box.min.z) / 2;
    made.wallBounds = {minX: box.min.x - x, maxX: box.max.x - x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z - z, maxZ: box.max.z - z};
    made.wallHull = this.carModel.hull || made.wallHull;
    return made;
  };
})();
