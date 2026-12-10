// ============================================================
// STOCK CAR EMPIRE - Game Data Constants
// ============================================================

// Preferences persist across difficulty changes; easy modes always mask them.
function raceFeatureRules(difficulty, preferences = {}) {
  const eligible=['semipro','pro','allout'].includes(difficulty);
  return {crashes:eligible && preferences.crashes!==false,damage:eligible && preferences.damage!==false};
}

// Car numbers are kept as text so 7 and 07 stay different cars.
// Valid: 1-99, plus 01-09. Older saves hold plain integers; String() keeps them valid.
const CAR_NUMBER_PATTERN = /^(?:[1-9][0-9]?|0[1-9])$/;
const CAR_NUMBER_RULE = 'Use a number from 1 to 99, or 01 to 09.';
function normalizeCarNumber(value) {
  const text = String(value ?? '').trim();
  return CAR_NUMBER_PATTERN.test(text) ? text : null;
}
function carNumberKey(value) { return String(value ?? ''); }
// Number fields stop at two digits while typing and accept digits only.
function limitCarNumberInput(input) {
  const digits = String(input.value || '').replace(/\D/g, '').slice(0, 2);
  if (input.value !== digits) input.value = digits;
  return digits;
}
function carNumberInputAttrs() {
  return 'type="text" inputmode="numeric" maxlength="2" pattern="[0-9]*" autocomplete="off" spellcheck="false"';
}
// First free number from 1 upward, skipping every number already used.
function freeCarNumber(used, start = 1) {
  const taken = new Set([...used].map(carNumberKey));
  for (let n = start; n <= 99; n++) if (!taken.has(String(n))) return String(n);
  for (let n = 1; n <= 9; n++) if (!taken.has('0' + n)) return '0' + n;
  return null;
}

const GRAPHICS_PRESETS = ['low', 'medium', 'high'];

function normalizeGraphicsPreset(value) {
  return GRAPHICS_PRESETS.includes(value) ? value : 'medium';
}

function raceGraphicsPreset() {
  try {
    return normalizeGraphicsPreset(localStorage.getItem('sce_graphics_preset'));
  } catch (_) {
    return 'medium';
  }
}

const RACE_LENGTHS = [
  {id:'short',label:'Short',scale:.75},
  {id:'standard',label:'Normal',scale:1},
  {id:'long',label:'Long',scale:1.5},
];
function raceLengthOption(id) {
  if (id === 'shortest' || id === 'shorter') id = 'short';
  if (id === 'longer' || id === 'longest') id = 'long';
  return RACE_LENGTHS.find(option => option.id === id) || RACE_LENGTHS[1];
}

const SERIES = [
  {
    id: 'grassroots',
    name: 'Grassroots Cup',
    shortName: 'GRC',
    level: 0,
    racesPerSeason: 18,
    carClass: 'stock',
    entryFee: 500,
    prize: [15000,11000,8500,7000,6000,5200,4500,3900,3400,3000,2600,2200,1900,1600,1300,1000,800,600,400,300],
    points: [37,27,22,17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1],
    promotionSpots: 3,
    relegationSpots: 0,
    fieldSize: 20,
    color: '#3fb950',
    description: 'Entry-level racing on small ovals and short tracks.'
  },
  {
    id: 'challenger',
    name: 'Challenger Series',
    shortName: 'CS',
    level: 1,
    racesPerSeason: 26,
    carClass: 'modified',
    entryFee: 2500,
    prize: [25000,18000,14000,11000,9000,8000,7000,6000,5500,5000,4500,4000,3500,3000,2500,2000,1500,1000,750,500,400,300,250,200,150,100],
    points: [43,33,28,23,22,21,20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1],
    promotionSpots: 3,
    relegationSpots: 3,
    fieldSize: 26,
    color: '#58a6ff',
    description: 'Mid-level series with bigger tracks and higher stakes.'
  },
  {
    id: 'premier',
    name: 'Premier Cup Series',
    shortName: 'PCS',
    level: 2,
    racesPerSeason: 36,
    carClass: 'premier',
    entryFee: 12000,
    prize: [200000,150000,120000,100000,85000,75000,65000,55000,50000,45000,40000,36000,32000,28000,25000,22000,20000,18000,16000,14000,12000,10000,8000,6000,4000,3000,2000,1500,1000,750,600,500,400,300,200,100,100,100,100,100],
    points: [60,50,45,40,39,38,37,36,35,34,33,32,31,30,29,28,27,26,25,24,23,22,21,20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1],
    promotionSpots: 0,
    relegationSpots: 3,
    fieldSize: 40,
    color: '#e3b341',
    description: 'The pinnacle of stock car racing. The biggest stages, biggest money.'
  }
];

const TRACKS = [
  // Entry series tracks
  { id: 't01', name: 'Thunder Creek Speedway',   type: 'short_oval',    length: 0.5,  series: [0,1],   speedW: 0.7, handW: 1.3, laps: 200 },
  { id: 't02', name: 'Pinewood Raceway',          type: 'short_oval',    length: 0.75, series: [0,1],   speedW: 0.8, handW: 1.2, laps: 160 },
  { id: 't03', name: 'Blue Ridge Circuit',        type: 'road_course',   length: 1.8,  series: [0,1,2], speedW: 0.8, handW: 1.2, laps: 65  },
  { id: 't04', name: 'Lakeside Speedway',         type: 'intermediate',  length: 1.5,  series: [0,1,2], speedW: 1.0, handW: 1.0, laps: 200 },
  { id: 't05', name: 'Capital Motor Speedway',    type: 'intermediate',  length: 1.0,  series: [0,1],   speedW: 0.95,handW: 1.05,laps: 250 },
  { id: 't06', name: 'Riverside Short Track',     type: 'short_oval',    length: 0.5,  series: [0],     speedW: 0.7, handW: 1.3, laps: 200 },
  { id: 't07', name: 'Dusty Creek Speedway',      type: 'short_oval',    length: 0.625,series: [0,1],   speedW: 0.75,handW: 1.25,laps: 180 },
  { id: 't08', name: 'Valley Fairgrounds Oval',   type: 'short_oval',    length: 0.4,  series: [0],     speedW: 0.65,handW: 1.35,laps: 250 },
  // Challenger & Premier tracks
  { id: 't09', name: 'Southland Motor Speedway',  type: 'intermediate',  length: 1.5,  series: [1,2],   speedW: 1.0, handW: 1.0, laps: 200 },
  { id: 't10', name: 'Gateway International',     type: 'intermediate',  length: 2.0,  series: [1,2],   speedW: 1.1, handW: 0.95,laps: 160 },
  { id: 't11', name: 'Coastal Road Circuit',      type: 'road_course',   length: 2.4,  series: [1,2],   speedW: 0.85,handW: 1.2, laps: 60  },
  { id: 't12', name: 'Midwest Speedway',          type: 'intermediate',  length: 1.5,  series: [1,2],   speedW: 1.0, handW: 1.0, laps: 200 },
  { id: 't13', name: 'Heritage Raceway',          type: 'intermediate',  length: 1.33, series: [1,2],   speedW: 0.97,handW: 1.03,laps: 220 },
  { id: 't14', name: 'Mountainview Speedway',     type: 'intermediate',  length: 1.5,  series: [1,2],   speedW: 1.0, handW: 1.0, laps: 200 },
  // Premier only
  { id: 't15', name: 'Eagle Superspeedway',       type: 'superspeedway', length: 2.5,  series: [2],     speedW: 1.35,handW: 0.75,laps: 200 },
  { id: 't16', name: 'National Motor Speedway',   type: 'superspeedway', length: 2.66, series: [2],     speedW: 1.4, handW: 0.7, laps: 188 },
  { id: 't17', name: 'Grand Prix Circuit',        type: 'road_course',   length: 3.0,  series: [2],     speedW: 0.8, handW: 1.3, laps: 55  },
  { id: 't18', name: 'Premier Oval Classic',      type: 'intermediate',  length: 1.5,  series: [2],     speedW: 1.0, handW: 1.0, laps: 200 },
  { id: 't19', name: 'Diamond State Speedway',    type: 'intermediate',  length: 1.0,  series: [2],     speedW: 0.95,handW: 1.05,laps: 300 },
  { id: 't20', name: 'Sunset Superspeedway',      type: 'superspeedway', length: 2.5,  series: [2],     speedW: 1.35,handW: 0.75,laps: 200 },
  { id: 'oasis-speedway', name: 'Oasis Speedway', type: 'intermediate', length: 1.5, series: [1], speedW: 1, handW: 1, laps: 200, finaleOnly: true },
  { id: 'southwest-florida-speedway', name: 'Southwest Florida Speedway', type: 'intermediate', length: 1.5, series: [2], speedW: 1, handW: 1, laps: 200, finaleOnly: true },
];

// ─── Upgrades ────────────────────────────────────────────────
// Three tiers, and you may fit at most MAX_PER_TIER parts from each one.
// A tier only opens once the tier below it is full, so every purchase is a
// real choice instead of a checklist you eventually buy out.
const MAX_PER_TIER = 3;

const UPGRADE_TIERS = [
  { tier: 1, name: 'Foundation',  blurb: 'Bolt-on basics. Cheap gains to get the car competitive.' },
  { tier: 2, name: 'Performance', blurb: 'Serious hardware. Bigger gains, bigger invoices.' },
  { tier: 3, name: 'Elite',       blurb: 'Factory-level programmes reserved for front-running teams.' },
];

// base = price for the entry-level Stock Car; higher classes scale it up.
// Five options per tier but only three slots (more with a Data Analyst), so
// there is always something left on the table.
const UPGRADE_POOL = [
  // Tier 1
  { id: 'engine_tune', tier: 1, name: 'Engine Tune',         base: 3500, effect: { speed: 8 } },
  { id: 'susp_kit',    tier: 1, name: 'Suspension Kit',       base: 2800, effect: { handling: 9 } },
  { id: 'rel_package', tier: 1, name: 'Reliability Package',  base: 2200, effect: { reliability: 12 } },
  { id: 'race_brakes', tier: 1, name: 'Racing Brakes',        base: 3200, effect: { handling: 7, reliability: 5 } },
  { id: 'ballast_kit', tier: 1, name: 'Ballast Kit',          base: 2600, effect: { handling: 6, speed: 3 } },
  // Tier 2
  { id: 'perf_engine', tier: 2, name: 'Performance Engine',   base: 9500, effect: { speed: 14 } },
  { id: 'aero_pkg',    tier: 2, name: 'Aero Package',         base: 6800, effect: { speed: 5, handling: 6 } },
  { id: 'data_sys',    tier: 2, name: 'Data Analytics',       base: 7400, effect: { speed: 4, handling: 4, reliability: 4 } },
  { id: 'gearbox',     tier: 2, name: 'Close-Ratio Gearbox',  base: 6200, effect: { speed: 7, handling: 3 } },
  { id: 'cooling_pkg', tier: 2, name: 'Cooling Package',      base: 5800, effect: { reliability: 9, speed: 3 } },
  // Tier 3
  { id: 'wind_tunnel', tier: 3, name: 'Wind Tunnel Program',  base: 16000, effect: { speed: 9, handling: 6 } },
  { id: 'chassis_jig', tier: 3, name: 'Chassis Jig',          base: 14000, effect: { handling: 11, reliability: 4 } },
  { id: 'sim_program', tier: 3, name: 'Simulator Program',    base: 15000, effect: { speed: 6, handling: 6, reliability: 5 } },
  { id: 'pit_package', tier: 3, name: 'Pit Crew Package',     base: 12000, effect: { reliability: 14 } },
  { id: 'shaker_rig',  tier: 3, name: 'Seven-Post Rig',       base: 17000, effect: { handling: 8, speed: 5, reliability: 3 } },
];

function buildUpgrades(mult) {
  return UPGRADE_POOL.map(u => ({
    id: u.id, tier: u.tier, name: u.name, effect: u.effect,
    cost: Math.round(u.base * mult / 100) * 100,
  }));
}

// How many parts from a given tier are fitted to this car
function tierInstalled(car, tier, cls) {
  const list = (cls || CAR_CLASSES[car.classId]).upgrades;
  return (car.appliedUpgrades || []).filter(id => {
    const u = list.find(x => x.id === id);
    return u && u.tier === tier;
  }).length;
}

// A tier is available once the one below it has its base three parts fitted.
// Analyst slots are a bonus on top, so hiring one never re-locks a later tier.
function tierUnlocked(car, tier, cls) {
  if (tier <= 1) return true;
  return tierInstalled(car, tier - 1, cls) >= MAX_PER_TIER;
}

const CAR_CLASSES = {
  stock: {
    name: 'Stock Car',
    description: 'Entry-level cars for the Grassroots Cup',
    buyCost: 18000,
    sellValue: 9000,
    repairCostPerPoint: 72,
    baseStats: { speed: 42, handling: 45, reliability: 58 },
    upgrades: buildUpgrades(1)
  },
  modified: {
    name: 'Modified Car',
    description: 'Higher-spec cars for the Challenger Series',
    buyCost: 70000,
    sellValue: 35000,
    repairCostPerPoint: 270,
    baseStats: { speed: 62, handling: 62, reliability: 58 },
    upgrades: buildUpgrades(3.4)
  },
  premier: {
    name: 'Premier Car',
    description: 'Top-of-the-line cars for the Premier Cup Series',
    buyCost: 380000,
    sellValue: 190000,
    repairCostPerPoint: 1350,
    baseStats: { speed: 80, handling: 80, reliability: 65 },
    upgrades: buildUpgrades(15)
  }
};

const STAFF_TYPES = [
  {
    id: 'crew_chief',
    name: 'Crew Chief',
    description: 'Improves strategy and performance in simulated races. Does not award finishing positions in driven races.',
    weeklyCost: [1800, 3500, 7000],
    bonus: 'Improved starting position and performance',
    max: 1
  },
  {
    id: 'engineer',
    name: 'Race Engineer',
    description: 'Finds setup improvements for simulated races.',
    weeklyCost: [1400, 2800, 5500],
    bonus: 'Improves simulated setup score',
    max: 2
  },
  {
    id: 'mechanic',
    name: 'Race Mechanic',
    description: 'Reduces repair costs. The best mechanic discount applies.',
    weeklyCost: [900, 1800, 3600],
    bonus: '25% discount on all repair costs',
    max: 3
  },
  {
    id: 'data_analyst',
    name: 'Data Analyst',
    description: 'Pores over practice data to find the quick way round, and identifies extra parts your crew can fit.',
    weeklyCost: [1600, 3200, 6400],
    bonus: 'Stronger qualifying and extra upgrade slots per tier',
    max: 2
  },
  {
    id: 'commercial_director',
    name: 'Commercial Director',
    description: 'Works the paddock and the boardroom, opening room on the car for more backers than you could land alone.',
    weeklyCost: [2200, 4400, 8800],
    bonus: 'Better sponsorship approaches and contract income',
    max: 2
  }
];

// Named support staff. Salaries use the role's series rate; signing costs four salaries.
// Effects are explicit rather than derived from OVR, allowing different specialties.
const STAFF_CANDIDATES = [
  {id:'chief01',typeId:'crew_chief',name:'Owen Brooks',overall:60,pay:.55,effects:{simulation:1}},
  {id:'chief02',typeId:'crew_chief',name:'Denise Carter',overall:70,pay:.75,effects:{simulation:1.5}},
  {id:'chief03',typeId:'crew_chief',name:'Marcus Reed',overall:79,pay:1,effects:{simulation:2}},
  {id:'chief04',typeId:'crew_chief',name:'Elena Price',overall:87,pay:1.35,effects:{simulation:2.5}},
  {id:'chief05',typeId:'crew_chief',name:'Victor Hayes',overall:95,pay:1.9,effects:{simulation:3}},
  {id:'engineer01',typeId:'engineer',name:'Noah Bennett',overall:60,pay:.55,effects:{simulation:1}},
  {id:'engineer02',typeId:'engineer',name:'Maya Foster',overall:70,pay:.75,effects:{simulation:1.5}},
  {id:'engineer03',typeId:'engineer',name:'Adrian Cole',overall:79,pay:1,effects:{simulation:2}},
  {id:'engineer04',typeId:'engineer',name:'Sienna Walsh',overall:87,pay:1.35,effects:{simulation:3}},
  {id:'engineer05',typeId:'engineer',name:'Julian Mercer',overall:95,pay:1.9,effects:{simulation:4}},
  {id:'mechanic01',typeId:'mechanic',name:'Eli Turner',overall:60,pay:.55,effects:{repairDiscount:.12}},
  {id:'mechanic02',typeId:'mechanic',name:'Rosa Delgado',overall:70,pay:.75,effects:{repairDiscount:.18}},
  {id:'mechanic03',typeId:'mechanic',name:'Byron Hill',overall:99,pay:1,effects:{repairDiscount:.25}},
  {id:'mechanic04',typeId:'mechanic',name:'Claire Dawson',overall:87,pay:1.35,effects:{repairDiscount:.30}},
  {id:'mechanic05',typeId:'mechanic',name:'Travis Morgan',overall:95,pay:1.9,effects:{repairDiscount:.35}},
  {id:'analyst01',typeId:'data_analyst',name:'Leah Grant',overall:60,pay:.55,effects:{qualifying:3,upgradeSlots:1,simulation:.5}},
  {id:'analyst02',typeId:'data_analyst',name:'Isaac Moore',overall:70,pay:.75,effects:{qualifying:5,upgradeSlots:1,simulation:1}},
  {id:'analyst03',typeId:'data_analyst',name:'Nina Patel',overall:79,pay:1,effects:{qualifying:7,upgradeSlots:1,simulation:2}},
  {id:'analyst04',typeId:'data_analyst',name:'Theo Lawson',overall:87,pay:1.35,effects:{qualifying:8,upgradeSlots:2,simulation:2.25}},
  {id:'analyst05',typeId:'data_analyst',name:'Grayson Fortenberry',overall:95,pay:1.9,effects:{qualifying:9,upgradeSlots:2,simulation:2.5}},
  {id:'director01',typeId:'commercial_director',name:'Ben Wallace',overall:60,pay:.55,effects:{approachBonus:.05,sponsorBonus:.02}},
  {id:'director02',typeId:'commercial_director',name:'Camila Ross',overall:70,pay:.75,effects:{approachBonus:.08,sponsorBonus:.04}},
  {id:'director03',typeId:'commercial_director',name:'Miles Sutton',overall:79,pay:1,effects:{approachBonus:.11,sponsorBonus:.06}},
  {id:'director04',typeId:'commercial_director',name:'Paige Ellis',overall:87,pay:1.35,effects:{approachBonus:.14,sponsorBonus:.08}},
  {id:'director05',typeId:'commercial_director',name:'Dominic Blake',overall:95,pay:1.9,effects:{approachBonus:.18,sponsorBonus:.10}},
];
const ANALYST_QUALI_BONUS = 7;
// Crew morale runs 0 to 100. At neutral nothing changes; below the quit line a
// driver or staff member may leave after any race.
const MORALE_NEUTRAL = 75;
const MORALE_QUIT = 20;
const ANALYST_TIER_SLOTS = 1;
const LEGACY_STAFF_EFFECTS = {
  crew_chief:{simulation:2}, engineer:{simulation:2}, mechanic:{repairDiscount:.25},
  data_analyst:{qualifying:7,upgradeSlots:1,simulation:2}, commercial_director:{approachBonus:.11,sponsorBonus:.06},
};
// Contracts store the effects agreed at signing. Morale and growth on the job
// scale them live; upgrade slots are whole numbers and never change.
function staffEffects(member) {
  const base = member.effects || LEGACY_STAFF_EFFECTS[member.typeId] || {};
  const scale = staffEffectScale(member);
  if (scale === 1) return base;
  return Object.fromEntries(Object.entries(base).map(([key, value]) =>
    [key, key === 'upgradeSlots' ? value : Math.round(value * scale * 1e4) / 1e4]));
}
function staffEffectScale(member) {
  const gap = Number.isFinite(member.morale) ? member.morale - MORALE_NEUTRAL : 0;
  const growth = Math.max(0, (member.overall || 0) - (member.startOverall ?? member.overall ?? 0));
  return 1 + gap * (gap > 0 ? .006 : .004) + growth * .01;
}
function staffTotal(effect, typeId) {
  const members = typeof game !== 'undefined' && game ? game.staff || [] : [];
  const selected = members.filter(s => !typeId || s.typeId === typeId);
  // Engineer setup was historically a single team benefit, even with two hires.
  if (effect === 'simulation') {
    const engineers = selected.filter(s=>s.typeId==='engineer');
    return selected.filter(s=>s.typeId!=='engineer').reduce((n,s)=>n+(staffEffects(s)[effect] || 0),0)
      + Math.max(0,...engineers.map(s=>staffEffects(s)[effect] || 0));
  }
  return selected.reduce((sum,s) => sum + (staffEffects(s)[effect] || 0), 0);
}
function analystCount() { return (typeof game !== 'undefined' && game?.staff || []).filter(s=>s.typeId==='data_analyst').length; }
function tierCapacity() { return MAX_PER_TIER + staffTotal('upgradeSlots'); }
function staffRepairDiscount() {
  return Math.max(0,...(game.staff || []).map(s=>staffEffects(s).repairDiscount || 0));
}
function staffSalary(candidate, series = game.currentSeries) {
  return Math.round(STAFF_TYPES.find(t=>t.id===candidate.typeId).weeklyCost[series] * candidate.pay);
}
function staffBenefitText(member) {
  const e = { ...staffEffects(member) };
  // Whole contracts read as signed; once morale moves them, one decimal is enough.
  if (staffEffectScale(member) !== 1) for (const key of ['qualifying', 'simulation']) if (e[key]) e[key] = Math.round(e[key] * 10) / 10;
  if (member.typeId === 'mechanic') return `${Math.round(e.repairDiscount*100)}% repair discount (best mechanic applies)`;
  if (member.typeId === 'data_analyst') return `+${e.upgradeSlots} upgrade slot${e.upgradeSlots===1?'':'s'} per tier · +${e.qualifying} qualifying score · +${e.simulation} simulated setup`;
  if (member.typeId === 'commercial_director') return `+${Math.round((e.approachBonus||0)*100)} points approach chance (best applies) · +${Math.round((e.sponsorBonus||0)*100)}% new contract income`;
  return `+${e.simulation} simulated ${member.typeId==='crew_chief'?'strategy':'setup'} score${member.typeId==='engineer'?' (best engineer applies)':''}`;
}

const HIREABLE_DRIVERS = [
  { id: 'drv01', name: 'Jake Rivers',              skill: 88, potential: 95, aggression: 75, morale: 80, weeklyCost: 9000, minReputation: 65 },
  { id: 'drv02', name: 'Maria Santos',             skill: 68, potential: 80, aggression: 50, morale: 85, weeklyCost: 2900 },
  { id: 'drv03', name: 'Bobby "Flash" Thompson',   skill: 65, potential: 76, aggression: 82, morale: 70, weeklyCost: 2500 },
  { id: 'drv04', name: 'Tommy Keane',              skill: 54, potential: 68, aggression: 58, morale: 90, weeklyCost: 1600 },
  { id: 'drv05', name: 'Sandra Lee',               skill: 76, potential: 89, aggression: 48, morale: 88, weeklyCost: 4500 },
  { id: 'drv06', name: 'Dave "Rocket" Morrison',   skill: 70, potential: 79, aggression: 78, morale: 72, weeklyCost: 3200 },
  { id: 'drv07', name: 'Cal Johnson',              skill: 61, potential: 72, aggression: 55, morale: 82, weeklyCost: 2100 },
  { id: 'drv08', name: 'Rico Valdez',              skill: 81, potential: 91, aggression: 68, morale: 75, weeklyCost: 5500 },
  { id: 'drv09', name: 'Tina Park',               skill: 56, potential: 71, aggression: 42, morale: 95, weeklyCost: 1500 },
  { id: 'drv10', name: 'Frank "Bull" Dawson',      skill: 64, potential: 72, aggression: 90, morale: 65, weeklyCost: 2600 },
  { id: 'drv11', name: 'Lisa Chen',               skill: 74, potential: 90, aggression: 58, morale: 85, weeklyCost: 4000 },
  { id: 'drv12', name: 'Steve Hartley',            skill: 59, potential: 68, aggression: 62, morale: 78, weeklyCost: 2000 },
  { id: 'drv13', name: 'Anita Ramos',              skill: 78, potential: 91, aggression: 55, morale: 82, weeklyCost: 4800 },
  { id: 'drv14', name: 'Derek "Ice" Simmons',      skill: 83, potential: 91, aggression: 44, morale: 80, weeklyCost: 6000 },
  { id: 'drv15', name: 'Pat O\'Brien',             skill: 63, potential: 70, aggression: 70, morale: 75, weeklyCost: 2400 },
  { id: 'drv16', name: 'Eli Mercer', skill: 48, potential: 59, aggression: 40, morale: 70, weeklyCost: 900, minReputation: 0 },
  { id: 'drv17', name: 'Naomi Brooks', skill: 55, potential: 73, aggression: 51, morale: 73, weeklyCost: 1400, minReputation: 0 },
  { id: 'drv18', name: 'Lucas Vega', skill: 62, potential: 74, aggression: 62, morale: 76, weeklyCost: 2400, minReputation: 0 },
  { id: 'drv19', name: 'Amara Reid', skill: 69, potential: 84, aggression: 73, morale: 79, weeklyCost: 3900, minReputation: 0 },
  { id: 'drv20', name: 'Owen Fletcher', skill: 76, potential: 84, aggression: 84, morale: 82, weeklyCost: 5900, minReputation: 0 },
  { id: 'drv21', name: 'Sofia Navarro', skill: 83, potential: 92, aggression: 49, morale: 85, weeklyCost: 8400, minReputation: 60 },
  { id: 'drv22', name: 'Miles Benton', skill: 90, potential: 95, aggression: 60, morale: 88, weeklyCost: 11400, minReputation: 81 },
  { id: 'drv23', name: 'Jade Collins', skill: 54, potential: 68, aggression: 71, morale: 91, weeklyCost: 1300, minReputation: 0 },
  { id: 'drv24', name: 'Theo Bishop', skill: 61, potential: 80, aggression: 82, morale: 94, weeklyCost: 2200, minReputation: 0 },
  { id: 'drv25', name: 'Isabel Cruz', skill: 68, potential: 78, aggression: 47, morale: 71, weeklyCost: 3600, minReputation: 0 },
  { id: 'drv26', name: 'Nolan Avery', skill: 75, potential: 88, aggression: 58, morale: 74, weeklyCost: 5600, minReputation: 0 },
  { id: 'drv27', name: 'Maya Sterling', skill: 82, potential: 93, aggression: 69, morale: 77, weeklyCost: 8000, minReputation: 57 },
  { id: 'drv28', name: 'Felix Duarte', skill: 89, potential: 96, aggression: 80, morale: 80, weeklyCost: 10900, minReputation: 78 },
  { id: 'drv29', name: 'Erin West', skill: 53, potential: 61, aggression: 45, morale: 83, weeklyCost: 1200, minReputation: 0 },
  { id: 'drv30', name: 'Adrian Vale', skill: 60, potential: 75, aggression: 56, morale: 86, weeklyCost: 2100, minReputation: 0 },
  { id: 'drv31', name: 'Nia Coleman', skill: 67, potential: 79, aggression: 67, morale: 89, weeklyCost: 3400, minReputation: 0 },
  { id: 'drv32', name: 'Callum Price', skill: 74, potential: 90, aggression: 78, morale: 92, weeklyCost: 5300, minReputation: 0 },
  { id: 'drv33', name: 'Lucia Bennett', skill: 81, potential: 89, aggression: 43, morale: 95, weeklyCost: 7600, minReputation: 54 },
  { id: 'drv34', name: 'Marcus Hale', skill: 88, potential: 94, aggression: 54, morale: 72, weeklyCost: 10500, minReputation: 75 },
  { id: 'drv35', name: 'Keira Sullivan', skill: 52, potential: 66, aggression: 65, morale: 75, weeklyCost: 1200, minReputation: 0 },
  { id: 'drv36', name: 'Ethan Ross', skill: 59, potential: 70, aggression: 76, morale: 78, weeklyCost: 1900, minReputation: 0 },
  { id: 'drv37', name: 'Zara Quinn', skill: 66, potential: 84, aggression: 41, morale: 81, weeklyCost: 3200, minReputation: 0 },
  { id: 'drv38', name: 'Julian Hayes', skill: 73, potential: 83, aggression: 52, morale: 84, weeklyCost: 5000, minReputation: 0 },
  { id: 'drv39', name: 'Leah Morgan', skill: 80, potential: 94, aggression: 63, morale: 87, weeklyCost: 7300, minReputation: 51 },
  { id: 'drv40', name: 'Connor Ellis', skill: 87, potential: 93, aggression: 74, morale: 90, weeklyCost: 10000, minReputation: 72 },
  { id: 'drv41', name: 'Priya Shah', skill: 51, potential: 71, aggression: 85, morale: 93, weeklyCost: 1100, minReputation: 0 },
  { id: 'drv42', name: 'Dante Flores', skill: 58, potential: 70, aggression: 50, morale: 70, weeklyCost: 1800, minReputation: 0 },
  { id: 'drv43', name: 'Freya Lawson', skill: 65, potential: 81, aggression: 61, morale: 73, weeklyCost: 3000, minReputation: 0 },
  { id: 'drv44', name: 'Gabriel Reed', skill: 72, potential: 82, aggression: 72, morale: 76, weeklyCost: 4700, minReputation: 0 },
  { id: 'drv45', name: 'Vivian Scott', skill: 79, potential: 91, aggression: 83, morale: 79, weeklyCost: 6900, minReputation: 48 },
  { id: 'drv46', name: 'Blake Moon', skill: 91, potential: 99, aggression: 72, morale: 86, weeklyCost: 12000, minReputation: 82 },
];

const AI_TEAM_TEMPLATES = [
  { name: 'Apex Motorsports',        color: '#e74c3c', aggression: 0.70, basePower: 0.60 },
  { name: 'Blue Thunder Racing',     color: '#3498db', aggression: 0.60, basePower: 0.55 },
  { name: 'Green Machine Racing',    color: '#2ecc71', aggression: 0.50, basePower: 0.48 },
  { name: 'Golden Eagle Motors',     color: '#f39c12', aggression: 0.65, basePower: 0.58 },
  { name: 'Black Diamond Racing',    color: '#9b59b6', aggression: 0.75, basePower: 0.62 },
  { name: 'Ironclad Racing',         color: '#95a5a6', aggression: 0.55, basePower: 0.50 },
  { name: 'Sunrise Motorsports',     color: '#e67e22', aggression: 0.60, basePower: 0.52 },
  { name: 'Coastal Speed Team',      color: '#1abc9c', aggression: 0.50, basePower: 0.46 },
  { name: 'Mountain Peak Racing',    color: '#d35400', aggression: 0.70, basePower: 0.56 },
  { name: 'Valley Speedworks',       color: '#8e44ad', aggression: 0.65, basePower: 0.54 },
  { name: 'Frontier Racing',         color: '#c0392b', aggression: 0.68, basePower: 0.57 },
  { name: 'Liberty Motorsports',     color: '#2980b9', aggression: 0.55, basePower: 0.49 },
  { name: 'Thunder Road Racing',     color: '#27ae60', aggression: 0.72, basePower: 0.61 },
  { name: 'Highline Racing Co.',     color: '#f1c40f', aggression: 0.60, basePower: 0.53 },
  { name: 'Redline Performance',     color: '#e8001d', aggression: 0.78, basePower: 0.63 },
  { name: 'Pacific Speed Lab',       color: '#16a085', aggression: 0.52, basePower: 0.47 },
  { name: 'Heartland Motorsports',   color: '#7f8c8d', aggression: 0.58, basePower: 0.51 },
  { name: 'Summit Racing Group',     color: '#d4ac0d', aggression: 0.62, basePower: 0.55 },
  { name: 'Vortex Speed Co.',        color: '#a569bd', aggression: 0.66, basePower: 0.56 },
  { name: 'Cardinal Racing',         color: '#cb4335', aggression: 0.64, basePower: 0.54 },
  { name: 'Nighthawk Motorsports',   color: '#1f618d', aggression: 0.69, basePower: 0.59 },
  { name: 'Desert Sun Racing',       color: '#d68910', aggression: 0.57, basePower: 0.50 },
  { name: 'Platinum Speed Works',    color: '#839192', aggression: 0.61, basePower: 0.53 },
  { name: 'Crimson Tide Racing',     color: '#922b21', aggression: 0.74, basePower: 0.60 },
  { name: 'Northern Star Racing',    color: '#154360', aggression: 0.53, basePower: 0.48 },
  { name: 'Lone Star Motorsports',   color: '#b7950b', aggression: 0.67, basePower: 0.57 },
  { name: 'Storm Chaser Racing',     color: '#4a235a', aggression: 0.71, basePower: 0.58 },
  { name: 'Pacific Crest Racing',    color: '#0e6655', aggression: 0.56, basePower: 0.49 },
  { name: 'Iron Horse Racing',       color: '#784212', aggression: 0.73, basePower: 0.61 },
  { name: 'Wildfire Motorsports',    color: '#ca6f1e', aggression: 0.76, basePower: 0.62 },
  { name: 'Silver Bullet Racing',    color: '#616a6b', aggression: 0.59, basePower: 0.52 },
  { name: 'Thunderbolt Speed Co.',   color: '#1a5276', aggression: 0.63, basePower: 0.55 },
  { name: 'Gold Rush Racing',        color: '#9a7d0a', aggression: 0.68, basePower: 0.58 },
  { name: 'Dark Horse Motorsports',  color: '#2e4057', aggression: 0.72, basePower: 0.60 },
  { name: 'Eagle Eye Racing',        color: '#1e8449', aggression: 0.55, basePower: 0.50 },
];

const AI_DRIVER_NAMES = [
  'Joshua Enright',
  'Alex Turner','Ryan Walsh','Chris Morales','Jordan Blake','Casey Quinn',
  'Taylor Frost','Morgan Hill','Drew Saunders','Quinn Barrett','Sam Kowalski',
  'Riley Cross','Austin Ward','Peyton Hayes','Cameron Knox','Jesse Briggs',
  'Avery Stone','Parker Holt','Logan Dean','Spencer Fox','Hunter Nash',
  'Dylan Carr','Reece Manning','Bryce Lawson','Cole Harmon','Tanner Boyd',
  'Wade Price','Grant Murphy','Cody Fisher','Seth Ellis','Trey Shaw',
  'Brady Grant','Evan Pierce','Zack Powell','Nate Gray','Troy Bell',
  'Lance Dunn','Kyle Steele','Dale Sutton','Rex Chambers','Ray Norris',
];

// ─── Difficulty ──────────────────────────────────────────────
// Beginner retains the relaxed pace. Each step up makes rivals quicker and
// more decisive, reduces player comeback assistance and demands a better run.
const DIFFICULTIES = [
  { id: 'beginner', name: 'Beginner',
    blurb: 'Relaxed pace and extra drafting help while you learn the pack.',
    aiSpeed: 1.00, aiPower: 1.00, aiAggro: 1.05, aiDraft: 1.05, rideLimit: 8, packPressure: 0.05, playerDraft: 1.12, playerCatchup: 1.00, racecraft: 0.05 },
  { id: 'amateur',  name: 'Amateur',
    blurb: 'The field keeps you honest. You have to work the draft.',
    aiSpeed: 1.02, aiPower: 1.08, aiAggro: 1.155, aiDraft: 1.05, rideLimit: 6, packPressure: 0.20, playerDraft: 1.02, playerCatchup: 0.90, racecraft: 0.40 },
  { id: 'semipro',  name: 'Semi-Pro',
    blurb: 'Fast racers who convert draft runs and defend their line.',
    aiSpeed: 1.035, aiPower: 1.15, aiAggro: 1.281, aiDraft: 1.05, rideLimit: 4, packPressure: 0.75, inPackHelp: 0.75, recoveryStart: 96, recoveryFull: 360, pursuitMargin: 4, playerDraft: 1.00, playerCatchup: 0.80, racecraft: 0.75 },
  { id: 'pro',      name: 'Pro',
    blurb: 'Everyone is fast, works the tow and holds their ground.',
    aiSpeed: 1.05, aiPower: 1.22, aiAggro: 1.386, aiDraft: 1.05, rideLimit: 3, packPressure: 1.00, inPackHelp: 0.65, recoveryStart: 88, recoveryFull: 340, pursuitMargin: 6, playerDraft: 1.00, playerCatchup: 0.70, lastPlaceBoost: 1.26, racecraft: 1.00 },
  { id: 'allout', name: 'All-Out',
    blurb: 'Relentless pace, ruthless drafting and almost no help. Expect to lose.',
    aiSpeed: 1.065, aiPower: 1.38, aiAggro: 1.85, aiDraft: 1.08, rideLimit: 1.5, packPressure: 1.00, inPackHelp: 0.50, recoveryStart: 80, recoveryFull: 320, pursuitMargin: 8, packRecovery: 1.15, playerDraft: 1.06, playerCatchup: 0.68, racecraft: 1.65 },
];

const DEFAULT_DIFFICULTY = 'beginner';

function difficultyById(id) {
  return DIFFICULTIES.find(d => d.id === id) || DIFFICULTIES[0];
}

// ─── Team size limits ────────────────────────────────────────
// A four-car operation is the biggest anyone fields.
const MAX_TEAM_CARS    = 4;
const MAX_HIRED_DRIVERS = 4;

// ─── Charity ─────────────────────────────────────────────────
// Giving back buys goodwill. Cost scales with the series you race in, the
// reputation gained tapers as you become well known, and you can only give
// once per race weekend so it cannot simply be bought to the top.
const CHARITY_CAUSES = [
  { id: 'ch_local',    name: 'Local Youth Racing Fund',
    blurb: 'Karting seats for kids who could never afford one.',
    mult: 0.35, rep: 3 },
  { id: 'ch_safety',   name: 'Driver Safety Foundation',
    blurb: 'Research into barriers, belts and better seats.',
    mult: 0.9,  rep: 6 },
  { id: 'ch_hospital', name: "Children's Hospital Appeal",
    blurb: 'The cause every driver in the garage puts their name to.',
    mult: 2.0,  rep: 11 },
];

function charityCost(cause, seriesLevel) {
  const series = SERIES[seriesLevel] || SERIES[0];
  return Math.round(series.prize[0] * cause.mult / 100) * 100;
}

// Reputation gained tapers hard as you approach the top
function charityRepGain(cause, currentRep) {
  const headroom = clamp((100 - currentRep) / 100, 0, 1);
  return Math.round(cause.rep * (0.25 + 0.75 * headroom) * 10) / 10;
}

// ─── Bank ────────────────────────────────────────────────────
// Borrow now, repay within `term` races. Miss the deadline and the balance
// starts compounding at LATE_RATE every race until it is cleared.
const LOAN_LATE_RATE = 0.09;   // per race, applied only after the term expires

const LOAN_OFFERS = [
  { id: 'ln_short', name: 'Short-Term Note', term: 4,  rate: 0.08, mult: 0.6,
    blurb: 'Small and quick. Cheapest interest, tightest deadline.' },
  { id: 'ln_std',   name: 'Standard Loan',   term: 8,  rate: 0.15, mult: 1.0,
    blurb: 'The usual deal. Reasonable size, reasonable window.' },
  { id: 'ln_long',  name: 'Long-Term Credit',term: 14, rate: 0.26, mult: 1.6,
    blurb: 'Biggest cheque and the most breathing room - you pay for both.' },
];

// Base borrowing power per series; reputation scales it up
const LOAN_BASE = [40000, 180000, 700000];

const RACE_EVENTS = {
  caution: [
    'Yellow flag! Debris on the backstretch.',
    'Caution is out! Spin in turn 3.',
    'Yellow flag for a multi-car incident.',
    'Caution period - oil on the track.',
    'Full course yellow for a stalled car.',
  ],
  leadChange: [
    '{car} takes the lead on lap {lap}!',
    '{car} surges to the front!',
    'Position change at the top - {car} leads!',
    '{car} makes a bold move for the lead!',
  ],
  crash: [
    '{car} hits the wall and is done for the day.',
    'Big crash - {car} is out of the race.',
    '{car} gets into the fence and retires.',
  ],
  pitStop: [
    '{car} dives into pit road for tires and fuel.',
    'Strategy call - {car} pits under green.',
    '{car} makes an early pit stop.',
  ],
  good: [
    'Your car is flying today!',
    'Great setup - you\'re gaining ground!',
    'The crew chief nailed the strategy.',
    'Your pit crew executes a lightning-fast stop.',
  ],
  bad: [
    'Loose wheel - you lose several positions!',
    'Tight handling is hurting your lap times.',
    'You brush the wall and fall back.',
    'A slow pit stop drops you behind.',
  ]
};

const QUICK_COLORS = ['#e8001d','#58a6ff','#3fb950','#e3b341','#f5f5f2','#a47ae8','#ff7e35','#252b33'];
