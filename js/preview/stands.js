// The seats and people fade in as you come up to them. The game swaps a whole stand at once, 60 to 78 m of it, from the
// plain one to the one with benches and people. Here both are drawn for a short way and one dissolves into the other,
// dot by dot. On Max the full stands go four times as far.
(() => {
  const P = Race3DEngine.prototype;
  // How far, in stands, the benches and the people go, and over how many meters they fade.
  const REACH = {
    max: pitch => ({seats: [Math.ceil(1200 / pitch), 330], crowd: [Math.ceil(1200 / pitch), 330], fine: [Math.ceil(1800 / pitch), 400]}),
    high: pitch => ({seats: [Math.floor(300 / pitch), 95], crowd: [Math.floor(300 / pitch), 95], fine: [Math.ceil(960 / pitch), 200]}),
    light: () => ({seats: [2, 58], crowd: [4, 90]}),
  };
  // The chase camera sits this far behind the car the stands are placed around.
  const BEHIND = 22;

  // Several parts as one, each with its color on its points. Fewer draws keep Low and Medium as quick as they were.
  function asOne(meshes) {
    const position = [], normal = [], color = [], index = [];
    for (const {geometry: g, material} of meshes) {
      const at = position.length / 3, tone = material.color.clone().convertSRGBToLinear();
      for (const v of g.attributes.position.array) position.push(v);
      for (const v of g.attributes.normal.array) normal.push(v);
      for (let i = 0; i < g.attributes.position.count; i++) color.push(tone.r, tone.g, tone.b);
      for (const i of g.index.array) index.push(at + i);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries({position, normal, color})) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    return {geometry: geometry.setIndex(index), material: new THREE.MeshLambertMaterial({vertexColors: true})};
  }

  // In the plain stand the seats of the upper decks are modeled facing down, so from the track the bare slab showed
  // through as pale patches. Here they face up.
  function turnUp({geometry: {index: {array}, attributes: {normal}}}) {
    for (let i = 0; i < array.length; i += 3) if (normal.getY(array[i]) < 0) [array[i + 1], array[i + 2]] = [array[i + 2], array[i + 1]];
    for (let i = 0; i < normal.count; i++) if (normal.getY(i) < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  }

  const build = P._buildGrandstands;
  P._buildGrandstands = function () {
    build.call(this);
    if (this.preview || !this.renderer) return;
    const group = this.grandstandGroup, model = this._grandstandModel, {pitch} = model, spot = new THREE.Matrix4(), road = [], fades = this._standFades = [];
    const reach = REACH[this.max ? 'max' : this.graphicsMode === 'high' ? 'high' : 'light'](pitch);
    const lay = (from, name, inner, outer, material = from.material) => {
      const places = [];
      for (let k = -outer; k <= outer; k++) if (Math.abs(k) >= inner) places.push(k);
      if (!places.length) return;
      const mesh = new THREE.InstancedMesh(from.geometry, material, places.length * 2);
      places.forEach((k, i) => [-1, 1].forEach((side, j) => mesh.setMatrixAt(i * 2 + j, spot.makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * model.frontX, 0, k * pitch + (side < 0 ? SC_GRANDSTANDS.moduleLength : 0)))));
      mesh.name = name;
      road.push(sceneryRun(mesh, pitch, outer, inner));
    };
    // The part of a run that fades. seen: 'near' goes away with distance, 'far' comes in.
    const fade = (from, name, inner, outer, seen, start, end) => {
      const material = from.material.clone();
      fades.push({material, seen, start, end});
      lay(from, name + ':fade', inner, outer, material);
    };
    const near = Object.fromEntries(group.children.filter(m => m.name.startsWith('grandstand:near:')).map(m => [m.name.split(':')[2], m.geometry]));
    const edge = ([stands, width]) => { const end = stands * pitch, start = end - width; return {stands, start, end, whole: Math.max(-1, Math.floor((start - BEHIND) / pitch) - 1)}; };
    // Steel, trim and glass have the same shape near and far, so one run of them does for both.
    const same = ['steel', 'trim', 'glass'].filter(part => model.parts[part] && model.parts[part].index.length === model.distantParts[part]?.index.length);
    const together = {near: [], far: []}, fadeOf = (mesh, lod, part, ...rest) => reach.fine || part === 'crowd' ? fade(mesh, mesh.name, ...rest) : together[lod].push([mesh, rest]);
    for (const mesh of [...group.children]) {
      const [, lod, part] = mesh.name.split(':');
      if (lod === 'mirror') continue;
      if (lod === 'near' && same.includes(part)) { group.remove(mesh); mesh.dispose(); continue; }
      const {stands, start, end, whole} = edge(reach[part === 'crowd' ? 'crowd' : 'seats']), m = mesh.instanceMatrix.array;
      if (lod === 'far' && part === 'seats') turnUp(mesh);
      if (lod === 'near') {
        lay(mesh, mesh.name, 0, whole);
        fadeOf(mesh, lod, part, whole + 1, stands, 'near', start, end);
      } else {
        let outer = 0;
        for (let i = 14; i < m.length; i += 32) outer = Math.max(outer, Math.round(Math.abs(m[i] - (i % 32 === 14 ? SC_GRANDSTANDS.moduleLength : 0)) / pitch));
        // Posts and rails end sooner than the rest, and fade out as well.
        const fine = (part === 'steel' || part === 'aluminum') && reach.fine && edge(reach.fine);
        const once = same.includes(part);
        if (!once) fadeOf(mesh, lod, part, whole + 1, stands, 'far', start, end);
        lay(once ? {geometry: near[part], material: mesh.material} : mesh, mesh.name, once ? 0 : stands + 1, fine ? fine.whole : outer);
        if (fine) fade(mesh, mesh.name + ':end', fine.whole + 1, fine.stands, 'near', fine.start, fine.end);
      }
      group.remove(mesh);
      mesh.dispose();
    }
    for (const [lod, list] of Object.entries(together)) if (list.length) fade(asOne(list.map(([mesh]) => mesh)), `grandstand:${lod}:seats`, ...list[0][1]);
    group.add(...road);
    if (this._standSets) this._standSets.road = road;
  };

  // The stands' own lights are put into these materials first; the fade goes over whatever is there.
  const environment = P._buildEnvironment;
  P._buildEnvironment = function () {
    environment.call(this);
    for (const {material, seen, start, end} of this._standFades || []) {
      const before = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float standFar;\nvoid main() {')
          .replace('#include <fog_vertex>', '#include <fog_vertex>\nstandFar = - mvPosition.z;');
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying float standFar;\nvoid main() {
  float standGone = smoothstep( ${start.toFixed(1)}, ${end.toFixed(1)}, standFar ), standDot = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) );
  if ( standDot ${seen === 'near' ? '<' : '>='} standGone ) discard;`);
      };
      material.customProgramCacheKey = () => `${key === String(before) ? '' : key} fade ${seen} ${start} ${end}`;
      material.needsUpdate = true;
    }
  };
})();
