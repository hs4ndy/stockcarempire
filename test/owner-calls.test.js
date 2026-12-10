const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');

function context() {
  const store = new Map();
  const c = vm.createContext({ console, Math: Object.create(Math), localStorage: { getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) } });
  for (const f of ['js/data.js', 'js/sponsor-data.js', 'js/sponsors.js', 'js/trophies.js', 'js/game.js', 'js/race.js', 'js/owner-calls-data.js', 'js/owner-calls.js', 'js/ui.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), c);
  vm.runInContext(`
    newGame('Team','Driver','Car'); game.money=1e7; game.reputation=100; game.crewSeed=7;
    function fullCrew(){buyCar('Two');buyCar('Three');hireDriver('drv02',game.cars[1].id);hireDriver('drv04',game.cars[2].id);['chief03','engineer03','engineer04','mechanic03','mechanic04','analyst03','director03'].forEach(id=>hireStaff(id));}
    function race(position=5){const car=game.cars[0],pr={isPlayer:true,carId:car.id,entrantId:'player',position,points:1,prize:0,dnf:false};
      const all=[pr,...game.cars.slice(1).map((x,i)=>({carId:x.id,entrantId:x.id,position:position+i+1,points:0}))];postRaceUpdate(pr,0,all);return pr;}`, c);
  return c;
}
const run = s => vm.runInContext(s, context());

test('at least 120 distinct situations cover drivers and every staff role', () => {
  assert.equal(run('OWNER_CALLS.length >= 120 && new Set(OWNER_CALLS.map(c=>c[0])).size === OWNER_CALLS.length && new Set(OWNER_CALLS.map(c=>c[3])).size === OWNER_CALLS.length'), true);
  for (const who of ['driver', 'crew_chief', 'engineer', 'mechanic', 'data_analyst', 'commercial_director', 'team', 'owner'])
    assert.ok(run(`OWNER_CALLS.filter(c=>c[1]==='${who}').length`) >= 9, who);
});

test('every situation is well formed, has real choices and one that costs no cash', () => {
  const problems = run(`(()=>{const bad=[],keys='motxyprcwqg$'.split(''),roles=['driver','staff','any','team','owner',null,...STAFF_TYPES.map(t=>t.id)];
    const check=(id,e,hasA,hasB)=>{for(const k in e){if(!keys.includes(k))bad.push(id+' key '+k);if('mxwq'.includes(k)&&!hasA)bad.push(id+' needs who');if('oy'.includes(k)&&!hasB)bad.push(id+' needs other');if(e[k]===0)bad.push(id+' zero '+k);}};
    for(const [id,who,other,text,...choices] of OWNER_CALLS){const hasA=who!=='team'&&who!=='owner',hasB=!!other;
      if(!roles.includes(who)||!roles.includes(other))bad.push(id+' role');
      if(choices.length<2||choices.length>3)bad.push(id+' choices');
      if(!choices.some(([,e])=>!(e.$<0)))bad.push(id+' always costs cash');
      if(JSON.stringify(choices[0][1])===JSON.stringify(choices[1][1]))bad.push(id+' same choice');
      const texts=[text,...choices.map(c=>c[0])];
      for(const [label,e] of choices){check(id,e,hasA,hasB);if(label.length>32)bad.push(id+' long label');
        if(e.g){if(!(e.g[0]>0&&e.g[0]<1)||e.g.length!==3)bad.push(id+' gamble');for(const [t,o] of e.g.slice(1)){texts.push(t);check(id,o,hasA,hasB);if(!Object.keys(o).length)bad.push(id+' empty outcome');}}}
      for(const t of texts){if(t.includes('{a}')&&!hasA||t.includes('{b}')&&!hasB||/[{}]/.test(t.replace(/\\{[ab]\\}/g,'')))bad.push(id+' token');}
      if(hasA&&!text.includes('{a}'))bad.push(id+' unnamed');}
    return bad.join('; ');})()`);
  assert.equal(problems, '');
});

test('no choice is simply better than another', () => {
  // Compare visible effects only; a gamble is its own kind of price.
  const problems = run(`(()=>{const bad=[],keys=['m','o','t','$','r','x','y','p','c'];
    const val=e=>keys.map(k=>e[k]||0).concat(-(e.w||0),e.q?-1:0);
    for(const [id,,,,...choices] of OWNER_CALLS)for(const [la,a] of choices)for(const [lb,b] of choices){
      if(la===lb||a.g||b.g)continue;const A=val(a),B=val(b);if(A.every((x,i)=>x>=B[i])&&A.some((x,i)=>x>B[i]))bad.push(id+': '+la);}
    return bad.join('; ');})()`);
  assert.equal(problems, '');
});

test('morale starts at the driver rating or neutral and neutral changes nothing', () => {
  assert.equal(run(`(()=>{fullCrew();const [a]=game.hiredDrivers,m=game.staff.find(s=>s.candidateId==='mechanic04');
    if(a.morale!==85||m.morale!==75||staffRepairDiscount()!==.30)return 'start';a.morale=75;return driverRaceSkill(a)===hiredDriverSkill(a)&&moraleGrowth(a)===1;})()`), true);
});

test('high morale improves race skill, learning and staff work; low morale hurts them', () => {
  assert.equal(run(`(()=>{fullCrew();const h=game.hiredDrivers[0],car=game.cars[1];const at=m=>{h.morale=m;h.skill=68;const skill=driverRaceSkill(h);developHiredDrivers([{carId:car.id,position:5}],20);return [skill,h.skill];};
    const low=at(10),mid=at(75),high=at(100);if(!(low[0]<mid[0]&&mid[0]<high[0]&&low[1]<mid[1]&&mid[1]<high[1]))return 'driver';
    const work=m=>{game.staff.forEach(s=>s.morale=m);return [staffRepairDiscount(),staffTotal('qualifying'),staffTotal('simulation'),staffTotal('sponsorBonus'),tierCapacity()];};
    const a=work(10),b=work(75),c=work(100);return [0,1,2,3].every(i=>a[i]<b[i]&&b[i]<c[i])&&a[4]===c[4];})()`), true);
});

test('support staff improve with time, faster when happy, and never past 99', () => {
  assert.equal(run(`(()=>{fullCrew();const m=game.staff.find(s=>s.candidateId==='mechanic04'),byron=game.staff.find(s=>s.candidateId==='mechanic03');
    const grow=x=>{m.overall=87;m.startOverall=87;m.morale=x;for(let i=0;i<10;i++)developSupportStaff();return m.overall;};
    if(!(grow(100)>grow(10)))return false;m.morale=100;for(let i=0;i<500;i++)developSupportStaff();return m.overall===97&&byron.overall===99&&staffEffects(m).repairDiscount>.30;})()`), true);
});

test('winning lifts morale, finishing last lowers it, and nobody is stuck at the bottom', () => {
  assert.equal(run(`(()=>{fullCrew();const set=m=>crewMembers().forEach(x=>x.morale=m);set(75);race(1);if(!crewMembers().every(x=>x.morale>75))return 'win';
    set(75);race(18);if(!crewMembers().every(x=>x.morale<75))return 'last';set(5);race(18);return crewMembers().every(x=>x.morale>5);})()`), true);
});

test('only people under 20 morale may quit, and leaving frees the seat', () => {
  assert.equal(run(`(()=>{fullCrew();crewMembers().forEach(m=>m.morale=20);for(let i=0;i<200;i++){rollCrewQuits();if(game.pendingQuits)return 'at 20';}
    const h=game.hiredDrivers[0],s=game.staff[0];h.morale=0;s.morale=0;let n=0;for(let i=0;i<2000;i++){rollCrewQuits();if(game.pendingQuits?.includes(h.driverId))n++;}
    if(n<700||n>900)return 'rate '+n;releaseCrew(h.driverId);releaseCrew(s.id);return game.hiredDrivers.length===1&&game.cars[1].assignedDriverId===null&&!game.staff.includes(s);})()`), true);
});

test('a call comes up after about 30% of races, never the first, and does not use racing randomness', () => {
  assert.equal(run(`(()=>{fullCrew();Math.random=()=>{throw new Error('racing randomness used')};game.season.raceIndex=1;for(let i=0;i<100;i++){rollOwnerCall();if(game.ownerCall)return 'first race';}
    game.season.raceIndex=2;let n=0;for(let i=0;i<5000;i++){rollOwnerCall();if(game.ownerCall)n++;}return n>1400&&n<1600||n;})()`), true);
});

test('situations do not repeat until every one that fits has been used', () => {
  assert.equal(run(`(()=>{fullCrew();game.season.raceIndex=2;const fits=OWNER_CALLS.filter(ownerCallFits).length,seen=[];while(seen.length<fits){rollOwnerCall();if(game.ownerCall)seen.push(game.ownerCall.id);}
    return fits===OWNER_CALLS.length&&new Set(seen).size===fits;})()`), true);
});

test('only people on the payroll are named, and an owner without a crew still gets calls', () => {
  assert.equal(run(`(()=>{game.season.raceIndex=2;for(let i=0;i<400;i++){rollOwnerCall();if(game.ownerCall&&(game.ownerCall.who||!openOwnerCall()))return 'solo';}
    fullCrew();game.ownerCallsSeen=[];for(let i=0;i<2000;i++){rollOwnerCall();if(!game.ownerCall)continue;const c=openOwnerCall();if(!c||/[{}]|undefined/.test(c.text))return game.ownerCall.id;
      const data=OWNER_CALLS.find(x=>x[0]===game.ownerCall.id);if(data[2]&&(!c.other||c.other===c.who||!ownerCallPeople(data[2]).includes(c.other)))return 'pair '+data[0];if(c.who&&!ownerCallPeople(data[1]).includes(c.who))return 'role '+data[0];}
    return true;})()`), true);
});

test('a fine takes morale and adds cash; letting it slide costs everyone else', () => {
  assert.equal(run(`(()=>{fullCrew();crewMembers().forEach(m=>m.morale=70);const [a,b]=game.hiredDrivers;const cash=game.money;
    game.ownerCall={id:'d1',who:a.driverId};if(!decideOwnerCall(0)||a.morale!==42||b.morale!==70||game.money!==cash+1500||game.ownerCall)return 'fine';
    if(decideOwnerCall(0)!==null)return 'twice';
    game.ownerCall={id:'d1',who:a.driverId};decideOwnerCall(1);return a.morale===42&&b.morale===61&&game.staff.every(s=>s.morale===61)&&game.money===cash+1500;})()`), true);
});

test('cash follows the series, costs need the money, and team morale falls back to reputation', () => {
  assert.equal(run(`(()=>{buyCar('Two');hireDriver('drv02',game.cars[1].id);const h=game.hiredDrivers[0];game.currentSeries=2;if(ownerCallCash(1500)!==7500)return 'scale';game.currentSeries=0;
    game.reputation=50;game.ownerCall={id:'d1',who:h.driverId};if(!ownerCallChips(openOwnerCall().choices[1][1],openOwnerCall()).some(([t])=>t==='Reputation −3'))return 'chip';decideOwnerCall(1);if(game.reputation!==47)return 'rep '+game.reputation;
    game.money=100;game.ownerCall={id:'d8',who:h.driverId};if(decideOwnerCall(0)!==null||game.money!==100||!game.ownerCall)return 'afford';return !!decideOwnerCall(1);})()`), true);
});

test('every choice in every situation applies cleanly, including gambles and departures', () => {
  assert.equal(run(`(()=>{fullCrew();const clean=JSON.stringify(game);for(const data of OWNER_CALLS)for(let i=0;i<data.length-4;i++)for(let seed=1;seed<7;seed++){
      game=JSON.parse(clean);game.crewSeed=seed*99991;const [id,who,other]=data;const call={id};
      if(who!=='owner'&&who!=='team'){const a=ownerCallPeople(who)[0];call.who=crewKey(a);if(other)call.other=crewKey(ownerCallPeople(other).find(b=>b!==a));}
      game.ownerCall=call;const result=decideOwnerCall(i);if(!result)return id+' refused';if(data[4+i][1].g&&!(result.text&&result.chips.length))return id+' no outcome';
      if(/NaN|undefined|null,null/.test(JSON.stringify([game.money,game.reputation,game.playerSkill,crewMembers()]))||![game.money,game.reputation,game.playerSkill].every(Number.isFinite))return id+' broke';
      if(!crewMembers().every(m=>m.morale>=0&&m.morale<=100))return id+' morale';}
    return true;})()`), true);
});

test('a waiting call and departures survive a save, and older saves gain morale', () => {
  assert.equal(run(`(()=>{fullCrew();const h=game.hiredDrivers[0];game.ownerCall={id:'d1',who:h.driverId};game.pendingQuits=[game.staff[0].id];crewMembers().forEach(m=>delete m.morale);
    saveToSlot(0);game=null;if(!loadFromSlot(0))return 'load';return openOwnerCall().a==='Maria'&&game.pendingQuits.length===1&&game.hiredDrivers[0].morale===85&&game.staff.every(s=>s.morale===75);})()`), true);
});
