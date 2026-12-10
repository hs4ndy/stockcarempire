// The shop side of each screen: where the camera stands, what the signs say
// and what can be pointed at. Positions come from the anchors in each shop file.
const WIDE = '"Archivo Wide", "Arial Black", Arial, sans-serif';

const SHOP_VIEWS = {
  grassroots: {
    race: {eye: [-.35, 1.15, 5.5], at: [2.35, 1.15, -2.5], fov: 40, shift: .14},
    garage: {eye: [-.6, 1.15, -5.55], at: [2.5, .72, -1.6], fov: 44, shift: .26},
    team: {eye: [-4, 1.48, 2.5], at: [-4, 1.21, 7], fov: 43, shift: .30},
    office: {eye: [-3.45, 1.5, -3], at: [-4.7, 1, -6], fov: 44, shift: .22},
    sponsors: {eye: [-1.2, 1.7, -1.9], at: [-6.5, 2.1, -1.15], fov: 40, shift: .225},
    standings: {eye: [4.7, 2.36, 3.35], at: [4.7, 2.36, 7], fov: 35, shift: 0, rise: .024},
    trophies: {eye: [-5.1, 1.72, 4.62], at: [-6.32, 1.49, 4.96], fov: 36, shift: .20},
    desk: {min: [-5.75, 0, -6], max: [-3.8, 1.5, -4.5]},
  },
  challenger: {
    race: {eye: [-.7, 1.2, 5.7], at: [2.15, 1.25, -2.9], fov: 41, shift: .14},
    garage: {eye: [-.9, 1.15, -6.1], at: [2.3, .74, -2], fov: 44, shift: .26},
    team: {eye: [-2.95, 1.48, 3.1], at: [-2.95, 1.21, 7.6], fov: 43, shift: .30, follow: .6},
    office: {eye: [-4.1, 1.55, -3], at: [-5.3, 1, -6.4], fov: 46, shift: .20},
    sponsors: {eye: [-.5, 1.85, .25], at: [-7.35, 2.2, .25], fov: 40, shift: .185},
    standings: {eye: [5.25, 2.62, 3.3], at: [5.25, 2.62, 7.6], fov: 35, shift: 0, rise: .024},
    trophies: {eye: [-5.98, 2.2, 6.18], at: [-7.2, 1.97, 6.52], fov: 36, shift: .20, hide: ['plate']},
    desk: {min: [-6.6, 0, -6.5], max: [-4.3, 1.5, -4.4]},
  },
  premier: {
    race: {eye: [-.9, 1.3, 6.2], at: [2.2, 1.5, -3.3], fov: 42, shift: .14},
    garage: {eye: [-.95, 1.15, -6.6], at: [2.3, .74, -2.4], fov: 45, shift: .26},
    team: {eye: [-2.39, 1.48, 3.9], at: [-2.39, 1.21, 8.4], fov: 43, shift: .30, follow: .74},
    office: {eye: [-4.6, 1.6, -3], at: [-6, 1.05, -7], fov: 48, shift: .20},
    sponsors: {eye: [-1.4, 1.75, .95], at: [-8.6, 2.1, .95], fov: 40, shift: .2},
    standings: {eye: [5, 2.36, 3.64], at: [5, 2.36, 8.4], fov: 35, shift: 0, rise: .024},
    trophies: {eye: [-7.16, 2.44, 7.08], at: [-8.38, 2.21, 7.42], fov: 36, shift: .20, hide: ['plate']},
    desk: {min: [-7.6, 0, -6.9], max: [-5.2, 1.5, -4.8]},
  },
};

const shopViews = () => SHOP_VIEWS[SHOP_NAMES[shop.level]];
const slide = (view, from, to, k) => {
  const move = to.map((v, i) => (v - from[i]) * k);
  return {...view, eye: view.eye.map((v, i) => v + move[i]), at: view.at.map((v, i) => v + move[i])};
};

// Where the camera stands for a screen, following whatever is picked on it.
function shopView(where = shop.place) {
  const view = shopViews()[where], {lockers, trophies, banners} = scene.data.anchors, {bays} = scene.data;
  if (where === 'garage') return slide(view, [bays[0], 0, 0], [bays[shop.pick.garage] ?? bays[0], 0, 0], 1);
  if (where === 'team' && shop.tab.team === 'crew') return slide(view, lockers[view.home || 0].p, lockers[clamp(crewList().findIndex(c => c.key === shop.pick.team), 0, lockers.length - 1)].p, view.follow ?? .3);
  if (where === 'sponsors') return slide(view, banners[0].p, banners[Math.max(0, bannerDeals().findIndex(b => b.deal && b.deal.id === shop.pick.sponsors))].p, view.follow ?? .12);
  if (where === 'trophies' && shop.tab.trophies === 'case') {
    const to = slide(view, trophies[0].p, trophies[shop.pick.trophies % trophies.length].p, 1);
    if (trophyShelf()[shop.pick.trophies]?.kind !== 'championship') return to;
    return {...to, at: to.at.map((v, i) => v + (i === 1 ? .07 : 0)), eye: to.eye.map((v, i) => v + (v - to.at[i]) * .36)};
  }
  // On a phone the table is right below, so the board is shown from further back.
  if (where === 'standings' && narrow.matches) return {...view, eye: view.eye.map((v, i) => v + (v - view.at[i]) * .6), rise: 0};
  return view;
}

// ── Signs ────────────────────────────────────────────────
function fitText(c, text, width, size) {
  do c.font = `800 ${size}px ${WIDE}`; while (c.measureText(text).width > width && (size -= 2) > 10);
  return size;
}

function splitName(text) {
  const words = text.split(' ');
  let best = [text], worst = text.length;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')], long = Math.max(...pair.map(p => p.length));
    if (long < worst) { best = pair; worst = long; }
  }
  return best;
}

// Capitals centered in a box, on one line or two, whichever reads larger.
function signText(c, text, x, y, w, h, color) {
  const upper = text.toUpperCase(), one = Math.min(fitText(c, upper, w, h * .62), h * .62), lines = splitName(upper);
  const two = lines.length > 1 ? Math.min(...lines.map(l => fitText(c, l, w, h * .40))) : 0, use = two > one * 1.12 ? lines : [upper], size = use === lines ? two : one;
  c.font = `800 ${size}px ${WIDE}`;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  use.forEach((line, i) => c.fillText(line, x + w / 2, y + h / 2 + size * .36 + (i - (use.length - 1) / 2) * size * 1.06));
}

// One entry per banner on the wall: signed deals by size, then open slots, then the team's own.
function bannerDeals() {
  const room = sponsorshipCapacity(), list = [];
  for (const tier of ['primary', 'secondary', 'tertiary']) {
    const deals = tierContracts(tier);
    for (let i = 0; i < room[tier]; i++) list.push(deals[i] ? {tier, deal: deals[i]} : {tier, open: true});
  }
  // Looking at an offer hangs its banner in the open slot it would fill.
  const offer = shop.place === 'sponsors' && shop.tab.sponsors === 'offers' && game.sponsorship.offers.find(o => o.id === shop.pick.sponsors);
  const slot = offer && list.find(b => b.open && b.tier === sponsorCompany(offer.companyId).tier);
  if (slot) Object.assign(slot, {deal: offer, open: false, offer: true});
  return scene.data.anchors.banners.map((_, i) => list[i] || {});
}

const logoTone = {};
function logoArt(id) {
  const image = typeof _hoodLogoImages !== 'undefined' && _hoodLogoImages.get(id);
  if (!image?.complete || !image.naturalWidth) return null;
  if (!(id in logoTone)) {
    const c = Object.assign(document.createElement('canvas'), {width: 64, height: 36}).getContext('2d');
    c.drawImage(image, 0, 0, 64, 36);
    const data = c.getImageData(0, 0, 64, 36).data;
    let solid = 0, pale = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 140) { solid++; if (data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11 > 205) pale++; }
    logoTone[id] = pale > solid * .34 ? '#15181c' : '#efede6';
  }
  return {image, ground: logoTone[id]};
}

function paintBanner(c, w, h, {deal, open, offer}) {
  if (deal) {
    const company = sponsorCompany(deal.companyId), art = logoArt(company.id), {ground, ink} = brandColors(company);
    c.fillStyle = art?.ground || ground;
    c.fillRect(0, 0, w, h);
    if (art) {
      const k = Math.min(w * .90 / art.image.naturalWidth, h * .90 / art.image.naturalHeight);
      c.drawImage(art.image, (w - art.image.naturalWidth * k) / 2, (h - art.image.naturalHeight * k) / 2, art.image.naturalWidth * k, art.image.naturalHeight * k);
    } else signText(c, company.name, w * .07, 0, w * .86, h, ink);
    return;
  }
  const team = playerCar().color;
  c.fillStyle = open ? '#2c3034' : team;
  c.fillRect(0, 0, w, h);
  signText(c, open ? 'Your logo here' : game.teamName, w * .08, 0, w * .84, h, open ? '#8d959b' : inkOn(team));
}

function paintSigns(only) {
  if (!scene?.data) return;
  const A = scene.data.anchors, crew = crewList(), team = playerCar().color;
  scene.shared.team.value.copy(shopLinear(team));
  const jobs = {
    sign: () => scene.print('sign', 1024, Math.round(1024 * A.sign[0].h / A.sign[0].w), (c, i, w, h) => {
      c.fillStyle = '#ece9df'; c.fillRect(0, 0, w, h);
      signText(c, currentRace()?.trackName || game.teamName, w * .04, 0, w * .92, h, '#16181b');
    }),
    plate: () => scene.print('plate', 512, Math.round(512 * A.plates[0].h / A.plates[0].w), (c, i, w, h) => {
      c.fillStyle = crew[i] ? '#ece9df' : '#7b7f82'; c.fillRect(0, 0, w, h);
      if (crew[i]) signText(c, crew[i].name, w * .05, 0, w * .90, h, '#16181b');
    }),
    print: () => scene.print('print', 256, 270, (c, i, w, h) => {
      if (!crew[i]) return;
      const last = crew[i].name.split(' ').at(-1).toUpperCase(), ink = inkOn(team) === '#ffffff' ? '#f5f5f2' : '#15181b';
      c.fillStyle = ink; c.textAlign = 'center';
      fitText(c, last, w * .94, 48);
      c.fillText(last, w / 2, h * .22);
      if (crew[i].car) { c.font = `800 150px ${WIDE}`; c.fillText(crew[i].car.number, w / 2, h * .84); }
    }),
    banner: () => {
      const deals = bannerDeals(), cell = 512;
      scene.print('banner', cell, cell / 2, (c, i, w, h) => {
        const tall = w * A.banners[i].h / A.banners[i].w;
        c.scale(1, h / tall);
        paintBanner(c, w, tall, deals[i]);
      });
    },
    board: () => scene.print('board', 1024, Math.round(1024 * A.board[0].h / A.board[0].w), (c, i, w, h) => {
      c.fillStyle = '#0d0f11'; c.fillRect(0, 0, w, h);
      c.textBaseline = 'alphabetic'; c.fillStyle = '#f5f5f2'; c.textAlign = 'left';
      c.font = `800 34px ${WIDE}`;
      c.fillText(SERIES[game.currentSeries].name.toUpperCase(), 30, 58);
      const table = getStandings(), me = table.findIndex(e => e.isPlayer), from = clamp(me - 6, 0, Math.max(0, table.length - 13));
      table.slice(from, from + 13).forEach((e, k) => {
        const y = 106 + k * (h - 120) / 13;
        if (e.isPlayer) { c.fillStyle = '#f5f5f2'; c.fillRect(18, y - 25, w - 36, 35); }
        c.fillStyle = e.isPlayer ? '#0d0f11' : '#b9bfc4';
        c.font = `${e.isPlayer ? 700 : 600} 27px Barlow, Arial, sans-serif`;
        c.textAlign = 'right'; c.fillText(from + k + 1, 70, y); c.fillText(e.points, w - 34, y);
        c.textAlign = 'left'; c.fillText(e.name.replace(/ \(.*\)$/, ''), 96, y);
      });
    }),
    screen: () => scene.print('screen', 512, 320, (c, i, w, h) => {
      c.fillStyle = '#10161c'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#e9edf0'; c.textAlign = 'left'; c.font = `800 40px ${WIDE}`;
      c.fillText(fmt$(game.money), 30, 68);
      const won = game.season.calendar.filter(r => r.status === 'completed').map(r => r.earnings).slice(-12), top = Math.max(1, ...won), step = (w - 60) / Math.max(6, won.length);
      won.forEach((v, k) => { const tall = 12 + 180 * v / top; c.fillStyle = k === won.length - 1 ? '#8adeb0' : '#4d6678'; c.fillRect(30 + k * step, h - 30 - tall, step * .68, tall); });
    }),
    lightbox: () => scene.print('lightbox', 1024, Math.round(1024 * (A.lightbox?.[0]?.h || 1) / (A.lightbox?.[0]?.w || 4)), (c, i, w, h) => {
      c.fillStyle = team; c.fillRect(0, 0, w, h);
      signText(c, game.teamName, w * .05, 0, w * .9, h, inkOn(team));
    }),
  };
  for (const [kind, job] of Object.entries(jobs)) if (scene.prints[kind] && (!only || only.includes(kind))) job();
}

// ── Cars, trophies and things to point at ────────────────
function parkCars() {
  if (!scene?.data) return;
  const logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
  scene.setCars(game.cars.slice(0, scene.data.bays.length).map(car => ({color: car.color, number: car.number, classId: car.classId, ...carAppearance(car), hoodSponsorId: logo})));
}

function fillShelf() {
  if (!scene?.data) return;
  const spots = scene.data.anchors.trophies.length, list = trophyShelf(), page = Math.floor(shop.pick.trophies / spots) * spots;
  scene.setTrophies(list.slice(page, page + spots).map(trophyModelKey), shop.pick.trophies - page);
}

function signBox(list, depth = .25) {
  const min = [99, 99, 99], max = [-99, -99, -99];
  for (const s of list) {
    const reach = [Math.abs(s.n[2]) * s.w / 2 + Math.abs(s.n[0]) * depth, s.h / 2, Math.abs(s.n[0]) * s.w / 2 + Math.abs(s.n[2]) * depth];
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], s.p[i] - reach[i]); max[i] = Math.max(max[i], s.p[i] + reach[i]); }
  }
  return {min, max};
}

function shopTargets() {
  const {anchors: A, bays, door, carZ} = scene.data, here = shop.place, list = [];
  const add = (place, name, box, pick) => list.push({id: `${place} ${pick ?? ''}`, place, name, pick, ...box});
  add('race', here === 'race' ? 'Go Racing' : 'Race', {min: [bays[0] - door.w / 2, 0, door.z - .3], max: [bays[0] + door.w / 2, door.h, door.z + .3]});
  bays.forEach((x, i) => {
    const car = game.cars[i];
    add('garage', car ? `#${car.number} ${car.name}` : `Bay ${i + 1}`, {min: [x - 1.02, 0, carZ - 2.6], max: [x + 1.02, 1.4, carZ + 2.6]}, i);
  });
  if (here === 'team') crewList().slice(0, A.lockers.length).forEach((c, i) => add('team', c.name, signBox([A.lockers[i]], .34), c.key));
  else add('team', 'Team', signBox(A.lockers, .34));
  add('office', 'Office', shopViews().desk);
  if (here === 'sponsors') bannerDeals().forEach((b, i) => { if (b.deal) add('sponsors', sponsorCompany(b.deal.companyId).name, signBox([A.banners[i]]), b.deal.id); });
  else add('sponsors', 'Sponsors', signBox(A.banners));
  add('standings', 'Standings', signBox(A.board));
  const cups = trophyShelf(), spots = A.trophies, shelf = spots.map(s => ({p: [s.p[0], s.p[1] + .2, s.p[2]], n: s.n || [1, 0, 0], w: .44, h: .5}));
  if (here === 'trophies') {
    const page = Math.floor(shop.pick.trophies / spots.length) * spots.length;
    shelf.forEach((s, i) => { const t = cups[page + i]; if (t) add('trophies', t.kind === 'championship' ? `${SERIES[t.series].name} Champion` : t.track, signBox([s], .2), page + i); });
  } else add('trophies', 'Trophies', signBox(shelf, .2));
  scene.setTargets(list);
}
