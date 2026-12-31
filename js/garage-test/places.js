// The 3D side of each screen: which room you are in, where the camera stands
// and what the signs say. Positions come from the anchors in each room file.
const WIDE = '"Archivo Wide", "Arial Black", Arial, sans-serif';

const SHOP_VIEWS = {
  grassroots: {
    dashboard: {eye: [-.35, 1.15, 5.5], at: [2.35, 1.15, -2.5], fov: 40, shift: .14},
    garage: {eye: [-.6, 1.15, -5.55], at: [2.5, .72, -1.6], fov: 44, shift: .26},
    team: {eye: [-4.42, 1.5, 1.9], at: [-4.42, 1.2, 7], fov: 43, shift: .235},
    office: {eye: [-3.45, 1.5, -3], at: [-4.7, 1, -6], fov: 44, shift: .22},
    sponsors: {eye: [-1.2, 1.7, -1.15], at: [-6.5, 2.0, -1.15], fov: 50, shift: .275},
    standings: {eye: [4.98, 2.32, 2.72], at: [4.7, 2.36, 7], fov: 35, shift: 0, rise: .095},
  },
  challenger: {
    dashboard: {eye: [-.7, 1.2, 5.7], at: [2.15, 1.25, -2.9], fov: 41, shift: .14},
    garage: {eye: [-.9, 1.15, -6.1], at: [2.3, .74, -2], fov: 44, shift: .26},
    team: {eye: [-4.25, 1.55, 1.0], at: [-4.25, 1.2, 7.6], fov: 43, shift: .235},
    office: {eye: [-4.2, 1.55, -3.5], at: [-5.3, 1.04, -6.4], fov: 52, shift: .20},
    sponsors: {eye: [-.5, 1.85, .25], at: [-7.35, 2.1, .25], fov: 55, shift: .262},
    standings: {eye: [5.57, 2.58, 2.66], at: [5.25, 2.62, 7.6], fov: 35, shift: 0, rise: .095},
  },
  premier: {
    dashboard: {eye: [-.9, 1.3, 6.2], at: [2.2, 1.5, -3.3], fov: 42, shift: .14},
    garage: {eye: [-.95, 1.15, -6.6], at: [2.3, .74, -2.4], fov: 45, shift: .26},
    team: {eye: [-4.7, 1.6, 1.4], at: [-4.7, 1.25, 8.4], fov: 43, shift: .235},
    office: {eye: [-4.7, 1.6, -3.6], at: [-6, 1.1, -7], fov: 54, shift: .20},
    sponsors: {eye: [-1.4, 1.75, .95], at: [-8.6, 2.0, .95], fov: 55, shift: .262},
    standings: {eye: [5.35, 2.32, 2.92], at: [5, 2.36, 8.4], fov: 35, shift: 0, rise: .095},
  },
};

const BOOTH_VIEW = {eye: [-2.35, 1.42, -5.15], at: [.1, .58, -.1], fov: 41, shift: .17};
const ROOM_VIEW = {eye: [0, 1.95, -1.3], at: [0, 1.86, -7], fov: 45, shift: .17}, STAIR_VIEW = {eye: [3, 1.98, -1.45], at: [.6, 1.82, -7], fov: 49, shift: .17};
const SHOW_VIEW = {eye: [0, 1.66, -.5], at: [0, 1.47, -3.5], fov: 32.5, shift: .17};
const slide = (view, from, to, k) => {
  const move = to.map((v, i) => (v - from[i]) * k);
  return {...view, eye: view.eye.map((v, i) => v + move[i]), at: view.at.map((v, i) => v + move[i])};
};

// The trophy room and the paint booth are rooms of their own. Everything else is in the shop. A retired car has no bay,
// so the one you are looking at stands in the booth.
const oldCar = () => shop.place === 'garage' && shop.tab.garage === 'retired' ? pickedRetired()[shop.pick.retired] || pickedRetired()[0] : null;
const inBooth = () => shop.place === 'garage' && shop.tab.garage === 'paint' && !!pickedCar() || !!oldCar();
const roomOf = () => shop.place === 'trophies' ? shop.solo && pickedTrophy() ? 'showroom' : 'trophyroom' : inBooth() ? 'paintbooth' : 'shop';

// Where the camera stands for a screen, following the car or trophy you picked.
function shopView(where = shop.place) {
  if (where === 'trophies') return trophyView();
  if (inBooth()) return window.paintAt === 'rims' && !oldCar() ? RIM_BOOTH : BOOTH_VIEW;
  const view = SHOP_VIEWS[SHOP_NAMES[shop.level]][where], {bays} = scene.data;
  // Buying a car looks at the bay it would go in.
  if (where === 'garage') return slide(view, [bays[0], 0, 0], [bays[Math.min(shop.tab.garage === 'buy' ? game.cars.length : shop.pick.garage, bays.length - 1)], 0, 0], 1);
  // On a phone the table is right below, so the board is shown from further back.
  if (where === 'standings' && narrow.matches) return {...view, eye: view.eye.map((v, i) => v + (v - view.at[i]) * .6), rise: 0};
  return view;
}

// The whole floor, or up close to one trophy.
function trophyView() {
  if (shop.solo && pickedTrophy()) return SHOW_VIEW;
  const room = scene.rooms.trophyroom, picked = room.picked >= 0 && room.keys[room.picked];
  if (!picked) {
    // Downstairs the spiral comes through the middle, so the view steps to one side of it.
    const floor = clamp(shop.floor, 0, room.floors - 1), from = floor ? STAIR_VIEW : ROOM_VIEW, down = p => [p[0], p[1] - floor * room.data.plan.floor, p[2]];
    return {...from, eye: down(from.eye), at: down(from.at), floor};
  }
  const {p, n, h} = room.spotOf(room.picked), big = picked.endsWith('championship'), far = big ? 1.9 : 1.45, up = h * .42;
  return {eye: [p[0] + n[0] * far, p[1] + up + .24, p[2] + n[2] * far], at: [p[0], p[1] + up, p[2]], fov: 36, shift: .2, floor: room.floorOf(room.picked)};
}

// ── Signs ────────────────────────────────────────────────
// A line is measured once: setting a font is slow, and its width grows evenly with its size.
let lineWidths = new Map();
document.fonts.addEventListener?.('loadingdone', () => { lineWidths = new Map(); });
function fitText(c, text, width, size) {
  let wide = lineWidths.get(text);
  if (wide === undefined) {
    c.font = `800 100px ${WIDE}`;
    lineWidths.set(text, wide = c.measureText(text).width / 100);
  }
  while (wide * size > width && (size -= 2) > 10);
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

function paintBanner(c, w, h, {deal, open}) {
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
  const team = teamColor();
  c.fillStyle = open ? '#2c3034' : team;
  c.fillRect(0, 0, w, h);
  signText(c, open ? 'Your logo here' : game.teamName, w * .08, 0, w * .84, h, open ? '#8d959b' : inkOn(team));
}

function paintSigns(only) {
  if (!scene?.data) return;
  const A = scene.data.anchors, team = teamColor();
  scene.tint(team);
  const jobs = {
    banner: () => {
      const deals = bannerDeals(), cell = 512;
      scene.print('banner', cell, cell / 2, (c, i, w, h) => {
        const tall = w * A.banners[i].h / A.banners[i].w;
        c.scale(1, h / tall);
        paintBanner(c, w, tall, deals[i]);
      });
    },
    board: () => paintBoard(),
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
  for (const [kind, job] of Object.entries(jobs)) if (scene.shop.prints[kind] && (!only || only.includes(kind))) job();
}

// The TV is one flat picture, so it keeps a note of where each driver's name was drawn, as shares of its width and height.
const tvNames = {spots: [], over: null, focus: null};
const nameAt = at => at && tvNames.spots.find(s => at.x >= s.x0 && at.x <= s.x1 && at.y >= s.y0 && at.y < s.y1)?.id || null;

// The championship table, or the schedule, on the shop's TV. Drawn at the size it is seen.
function paintBoard() {
  const spot = scene.data.anchors.board[0], wide = scene.frameOf(spot, SHOP_VIEWS[SHOP_NAMES[shop.level]].standings).w * (scene.ratio || 1), size = clamp(Math.ceil(wide / 128) * 128, 1024, 2048);
  scene.print('board', size, Math.round(size * spot.h / spot.w), (c, i, w, h) => {
    const W = 1000, H = W * h / w, {columns, rows, foot, title: heading, rounds} = boardSheet(), top = boardTop(rows.length, rows.findIndex(x => x.me)), head = 82, tall = (H - head - 36) / TV_ROWS;
    const ends = columns.length === 5 ? [72, 96, 640, 770, 952] : [62, 86, 600, 688, 782, 876, 952], text = (words, x, y, side = 'right') => { c.textAlign = side; c.fillText(words, x, y); };
    const lit = tvNames.over ?? tvNames.focus;
    tvNames.spots = [];
    c.scale(w / W, w / W);
    const glow = c.createLinearGradient(0, 0, 0, H);
    glow.addColorStop(0, '#1c242b'); glow.addColorStop(1, '#12171b');
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#f5f5f2'; c.font = `800 25px ${WIDE}`;
    text((heading || SERIES[game.currentSeries].name).toUpperCase(), 28, 41, 'left');
    c.font = '600 18px Barlow, Arial, sans-serif'; c.fillStyle = '#c9cdd0';
    text(`Year ${game.season.year}`, 972, 40);
    c.font = '600 14.5px Barlow, Arial, sans-serif'; c.fillStyle = '#aeb5ba';
    columns.forEach(([name, left], k) => text(name, ends[k], 70, left || 'right'));
    rows.slice(top, top + TV_ROWS).forEach((x, n) => {
      const y = head + n * tall, base = y + tall / 2 + 5.8;
      // The cut line, or where the races for the title begin: a line across the table with its name in the middle.
      if (x.line) {
        c.font = '700 16px Barlow, Arial, sans-serif';
        const wide = c.measureText(x.line).width + 28, good = x.tone === 'good';
        c.fillStyle = good ? '#8adeb0' : '#d8263f';
        c.fillRect(20, y + tall / 2 - 1.5, W - 40, 3);
        c.beginPath(); c.roundRect((W - wide) / 2, y + 2, wide, tall - 4, 5); c.fill();
        c.fillStyle = good ? '#0c0e11' : '#ffffff';
        return text(x.line, W / 2, base, 'center');
      }
      if (x.me) { c.fillStyle = x.title ? '#8adeb0' : '#f5f5f2'; c.fillRect(20, y, W - 40, tall); } else { if (x.title) { c.fillStyle = 'rgba(138, 222, 176, .17)'; c.fillRect(20, y, W - 40, tall); } c.fillStyle = 'rgba(245, 245, 242, .16)'; c.fillRect(28, y, W - 56, 1); }
      const bold = `${x.me || x.ours ? 700 : 600} 17.5px Barlow, Arial, sans-serif`, light = `${x.me ? 600 : 400} 16px Barlow, Arial, sans-serif`, on = !!x.id && x.id === lit;
      if (x.id) {
        c.font = bold;
        let end = ends[1] + c.measureText(x.cells[1]).width + 10;
        c.font = light;
        end += c.measureText(x.team).width + 8;
        tvNames.spots.push({id: x.id, x0: (ends[1] - 8) / W, x1: end / W, y0: y / H, y1: (y + tall) / H});
        if (on) { c.fillStyle = x.me ? '#c9cdd0' : '#46525b'; c.fillRect(ends[1] - 8, y + 2, end - ends[1] + 8, tall - 3); }
      }
      x.cells.forEach((v, k) => {
        c.font = bold;
        c.fillStyle = x.me ? '#0c0e11' : k === 0 && x.zone ? (x.zone === 'up' ? '#8adeb0' : '#ff8795') : x.title ? '#c4f1da' : x.ours || (on && k === 1) ? '#f5f5f2' : '#d3d7da';
        text(String(v), ends[k], base, columns[k][1] || 'right');
        if (k !== 1 || !x.team) return;
        let at = ends[1] + c.measureText(v).width + 10;
        c.font = light; c.fillStyle = x.me ? '#0c0e11' : on ? '#f5f5f2' : '#aeb5ba';
        text(x.team, at, base, 'left');
        if (!x.rival) return;
        at += c.measureText(x.team).width + 12;
        c.fillStyle = '#c91f39'; c.fillRect(at, y + 4, 46, tall - 8);
        c.fillStyle = '#ffffff'; c.font = '700 13.5px Barlow, Arial, sans-serif';
        text('Rival', at + 23, base - 1, 'center');
      });
    });
    if (rounds) paintRounds(c, rounds, W, H, lit);
    // Where you are in a list longer than the screen.
    if (rows.length > TV_ROWS) {
      const run = tall * TV_ROWS;
      c.fillStyle = 'rgba(245, 245, 242, .14)'; c.fillRect(986, head, 4, run);
      c.fillStyle = '#c9cdd0'; c.fillRect(986, head + run * top / rows.length, 4, run * TV_ROWS / rows.length);
    }
    let x = 28;
    for (const [tone, lead, rest] of foot) {
      c.font = '700 16px Barlow, Arial, sans-serif'; c.fillStyle = {good: '#8adeb0', bad: '#ff8795'}[tone] || '#f5f5f2';
      text(lead, x, H - 12, 'left');
      x += c.measureText(lead).width + 6;
      if (rest) { c.font = '400 16px Barlow, Arial, sans-serif'; c.fillStyle = '#c9cdd0'; text(rest, x, H - 12, 'left'); x += c.measureText(rest).width; }
      x += 24;
    }
  });
}

const shortName = name => name.replace(/^(\S)\S*\s+/, '$1. ');
// Elimination Style on the TV: a column of boxes for every round. Nobody races one other driver, so no lines join them.
function paintRounds(c, rounds, W, H, lit) {
  const gap = 12, wide = (W - 56 - gap * (rounds.length - 1)) / rounds.length, head = 82, tall = (H - head - 16) / rounds[0].boxes.length;
  const fit = (words, room, weight) => { let size = 17; do c.font = `${weight} ${size}px Barlow, Arial, sans-serif`; while (c.measureText(words).width > room && (size -= .5) > 12); };
  rounds.forEach(({name, boxes}, i) => {
    const x = 28 + i * (wide + gap);
    c.font = '600 15px Barlow, Arial, sans-serif'; c.fillStyle = '#c9cdd0'; c.textAlign = 'left';
    c.fillText(name, x, 71);
    boxes.forEach((b, k) => {
      const y = head + k * tall, high = tall - 5, base = y + high / 2 + 5.8, on = !!b && b.id === lit;
      c.beginPath(); c.roundRect(x, y, wide, high, 4);
      if (!b) { c.strokeStyle = 'rgba(245, 245, 242, .18)'; c.lineWidth = 1; c.stroke(); return; }
      c.fillStyle = b.me ? '#f5f5f2' : on ? '#46525b' : b.tone === 'in' ? '#25322f' : '#20262b'; c.fill();
      const ink = b.me ? (b.tone === 'in' ? '#0b6b3c' : '#4c5358') : b.tone === 'in' ? '#8adeb0' : '#9aa2a8';
      c.font = '600 15px Barlow, Arial, sans-serif'; c.fillStyle = b.me ? '#0c0e11' : b.tone === 'in' ? '#f5f5f2' : '#9aa2a8'; c.textAlign = 'right';
      c.fillText(String(b.points), x + wide - 9, base);
      // A rival has the same red tag as in the standings. A name too long to stand beside it goes by its initial.
      const room = wide - 18 - (b.points === '' ? 0 : c.measureText(String(b.points)).width + 8) - (b.rival ? 44 : 0);
      let name = b.name;
      fit(name, room, b.me ? 700 : 600);
      if (b.rival && c.measureText(name).width > room) { name = shortName(name); fit(name, room, 600); }
      c.fillStyle = ink; c.textAlign = 'left';
      c.fillText(name, x + 9, base, room);
      if (b.rival) {
        const at = x + 9 + Math.min(room, c.measureText(name).width) + 7;
        c.fillStyle = '#c91f39'; c.fillRect(at, y + 4, 37, high - 8);
        c.fillStyle = '#ffffff'; c.font = '700 12.5px Barlow, Arial, sans-serif'; c.textAlign = 'center';
        c.fillText('Rival', at + 18.5, base - 1.4);
      }
      tvNames.spots.push({id: b.id, x0: x / W, x1: (x + wide) / W, y0: y / H, y1: (y + high) / H});
    });
  });
}

// Moves the table on the TV by whole rows.
function scrollBoard(by) {
  const {rows} = boardSheet(), was = boardTop(rows.length, rows.findIndex(x => x.me));
  shop.top = clamp(was + by, 0, Math.max(0, rows.length - TV_ROWS));
  return shop.top !== was;
}

// Brings a driver's row onto the screen, for the keyboard.
function showRow(id) {
  const {rows} = boardSheet(), at = rows.findIndex(x => x.id === id), top = boardTop(rows.length, rows.findIndex(x => x.me));
  if (at < top || at >= top + TV_ROWS) scrollBoard(at < top ? at - top : at - top - TV_ROWS + 1);
}

// ── Cars and trophies ────────────────────────────────────
// Your car has the first bay, and every car the series allows has one of its own.
const floorCars = () => parkedCars().slice(0, scene.data.bays.length);

// Every car wears the body its series races, the way it does on track.
const carClassId = () => SERIES[game.currentSeries].carClass;

// Rebuilding a car takes a moment, so nothing happens when the floor already looks right.
function parkCars() {
  if (!scene?.data) return;
  const logo = typeof hoodLogoTexture === 'function' ? careerPrimaryLogoId() : null;
  const looks = floorCars().map(car => ({color: car.color, number: car.number, classId: carClassId(), ...carAppearance(car), hoodSponsorId: logo, ...(inPlayoffs() && playoffCar(car) && {playoff: true})})), key = JSON.stringify(looks);
  if (scene.fleet && scene.parked === key) return;
  scene.parked = key;
  scene.setCars(looks);
}

// A retired car keeps the body of the series it last raced in, whatever you race now. The preview keeps its maker and
// sponsor as it retires (js/preview/career.js); one retired before that goes by the team's own, and by this year's sponsor.
const oldCarLevel = car => Math.max(0, SERIES.findIndex(s => s.carClass === car.classId));
function oldCarLook(car) {
  const logo = 'hoodSponsorId' in car ? car.hoodSponsorId : car.retiredYear === game.season.year ? careerPrimaryLogoId() : null, look = carAppearance(car);
  return {color: car.color, number: car.number, classId: SERIES[oldCarLevel(car)].carClass, ...look, ...('maker' in look && {maker: look.maker || game.maker}), hoodSponsorId: typeof hoodLogoTexture === 'function' ? logo : null};
}

// Trophies take their places in the order they were won, so an old one never moves.
const trophyOrder = () => [...allTrophies()].sort((a, b) => a.year - b.year || wonAt(a) - wonAt(b));

// Which floor, shelf and place a trophy has.
const trophyShelf = id => { const order = trophyOrder(); return shelve(order.map(trophyModelKey))[order.findIndex(t => t.id === id)]; };

function fillRoom() {
  if (!scene?.rooms.trophyroom) return;
  const order = trophyOrder();
  scene.setTrophies(order.map(trophyModelKey), order.findIndex(t => t.id === shop.pick.trophy));
}
