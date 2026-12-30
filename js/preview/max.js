// Max graphics for the race: a picture in full light range that is finished in steps, a real sky, real air, sun rays and
// glow. Loaded only once Max has been picked; every change here asks for engine.max first, so the other settings are left
// as they are. The game's engine knows Max as High.
//   engine.max      true in a Max race
//   engine.air      the sun, the sky and the colors of the air at this time of day (AIR)
// The picture: the scene in linear light (16 bits a color, smooth edges) -> glow -> sun rays -> ACES -> the screen.
(() => {
  const P = Race3DEngine.prototype;
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  const glsl = v => v.isColor ? `vec3(${[v.r, v.g, v.b].map(n => n.toFixed(6)).join()})` : v.isVector3 ? `vec3(${v.toArray().map(n => n.toFixed(6)).join()})` : v.toFixed(7);
  // photo: how bright the picture's lightest cloud is, where its sun is across it, and a tint. sun: where the light comes
  // from, how bright and how wide its disc is. far: the color the distance turns to, glow: the same toward the sun.
  // fill: the light from the sky and from the ground. sheen: how much a low look along the road shines.
  // mirror: how much brighter the mirror is.
  // high: the color the top of the sky turns to, and how high up that is done. stars: how bright. beam: the track lights'.
  // blue: Rayleigh scattering, how fast the air takes blue, green and red light, times what real air does over this short
  // a distance. dust: the same for every color. haze: the thin layer over the track, its height and its color.
  const AIR = {
    midday: {photo: {top: 5.6, sun: .595, tint: '#ffffff', deep: 1.35}, sun: {dir: [.32, .75, .58], disc: 90, wide: .0085, tone: '#fff4e2'}, far: ['#a9c3dc', 1], glow: ['#fff3dc', .25, 6], blue: 22, dust: 1.1e-4,
      haze: {thick: .0011, high: 5, tone: ['#dfe7ec', .75]}, rays: 0, bloom: .05, exposure: .72, fill: ['#dbe8ff', '#8a8c78', 1.55], sheen: .10},
    sunset: {photo: {top: 2.5, sun: .6047, tint: '#ffdcc4', deep: 1.7}, sun: {dir: [-.055, .098, .99], disc: 16, wide: .011, tone: '#ffa050'}, far: ['#a07c80', .3], glow: ['#ff9a48', .22, 12], blue: 10, dust: 1.2e-4,
      haze: {thick: .0009, high: 6, tone: ['#d99468', .34]}, rays: .16, bloom: .03, exposure: .64, mirror: 2.4, fill: ['#b7b3d6', '#8a6a58', 1.5], sheen: .22},
    dusk: {photo: {top: .5, sun: .6062, tint: '#f0d0c4', deep: 1.55, high: ['#4a72a8', .42]}, sun: {dir: [-.12, .1, .985], disc: 0, wide: .01, tone: '#ff9a70'}, far: ['#4a5878', .16], glow: ['#ff8a4c', .24, 14], blue: 7, dust: 1.5e-4,
      haze: {thick: .0013, high: 7, tone: ['#515c88', .13]}, rays: 0, bloom: .07, exposure: .74, fill: ['#5f78b8', '#26262e', .42], sheen: .16, stars: .35, beam: 1},
    night: {photo: {top: .42, sun: .622, tint: '#9fb4e6', deep: 1.1, high: ['#5a6fa8', .6]}, sun: {dir: [.05, .3, .95], disc: 0, wide: .01, tone: '#9fb4dc'}, far: ['#1a2233', .9], glow: ['#3a4a66', .3, 4], blue: 6, dust: 2.1e-4,
      haze: {thick: .0022, high: 8, tone: ['#59627a', .20]}, rays: 0, bloom: .08, exposure: .74, fill: ['#4a5c80', '#1c1d22', .32], sheen: .08, stars: 1, beam: 1.15},
  };
  const RAYLEIGH = new THREE.Vector3(5.8e-6, 13.5e-6, 33.1e-6);
  // Max never draws fewer pixels than the screen has. A screen with room to spare gets up to twice as many across, for
  // smoother edges, up to this many in all.
  const PIXELS = 6e6;

  // ── The skies ──────────────────────────────────────────
  const photos = {};
  const loadSkies = window.loadMaxSkies = () => Promise.all(Object.keys(AIR).map(name => photos[name] ? null : new Promise(done => {
    const image = new Image();
    image.onload = () => { photos[name] = image; done(); };
    // Without its photo a sky is the plain one of the other settings.
    image.onerror = () => done();
    image.src = `assets/preview/race/sky-${name}.webp`;
  })));

  // ── Turning it on ──────────────────────────────────────
  const init = P._init;
  P._init = function () {
    if (this.config?.graphicsMode !== 'max') return init.call(this);
    this.max = !this.preview;
    this.config = {...this.config, graphicsMode: 'high'};
    this.air = AIR[this.config.timeOfDay] || AIR.midday;
    // The smooth edges are the picture's own, so the page's canvas does without.
    const Renderer = THREE.WebGLRenderer;
    THREE.WebGLRenderer = function (options) { return new Renderer({...options, antialias: false, powerPreference: 'high-performance'}); };
    try { init.call(this); } finally { THREE.WebGLRenderer = Renderer; }
    if (this.max) this._maxReady();
  };

  // ── Air ────────────────────────────────────────────────
  // Every material fades with distance by these lines in place of the plain fog. They are put in only while a Max race
  // draws, so nothing else on the page is changed by them.
  const CHUNKS = ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment'];
  P._airChunks = function () {
    const a = this.air, sun = new THREE.Vector3(...a.sun.dir).normalize(), tone = ([hex, much]) => lin(hex).multiplyScalar(much);
    const blue = RAYLEIGH.clone().multiplyScalar(a.blue).addScalar(a.dust);
    return {
      fog_pars_vertex: '#ifdef USE_FOG\nvarying vec3 vAir;\nvarying float vAirEye;\n#endif',
      fog_vertex: '#ifdef USE_FOG\nvAir = mvPosition.xyz * mat3( viewMatrix );\nvAirEye = - dot( viewMatrix[ 3 ].xyz, vec3( viewMatrix[ 1 ].x, viewMatrix[ 1 ].y, viewMatrix[ 1 ].z ) );\n#endif',
      fog_pars_fragment: '#ifdef USE_FOG\nuniform vec3 fogColor;\nuniform float fogDensity;\nvarying vec3 vAir;\nvarying float vAirEye;\n#endif',
      fog_fragment: `#ifdef USE_FOG
  float airFar = length( vAir );
  vec3 airWay = vAir / max( airFar, .001 );
  float airSun = max( dot( airWay, ${glsl(sun)} ), 0.0 );
  // Rayleigh's phase: the air throws light forward and back more than sideways.
  float airPhase = .75 * ( 1.0 + airSun * airSun );
  float airEnd = airFar / 3000.0; airEnd *= airEnd;
  vec3 airLeft = exp( - ${glsl(blue)} * airFar - airEnd * airEnd * 2.4 );
  vec3 airTone = ${glsl(tone(a.far))} * mix( 1.0, airPhase, .35 ) + ${glsl(tone(a.glow))} * pow( airSun, ${glsl(a.glow[2])} );
  #ifdef ROAD_SHEEN
    // Looking along it, the road shines with the sky ahead and the sun.
    float roadLow = pow( 1.0 - clamp( - airWay.y, 0.0, 1.0 ), 7.0 );
    vec3 roadSees = vec3( airWay.x * .55, - airWay.y + .02, airWay.z );
    float roadSun = pow( max( dot( normalize( roadSees ), ${glsl(sun)} ), 0.0 ), 90.0 );
    float roadGrain = .55 + 6.0 * dot( diffuseColor.rgb, vec3( .333 ) );
    gl_FragColor.rgb += ( airTone * .5 + ${glsl(lin(a.sun.tone).multiplyScalar(5))} * roadSun ) * roadLow * roadGrain * ${glsl(a.sheen)};
  #endif
  gl_FragColor.rgb = gl_FragColor.rgb * airLeft + airTone * ( 1.0 - airLeft );
  // The layer over the track is thickest at the ground: this is its share along the whole look.
  float airRise = vAir.y / ${glsl(a.haze.high)};
  float airMean = abs( airRise ) < .01 ? 1.0 : ( 1.0 - exp( - airRise ) ) / airRise;
  float airHaze = 1.0 - exp( - ${glsl(a.haze.thick)} * exp( - max( vAirEye, 0.0 ) / ${glsl(a.haze.high)} ) * airMean * airFar );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, ${glsl(tone(a.haze.tone))} + ${glsl(tone(a.glow))} * .55 * pow( airSun, ${glsl(a.glow[2])} ), airHaze );
#endif`,
    };
  };

  // ── Sky ────────────────────────────────────────────────
  function skyMaterial(air, image) {
    const texture = new THREE.Texture(image), sun = new THREE.Vector3(...air.sun.dir).normalize();
    Object.assign(texture, {wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, needsUpdate: true});
    const tone = ([hex, much]) => lin(hex).multiplyScalar(much);
    const material = new THREE.ShaderMaterial({
      uniforms: {photo: {value: texture}},
      vertexShader: 'varying vec3 direction; void main(){ direction=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }',
      // What is behind the air is written with no alpha, which tells the sun rays where they come through.
      fragmentShader: `uniform sampler2D photo; varying vec3 direction;
        // Points of light a pixel or two wide, whatever the size of the screen.
        vec3 stars(vec3 d,float many){
          vec3 p=d*many, cell=floor(p), h=fract(sin(vec3(dot(cell,vec3(127.1,311.7,74.7)),dot(cell,vec3(269.5,183.3,246.1)),dot(cell,vec3(113.5,271.9,124.6))))*43758.5453);
          float wide=max(length(fwidth(p))*.75,.035), off=length(p-cell-(.25+.5*h));
          return mix(vec3(1.0,.86,.7),vec3(.72,.84,1.0),h.y)*step(.965,h.z)*pow(h.x,3.0)*2.4*exp(-off*off/(wide*wide));
        }
        void main(){
          vec3 d=normalize(direction); float up=max(d.y,0.0);
          float around=atan(d.x,d.z)/6.2831853+${glsl(air.photo.sun - Math.atan2(sun.x, sun.z) / Math.PI / 2)};
          vec3 c=pow(textureLod(photo,vec2(around,clamp(asin(up)/1.5707963,.002,.998)),0.0).rgb,vec3(2.6))*${glsl(lin(air.photo.tint).multiplyScalar(air.photo.top))};
          c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,${glsl(air.photo.deep)}),0.0);
          ${air.photo.high ? `c*=mix(vec3(1.0),${glsl(lin(air.photo.high[0]))},smoothstep(0.0,${glsl(air.photo.high[1])},up));` : ''}
          ${air.stars ? `c+=(stars(d,150.0)+stars(d.zxy,90.0)*.7)*${glsl(air.stars)}*smoothstep(.06,.4,up);` : ''}
          float s=max(dot(d,${glsl(sun)}),0.0);
          vec3 air=${glsl(tone(air.far))}+${glsl(tone(air.glow))}*pow(s,${glsl(air.glow[2])});
          c=mix(air,c,1.0-exp(-up*13.0-.12));
          c+=${glsl(lin(air.sun.tone))}*(smoothstep(${glsl(Math.cos(air.sun.wide * 1.25))},${glsl(Math.cos(air.sun.wide))},s)*${glsl(air.sun.disc)}+${glsl(air.sun.disc ? 1 : 0)}*(pow(s,1400.0)*4.0+pow(s,90.0)*.3));
          gl_FragColor=vec4(c,0.0);
        }`,
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
    });
    material.userData.photo = texture;
    return material;
  }

  const environment = P._buildEnvironment;
  P._buildEnvironment = function () {
    environment.call(this);
    if (!this.max) return;
    const {air} = this, image = photos[this.config.timeOfDay] || photos.midday;
    if (image) { this.sky.material.dispose(); this.sky.material = skyMaterial(air, image); }
    this.sky.name += ' photo';
    // The light comes from the sun in the photo.
    const sun = new THREE.Vector3(...air.sun.dir).normalize();
    if (!this.look.floods) this.keyDir.copy(sun);
    this.dimSun?.position.copy(sun);
    const fill = this.scene.children.find(o => o.isHemisphereLight), [up, down, much] = air.fill;
    fill.color = lin(up); fill.groundColor = lin(down); fill.intensity = much;
    const road = this.trackGroup.children.find(m => m.name === 'track:asphalt').material;
    road.defines = {...road.defines, ROAD_SHEEN: ''};
    this.keyLight.shadow.mapSize.setScalar(Math.min(4096, this.renderer.capabilities.maxTextureSize));
    this.keyLight.shadow.radius = 1.6;
    this.floodGroup.traverse(o => { if (o.material?.isMeshBasicMaterial) o.material.color.multiplyScalar(o.name === 'grandstand lights' ? .28 : 1.3); });
    if (this._glow) this._beams();
  };

  // ── Light through the haze ─────────────────────────────
  // The track lights at dusk and night. Every lamp head throws a wide soft beam and a few narrow ones through the haze
  // over the track. How bright a beam is comes from how much of it a look passes through, so it has no edges and holds
  // from any side. Round the lamps themselves is a glare that falls off as real light does.
  // The row of lamps moves up one lamp every time you pass one (_previewFollow), so nothing here may differ from lamp to
  // lamp or change with time: then all the rays you see would change at every lamp.
  // Each ray: where across the track it lands (1 is under its lamp, -1 under the one across), how far along, its width at
  // the lamp, how fast it widens and how strong it is.
  const RAYS = [[.1, 0, 1.6, .26, .45], [.62, -.5, .4, .045, .8], [.4, .1, .4, .035, 1], [.2, -.28, .4, .055, .75], [0, .32, .4, .04, 1.05], [-.2, -.1, .4, .05, .8], [-.4, .5, .4, .035, .95], [-.62, .16, .4, .05, .7]];
  P._beams = function () {
    const lamps = this._glow.geometry.attributes.position, spots = [], far = 900;
    for (let i = 0; i < lamps.count; i++) if (Math.abs(lamps.getZ(i)) < far) spots.push([lamps.getX(i), lamps.getY(i), lamps.getZ(i)]);
    // The rays take the place of the plain glow, and like it are left out of the mirror and the cars' reflections.
    this.floodGroup.remove(this._glow); this._glow.geometry.dispose(); this._glow.material.dispose();
    this._glow = new THREE.Group(); this._glow.name = 'track light rays'; this.floodGroup.add(this._glow);
    const list = [], from = new THREE.Vector3(), way = new THREE.Vector3();
    for (const [x, y, z] of spots) {
      const wide = Math.min(1, y / 40);
      RAYS.forEach(([land, along, start, grow, much], k) => {
        from.set(x, y - .3 * wide, z + (k ? (k - 4) * wide : 0));
        way.set(x * land, 0, z + along * y).sub(from);
        const long = way.length();
        list.push({from: from.clone(), way: way.clone().normalize(), long, start: start * wide, grow, much});
      });
    }
    const box = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2), g = new THREE.InstancedBufferGeometry();
    g.setIndex(box.index); g.setAttribute('position', box.attributes.position);
    g.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(b => [...b.from.toArray(), b.long])), 4));
    g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(b => b.way.toArray())), 3));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(b => [b.start, b.grow, b.much])), 3));
    g.instanceCount = list.length;
    // Taller lights stand farther off: their light carries as far for their size.
    const tall = Math.max(1, (spots[0]?.[1] || 1) / 24), tone = new THREE.Color(1, .95, .87).multiplyScalar(this.air.beam);
    // The last lamps of the row fade in, since a new one comes in there at every lamp you pass.
    const last = {value: Math.max(...spots.map(s => s[2])) - this._lightPitch};
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: {tone: {value: tone}, last, tall: {value: tall}},
      vertexShader: `attribute vec4 from; attribute vec3 way; attribute vec3 kind; uniform float last; varying vec3 here; varying vec4 vFrom; varying vec3 vWay; varying vec3 vKind;
        void main(){
          vec3 across=normalize(cross(way,vec3(0.0,0.0,1.0))), up=cross(across,way);
          float s=position.z*from.w, r=(kind.x+kind.y*s)*2.1;
          vec4 p=modelMatrix*vec4(from.xyz+way*s+(across*position.x+up*position.y)*r,1.0);
          here=p.xyz; vFrom=vec4((modelMatrix*vec4(from.xyz,1.0)).xyz,from.w); vWay=way;
          // A lamp's rays go as it leaves the picture. Left on, they swept over the view at every lamp you passed.
          vec4 lamp=projectionMatrix*viewMatrix*vec4(vFrom.xyz,1.0); vec2 at=lamp.xy/max(lamp.w,.01);
          float seen=lamp.w>0.0?(1.0-smoothstep(.45,1.0,max(at.y,abs(at.x))))*(1.0-smoothstep(last*.65,last,abs(vFrom.z-cameraPosition.z))):0.0;
          vKind=vec3(kind.xy,kind.z*seen); gl_Position=seen>0.0?projectionMatrix*viewMatrix*p:vec4(0.0,0.0,2.0,1.0); }`,
      fragmentShader: `uniform vec3 tone; uniform float tall; varying vec3 here; varying vec4 vFrom; varying vec3 vWay; varying vec3 vKind;
        float hash(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
        float cloud(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
        void main(){
          vec3 look=normalize(here-cameraPosition), to=cameraPosition-vFrom.xyz;
          // Where this look and the middle of the beam pass closest.
          float b=dot(look,vWay), bend=max(1.0-b*b,.02), d=dot(look,to), e=dot(vWay,to);
          float s=clamp((e-b*d)/bend,0.0,vFrom.w), t=max(b*s-d,0.0);
          vec3 at=cameraPosition+look*t; float off=length(at-vFrom.xyz-vWay*s), r=vKind.x+vKind.y*s;
          float gone=min(s/vFrom.w,1.0);
          // Light thins as the beam widens; a look along the beam goes through more of it.
          float a=vKind.z*exp(-off*off/(r*r)*1.6)/(1.0+vKind.y*s*.55)/sqrt(bend);
          a*=pow(1.0-gone,1.35)*smoothstep(0.0,.012,gone);
          // The haze in it is uneven. Light comes off it mostly forward, toward whoever faces the lamp.
          a*=.7+.6*cloud((at-vFrom.xyz)*vec3(.09,.12,.05));
          float ahead=dot(-look,vWay); a*=.055*(1.0-.36)/pow(1.36-1.2*ahead,1.5)+.045;
          a*=smoothstep(6.0,40.0,t)*exp(-t*.0062/tall)*1.35*sqrt(tall);
          gl_FragColor=vec4(tone*a,0.0); }`,
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false}));
    mesh.frustumCulled = false;
    mesh.name = 'light beams';
    mesh.renderOrder = 6;
    // The glare round a lamp head.
    const flat = new THREE.InstancedBufferGeometry(), wide = Math.min(1, spots[0]?.[1] / 40 || 1);
    flat.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    flat.setIndex([0, 1, 2, 0, 2, 3]);
    flat.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap(s => s)), 3));
    flat.instanceCount = spots.length;
    const glare = new THREE.Mesh(flat, new THREE.ShaderMaterial({
      uniforms: {tone: {value: tone}, last, size: {value: 30 * wide * Math.sqrt(tall)}, tall: {value: tall}},
      vertexShader: `attribute vec3 from; uniform float size; varying vec2 at; varying float far;
        void main(){ vec4 p=viewMatrix*modelMatrix*vec4(from,1.0); far=-p.z; at=position.xy; float s=max(size,far*.03); p.xy+=position.xy*s; p.z+=2.0; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform vec3 tone; uniform float last; uniform float tall; varying vec2 at; varying float far;
        void main(){
          float r=length(at), edge=max(1.0-r*r,0.0); if(edge<=0.0) discard;
          // Fine uneven rays, as an eye sees round a strong lamp.
          float w=atan(at.y,at.x), ray=.5+.5*sin(w*7.0+1.0)*sin(w*11.0-1.7)*sin(w*3.0+.6);
          float a=1.5*exp(-r*r*260.0)+.034/(.03+r*r*14.0)*mix(.5,1.5,ray*smoothstep(.02,.3,r));
          gl_FragColor=vec4(tone*a*edge*edge*edge*.6*exp(-far*.003/tall)*(1.0-smoothstep(last*.65,last,far)),0.0); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false}));
    glare.frustumCulled = false;
    glare.name = 'light glare';
    glare.renderOrder = 7;
    this._glow.add(mesh, glare);
  };

  // ── The picture's steps ────────────────────────────────
  const QUAD = 'varying vec2 at; void main(){ at=position.xy*.5+.5; gl_Position=vec4(position.xy,0.0,1.0); }';
  const step = (uniforms, code, blend) => new THREE.ShaderMaterial({uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, {value}])), vertexShader: QUAD,
    fragmentShader: `varying vec2 at;\n${Object.entries(uniforms).map(([k, v]) => `uniform ${v === null ? 'sampler2D' : v.isVector2 ? 'vec2' : v.isVector3 || v.isColor ? 'vec3' : 'float'} ${k};`).join('\n')}\n${code}`,
    depthTest: false, depthWrite: false, toneMapped: false, ...blend ? {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true} : {}});
  // The light round a point, softened as it shrinks (Jimenez, 2014).
  const SHRINK = 'vec3 soft(sampler2D t,vec2 p,vec2 s){ vec3 c=texture2D(t,p).rgb*.125; for(int i=0;i<4;i++){ vec2 q=vec2(i<2?-1.:1.,i==0||i==2?-1.:1.); c+=texture2D(t,p+q*s).rgb*.125; c+=texture2D(t,p+q*s*2.).rgb*.03125; vec2 r=i==0?vec2(-2.,0.):i==1?vec2(2.,0.):i==2?vec2(0.,-2.):vec2(0.,2.); c+=texture2D(t,p+r*s).rgb*.0625; } return c; }';
  const GROW = 'vec3 wide(sampler2D t,vec2 p,vec2 s){ return (texture2D(t,p).rgb*4.+(texture2D(t,p+vec2(s.x,0.)).rgb+texture2D(t,p-vec2(s.x,0.)).rgb+texture2D(t,p+vec2(0.,s.y)).rgb+texture2D(t,p-vec2(0.,s.y)).rgb)*2.+texture2D(t,p+s).rgb+texture2D(t,p-s).rgb+texture2D(t,p+vec2(s.x,-s.y)).rgb+texture2D(t,p+vec2(-s.x,s.y)).rgb)/16.; }';

  P._maxReady = function () {
    const r = this.renderer, draw = r.render, {air} = this;
    // The last step tones the whole picture; until then every color is plain light.
    r.toneMapping = THREE.NoToneMapping;
    this._airSwap = this._airChunks();
    // Lamps on the cars are bright enough to glow.
    const night = this.look.floods > 0;
    this.M.headlight.color.setRGB(...(night ? [9, 8.8, 8] : [1.6, 1.6, 1.5]));
    this.M.taillight.color.setRGB(...(night ? [5.5, .1, .1] : [1.1, .03, .035]));
    this.scene.traverse(o => { if (o.isPoints || o.isLine) o.material.fog = false; });
    const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    quad.frustumCulled = false;
    const stage = new THREE.Scene().add(quad), eye = new THREE.Camera();
    stage.autoUpdate = false;
    const M = this._maxSteps = {
      bright: step({from: null, size: new THREE.Vector2()}, `${SHRINK} void main(){ vec3 c=min(soft(from,at,size),vec3(9.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.85,2.6,l),1.); }`),
      shrink: step({from: null, size: new THREE.Vector2()}, `${SHRINK} void main(){ gl_FragColor=vec4(soft(from,at,size),1.); }`),
      grow: step({from: null, size: new THREE.Vector2(), much: 1}, `${GROW} void main(){ gl_FragColor=vec4(wide(from,at,size)*much,1.); }`, true),
      // Only the open sky near the sun sends rays; anything in front of it cuts them.
      gate: step({from: null, sun: new THREE.Vector2(), shape: 1}, 'void main(){ vec4 c=texture2D(from,at); vec2 d=(at-sun)*vec2(shape,1.); gl_FragColor=vec4(min(c.rgb,vec3(7.))*clamp(1.-c.a,0.,1.)*exp(-dot(d,d)*9.),1.); }'),
      rays: step({from: null, sun: new THREE.Vector2(), reach: 1}, 'void main(){ vec2 s=(sun-at)*reach/10.; vec2 p=at; vec3 c=vec3(0.); float w=1.,all=0.; for(int i=0;i<10;i++){ c+=texture2D(from,p).rgb*w; all+=w; w*=.93; p+=s; } gl_FragColor=vec4(c/all,1.); }'),
      finish: step({from: null, glow: null, rays: null, bloom: air.bloom, beam: 0, exposure: air.exposure, tick: 0}, `
        vec3 fit(vec3 v){ return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); }
        vec3 aces(vec3 c){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); return clamp(b*fit(a*(c/.6)),0.,1.); }
        void main(){
          vec3 c=max(texture2D(from,at).rgb,0.)+texture2D(glow,at).rgb*bloom+texture2D(rays,at).rgb*beam;
          vec2 q=at-.5; c*=1.-dot(q,q)*.22;
          c=aces(c*exposure);
          c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
          c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+tick,vec2(.06711056,.00583715))))-.5)/255.;
          gl_FragColor=vec4(c,1.);
        }`),
    };
    const pass = (material, to, values) => {
      for (const [k, v] of Object.entries(values)) material.uniforms[k].value = v;
      quad.material = material;
      r.setRenderTarget(to);
      draw.call(r, stage, eye);
    };
    const size = new THREE.Vector4(), sunAt = new THREE.Vector3(), sunDir = new THREE.Vector3(...air.sun.dir).normalize(), look = new THREE.Vector3();

    const scenePass = (scene, camera) => {
      const chunk = THREE.ShaderChunk, kept = CHUNKS.map(k => chunk[k]);
      CHUNKS.forEach(k => { chunk[k] = this._airSwap[k]; });
      try { draw.call(r, scene, camera); } finally { CHUNKS.forEach((k, i) => { chunk[k] = kept[i]; }); }
    };
    const finish = (scene, camera, out, w, h) => {
      const T = this._maxTargets(w, h), autoClear = r.autoClear, texel = t => new THREE.Vector2(1 / t.width, 1 / t.height);
      r.setRenderTarget(T.scene);
      // Its depth is only for drawing; copying it out with the picture takes longer than the picture.
      T.scene.depthBuffer = T.scene.stencilBuffer = false;
      r.autoClear = true;
      scenePass(scene, camera);
      r.autoClear = false;
      let from = T.scene;
      T.glow.forEach((to, i) => { pass(i ? M.shrink : M.bright, to, {from: from.texture, size: texel(from)}); from = to; });
      for (let i = T.glow.length - 1; i > 0; i--) pass(M.grow, T.glow[i - 1], {from: T.glow[i].texture, size: texel(T.glow[i]), much: .92});
      // Sun rays, while the sun is ahead and near the picture.
      let beam = 0;
      if (air.rays) {
        const facing = camera.getWorldDirection(look).dot(sunDir);
        sunAt.copy(sunDir).multiplyScalar(1000).add(camera.position).project(camera);
        const off = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y));
        beam = facing > 0 ? air.rays * THREE.MathUtils.clamp((1.7 - off) / .7, 0, 1) : 0;
        if (beam) {
          const sun = new THREE.Vector2(sunAt.x * .5 + .5, sunAt.y * .5 + .5);
          pass(M.gate, T.rays[0], {from: T.scene.texture, sun, shape: w / h});
          [.8, .4, .16].forEach((reach, i) => pass(M.rays, T.rays[(i + 1) % 2], {from: T.rays[i % 2].texture, sun, reach}));
        }
      }
      r.autoClear = false;
      pass(M.finish, out, {from: T.scene.texture, glow: T.glow[0].texture, rays: T.rays[1].texture, beam, tick: (this._maxTick = ((this._maxTick || 0) + 1) % 64) * 5.588});
      r.autoClear = autoClear;
    };
    r.render = (scene, camera) => {
      const target = r.getRenderTarget();
      if (scene === this.mirrorScene) {
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.toneMappingExposure = air.exposure * (air.mirror || 1);
        try { return draw.call(r, scene, camera); } finally { r.toneMapping = THREE.NoToneMapping; }
      }
      if (scene !== this.scene) return draw.call(r, scene, camera);
      if (this._fxDue && !target) { this._fxDue = false; this._stepEffects(); }
      // The mirror and the reflections are plain light and keep to the scene itself.
      if (target && target.texture.encoding !== THREE.sRGBEncoding) return scenePass(scene, camera);
      if (target) return finish(scene, camera, target, target.width, target.height);
      r.getCurrentViewport(size);
      finish(scene, camera, null, Math.max(2, Math.round(size.z)), Math.max(2, Math.round(size.w)));
    };
  };

  // Room for the steps. A photo at the finish has its own size, so the last two sizes are kept.
  P._maxTargets = function (w, h) {
    const all = this._maxRooms ||= [], kept = all.find(t => t.w === w && t.h === h);
    if (kept) return kept;
    while (all.length > 1) all.shift().drop();
    const light = {type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false}, room = (w, h) => new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {...light, depthBuffer: false});
    // The stencil is never used; with one the depth is kept in 24 bits instead of 16, which the far stands need.
    const scene = new THREE.WebGLMultisampleRenderTarget(w, h, {...light, stencilBuffer: true});
    scene.samples = 4;
    const glow = [];
    for (let i = 1; i <= 7 && Math.min(w, h) >> i > 3; i++) glow.push(room(w >> i, h >> i));
    const rays = [room(w >> 2, h >> 2), room(w >> 2, h >> 2)], made = {w, h, scene, glow, rays, drop: () => [scene, ...glow, ...rays].forEach(t => t.dispose())};
    all.push(made);
    return made;
  };

  // The mirror keeps plain light too; its little screen tones it.
  const mirror = P._initMirrorTarget;
  P._initMirrorTarget = function (w, h) {
    mirror.call(this, w, h);
    if (!this.max) return;
    this.mirrorRT.dispose();
    Object.assign(this.mirrorRT.texture, {type: THREE.HalfFloatType});
    this.mirrorRT.stencilBuffer = true;
    this.mirrorQuadMat.toneMapped = true;
    this.mirrorQuadMat.needsUpdate = true;
  };

  // ── How many pixels ────────────────────────────────────
  const resize = P._resizeGraphics;
  P._resizeGraphics = function () {
    resize.call(this);
    if (!this.max) return;
    const el = this.canvas.parentElement, w = el?.clientWidth || this.canvas.clientWidth || innerWidth, h = el?.clientHeight || this.canvas.clientHeight || innerHeight;
    this._pixelRatio = Math.min(Math.max(this._pixelRatio, Math.min(2, Math.sqrt(PIXELS / (w * h)))), this.renderer.capabilities.maxTextureSize / Math.max(w, h));
    this.renderer.setPixelRatio(this._pixelRatio);
    this.renderer.setSize(w, h, false);
  };
  const loop = P._loop;
  P._loop = function () {
    this._fxDue = !!this._fx;
    return loop.call(this);
  };

  const destroy = P.destroy;
  P.destroy = function () {
    if (this.max) {
      for (const t of this._maxRooms || []) t.drop();
      for (const m of Object.values(this._maxSteps || {})) m.dispose();
      this.sky?.material.userData.photo?.dispose();
      this._maxRooms = this._maxSteps = null;
    }
    return destroy.call(this);
  };

  loadSkies();
})();
