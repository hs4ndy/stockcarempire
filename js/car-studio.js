// One-car studio. Renders on interaction only; owns/disposes its renderer and resources.
let carStudio=null;
function openCarStudio(scope,id){
 if(carStudio)return;
 const car=scope==='career'?game?.cars.find(c=>c.id===id):scope==='lan'?lanStudioCar():quickRaceCars[id];if(!car)return;
 const previous=document.activeElement,look=carAppearance(car),primary=scope==='career'?(game.sponsorship?.contracts||[]).find(c=>sponsorCompany(c.companyId)?.tier==='primary'):null;
 const sponsorId = scope !== 'career' ? car.hoodSponsorId : primary?.companyId;
 const sponsorOptions = scope !== 'career' ? SERIES.map((series, index) => {
   const options = aiSponsorPools[index].map(id =>
     `<option value="${id}"${id === sponsorId ? ' selected' : ''}>${careerArchiveEscape(sponsorCompany(id).name)}</option>`).join('');
   return options ? `<optgroup label="${series.name}">${options}</optgroup>` : '';
 }).join('') : '';
 const modelId=scope==='career'?car.classId:(SERIES.find(s=>s.fieldSize===(scope==='lan'?lanStudioFieldSize():quickRaceSeries))?.carClass||'stock');
 const shield=[...document.body.children].filter(e=>e.tagName!=='SCRIPT').map(e=>[e,e.inert]);shield.forEach(([e])=>e.inert=true);
 const overlay=document.createElement('div');overlay.id='car-studio';overlay.className='car-studio';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','studio-title');
 overlay.innerHTML=`<header class="studio-header"><div><h2 id="studio-title">Car Studio</h2><p>${careerArchiveEscape(scope==='career'?car.name:scope==='lan'?lanStudioDriverName():`Player ${id+1}`)}</p></div><button class="btn btn-secondary" onclick="closeCarStudio(false)">Cancel</button></header><div class="studio-layout"><form class="studio-controls"><div class="studio-fields"><h3>Appearance</h3>${scope==='career'?`<label for="studio-name">Car name</label><input id="studio-name" type="text" value="${careerArchiveEscape(car.name)}">`:''}<label for="studio-number">Car number</label><input id="studio-number" ${carNumberInputAttrs()} aria-describedby="studio-number-hint" value="${careerArchiveEscape(carNumberKey(car.number||1))}"><p id="studio-number-hint" class="small muted-text">1 to 99, or 01 to 09. 7 and 07 are different numbers.</p><label for="studio-paint">Body color</label><input id="studio-paint" type="color" value="${car.color||'#e8001d'}"><label for="studio-stripes" class="studio-toggle"><input id="studio-stripes" type="checkbox" ${look.stripes?'checked':''}> Racing stripes</label><label for="studio-stripe-color">Stripe color</label><input id="studio-stripe-color" type="color" value="${look.stripeColor}"><label for="studio-number-color">Number color</label><input id="studio-number-color" type="color" value="${look.numberColor}">${scope==='career'?`<button type="button" class="btn btn-secondary car-studio-open" onclick="copyStudioDesignToFleet()" ${game.cars.length<2?'disabled':''}>Copy to all other cars</button>`:''}${scope!=='career'? `<div class="studio-brand"><label for="studio-sponsor">Sponsor</label>
 <select id="studio-sponsor" class="form-select"><option value="">No sponsor</option>${sponsorOptions}</select></div>` : `<div class="studio-brand"><h3>${modelId==='premier'?'Primary sponsor':'Hood sponsor'}</h3><p>${primary?careerArchiveEscape(sponsorCompany(primary.companyId).name):'No primary sponsor'}</p><p class="muted-text small">${primary?(modelId==='premier'?'Your primary sponsor appears on the hood and both sides.':'Your primary sponsor appears on the hood of every team car.'):'Sign a primary sponsor in Career to display its hood logo.'}</p></div>`}</div><p id="studio-error" class="red" role="status"></p><button class="btn btn-primary btn-lg" type="submit">Save Appearance</button></form><section class="studio-stage" aria-label="3D car preview"><div class="studio-viewport"></div><p class="studio-help">Drag to rotate · Scroll to zoom · <button class="link" type="button" id="studio-reset">Reset view</button></p></section></div>`;
 document.body.append(overlay);
 const draft={...look,color:car.color||'#e8001d',number:carNumberKey(car.number||1),...(scope==='career'?{name:car.name}:{hoodSponsorId:sponsorId || ''})};carStudio={scope,id,car,draft,overlay,previous,shield,yaw:.65,elevation:.40,distance:7,frame:0};
 const error=overlay.querySelector('#studio-error');
 const nameInput=overlay.querySelector('#studio-name');if(nameInput)nameInput.oninput=e=>{carStudio.draft.name=e.target.value.trim()||car.name;};
 try{
 const state=carStudio,stage=overlay.querySelector('.studio-viewport'),renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});state.renderer=renderer;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));renderer.outputEncoding=THREE.sRGBEncoding;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;stage.append(renderer.domElement);
 renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','Car preview. Arrow keys rotate; plus and minus zoom.');
 const scene=new THREE.Scene();state.scene=scene;scene.background=new THREE.Color(0x0b0d10);scene.fog=new THREE.Fog(0x0b0d10,9,20);const camera=new THREE.PerspectiveCamera(40,1,.1,40);
 scene.add(new THREE.HemisphereLight(0xc5d1e0,0x101318,.4));const spot=new THREE.SpotLight(0xffffff,1.8,24,Math.PI/5,.65,1);spot.position.set(1,7,3);spot.castShadow=true;spot.shadow.mapSize.set(1024,1024);spot.shadow.normalBias=.025;spot.shadow.bias=-.00015;scene.add(spot);spot.target.position.set(0,.5,0);scene.add(spot.target);
 const fill=new THREE.DirectionalLight(0xa6bad6,.35);fill.position.set(-4,2,-3);scene.add(fill);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshStandardMaterial({color:0x080a0d,roughness:.8}));floor.rotation.x=-Math.PI/2;floor.position.y=-.03;floor.receiveShadow=true;scene.add(floor);
 const engine=Object.create(Race3DEngine.prototype);state.engine=engine;engine.previewOnAssetReady=()=>state.render?.();engine.preview=true;engine.isGrassroots=modelId==='stock';engine.isPremier=modelId==='premier';engine.carModel=engine.isGrassroots?SC_LEGACY_STOCK_CAR_MODEL:SC_STOCK_CAR_MODEL;engine.scene=scene;engine._initGeometries();const preview=engine._makeCar(0,0,{color:draft.color,number:draft.number,power:.75,isPlayer:true,isTeammate:false,appearance:{...draft,hoodSponsorId:sponsorId}});
 Object.assign(state,{renderer,scene,camera,engine,preview});
 const sphere=new THREE.Box3().setFromObject(preview.mesh).getBoundingSphere(new THREE.Sphere());
 state.render=()=>{if(state.frame)return;state.frame=requestAnimationFrame(()=>{state.frame=0;if(carStudio!==state)return;const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();const halfFov=Math.min(THREE.MathUtils.degToRad(camera.fov/2),Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.aspect)),fitDistance=Math.max(7,sphere.radius/Math.sin(halfFov)*1.07),distance=fitDistance*state.distance/7;scene.fog.near=distance+sphere.radius+1;scene.fog.far=scene.fog.near+12;camera.far=Math.max(40,distance+20);camera.updateProjectionMatrix();camera.position.set(sphere.center.x+Math.sin(state.yaw)*Math.cos(state.elevation)*distance,sphere.center.y+Math.sin(state.elevation)*distance,sphere.center.z+Math.cos(state.yaw)*Math.cos(state.elevation)*distance);camera.lookAt(sphere.center);renderer.render(scene,camera);});};
 state.resize=new ResizeObserver(state.render);state.resize.observe(stage);
 let pointer=null;renderer.domElement.onpointerdown=e=>{pointer={id:e.pointerId,x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId);};renderer.domElement.onpointermove=e=>{if(!pointer||e.pointerId!==pointer.id)return;state.yaw-=(e.clientX-pointer.x)*.009;state.elevation=clamp(state.elevation+(e.clientY-pointer.y)*.007,.08,1.25);pointer.x=e.clientX;pointer.y=e.clientY;state.render();};renderer.domElement.onpointerup=renderer.domElement.onpointercancel=()=>pointer=null;
 renderer.domElement.onwheel=e=>{e.preventDefault();state.distance=clamp(state.distance+e.deltaY*.005,4.5,10);state.render();};overlay.querySelector('#studio-reset').onclick=()=>{Object.assign(state,{yaw:.65,elevation:.40,distance:7});state.render();};
 renderer.domElement.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')state.yaw+=.15;if(e.key==='ArrowRight')state.yaw-=.15;if(e.key==='ArrowUp')state.elevation=clamp(state.elevation+.1,.08,1.25);if(e.key==='ArrowDown')state.elevation=clamp(state.elevation-.1,.08,1.25);if(e.key==='+'||e.key==='=')state.distance=clamp(state.distance-.4,4.5,10);if(e.key==='-')state.distance=clamp(state.distance+.4,4.5,10);state.render();};
 state.update=()=>{preview.mesh.traverse(m=>{if(!m.isMesh)return;if(m.name==='paint')m.material.color.set(draft.color);if(m.name==='Racing stripes'||(engine.isGrassroots&&m.name==='accent')){m.visible=draft.stripes;m.material.color.set(draft.stripeColor);}if((m.name==='Roof number'||m.name==='Door number')&&normalizeCarNumber(draft.number))m.material.map=r3dRoundelTex(draft.number,draft.numberColor);});state.render();};state.render();
 }catch(e){error.textContent='The 3D preview could not start. You can still edit and save appearance.';console.warn('Car Studio preview',e);}
 for(const [selector,key]of [['#studio-number','number'],['#studio-paint','color'],['#studio-stripes','stripes'],['#studio-stripe-color','stripeColor'],['#studio-number-color','numberColor']])overlay.querySelector(selector).oninput=e=>{carStudio.draft[key]=key==='stripes'?e.target.checked:key==='number'?limitCarNumberInput(e.target):e.target.value;carStudio.update?.();};
 const sponsorInput = overlay.querySelector('#studio-sponsor');
 if (sponsorInput) sponsorInput.onchange = () => {
   draft.hoodSponsorId = sponsorInput.value;
   const state = carStudio;
   const logo = state.preview?.mesh.getObjectByName('Primary hood sponsor');
   if (!logo) return;
   logo.material.map = hoodLogoTexture(draft.hoodSponsorId, state.engine.previewOnAssetReady);
   logo.material.needsUpdate = true;
   logo.visible = !!logo.material.map;
   state.render();
 };
 overlay.querySelector('form').onsubmit=e=>{e.preventDefault();closeCarStudio(true);};overlay.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeCarStudio(false);}if(e.key==='Tab'){const nodes=[...overlay.querySelectorAll('button,input,select,canvas[tabindex]')],first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};overlay.querySelector('#studio-number').focus();
}
function closeCarStudio(save){
 const s=carStudio;if(!s)return;
 if(save){const n=normalizeCarNumber(s.draft.number),error=s.overlay.querySelector('#studio-error');const peers=s.scope==='career'?game.cars:s.scope==='lan'?lanStudioPeers():quickRaceCars.slice(0,quickRacePlayers);if(!n){error.textContent=CAR_NUMBER_RULE;s.overlay.querySelector('#studio-number').focus();return;}if(peers.some(c=>c!==s.car&&carNumberKey(c.number)===n)){error.textContent=s.scope==='lan'?'Your number is already used by someone in the lobby.':'That number is already on another car. Choose a different number.';s.overlay.querySelector('#studio-number').focus();return;}s.draft.number=n;const targets=s.copyDesign&&s.scope==='career'?game.cars:[s.car],before=targets.map(car=>[car,{...car}]);
 const design={color:s.draft.color,stripes:s.draft.stripes,stripeColor:s.draft.stripeColor,numberColor:s.draft.numberColor};
 for(const car of targets)Object.assign(car,car===s.car?s.draft:design);
 if(s.scope==='career'&&currentSlot!==null&&!saveToSlot(currentSlot)){for(const [car,original]of before){for(const key of Object.keys(s.draft))if(!Object.hasOwn(original,key))delete car[key];Object.assign(car,original);}s.overlay.querySelector('#studio-error').textContent='Appearance could not be saved. Please try again.';return;}}

 carStudio=null;if(s.frame)cancelAnimationFrame(s.frame);s.resize?.disconnect();
 if(s.scene){const geometries=new Set(),materials=new Set();s.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of o.material?Array.isArray(o.material)?o.material:[o.material]:[])materials.add(m);if(o.shadow?.map)o.shadow.map.dispose();});for(const g of Object.values(s.engine?.G||{}))if(g&&typeof g.dispose==='function')geometries.add(g);for(const g of Object.values(s.engine?.G?.parts||{}))geometries.add(g);for(const m of Object.values(s.engine?.M||{}))materials.add(m);geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}
 s.renderer?.dispose();s.renderer?.forceContextLoss();s.overlay.remove();s.shield.forEach(([e,was])=>e.inert=was);
 if(save){if(s.scope==='career')renderTab('garage');else if(s.scope==='lan')lanStudioSaved();else setQuickRaceCar(s.id,'number',s.draft.number);}
 const focus=s.previous?.isConnected?s.previous:s.scope==='career'?document.getElementById('car-'+s.id)?.querySelector('.car-studio-open'):null;focus?.focus({preventScroll:true});
}

function copyStudioDesignToFleet(){
 const s=carStudio;if(!s||s.scope!=='career'||game.cars.length<2)return;
 s.copyDesign=true;
 s.overlay.querySelector('#studio-error').textContent='Design will be copied to all other cars when you save. Their numbers and names will stay the same.';
}
