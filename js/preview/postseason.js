// The Premier Cup postseason. Press Begin Postseason and the ceremonies come up over the shop in turn, each a card like
// the race result (preview-career.css). The first two close every Premier season; the rest are for the champion, and
// anyone else goes on to the season's payout, the offers and the news as in the other series (offSeason in career.js):
//   Season Review: where you finished in every race, and the title race, your points against the closest rival's.
//   Awards Night: the season's awards, from the champion down, each read out in turn.
//   The Champion's Check: the season's payout on a giant check, beside what the top of the field was paid.
//   Then the other manufacturers' offers for next season (js/preview/offers.js).
//   Champions Edition: The Stock Car Times' front page, with the photo taken at the celebration (js/preview/crown.js).
// Loaded by js/preview/career.js only when the postseason starts. The season is read before endSeason clears it.

async function postseason(photo) {
  const story = seasonStory();
  const info = endSeason();
  // Kept until the paper has been read, so a page closed halfway still has the season's news on the Dashboard.
  game.pendingSeasonNews = info;
  saveGame();
  await runMoments([() => reviewMoment(story), () => awardsMoment(story), () => checkMoment(story, info), () => seasonOffers(info.year, game.currentSeries, info.playerPos), () => championsPaper(story, photo)], () => { racing = false; });
}

// A season someone else won.
async function seasonReview() {
  const story = seasonStory();
  await reviewMoment(story);
  await awardsMoment(story);
}

// ── What the season was ──────────────────────────────────
function seasonStory() {
  const series = SERIES[game.currentSeries], table = getStandings(), driver = game.driverName || game.teamName;
  const rows = table.map(e => ({...whoIs(e), points: e.points, wins: e.wins, top5: e.top5, top10: e.top10, earned: e.earned ?? e.points, final: e.playoff?.final, me: !!e.isPlayer, ours: !!e.isTeamCar}));
  const me = rows.find(r => r.me), rival = rows.find(r => !r.me), pos = rows.indexOf(me) + 1, won = pos === 1;
  let sum = 0;
  const races = game.season.calendar.map((r, i) => {
    const res = r.status === 'completed' ? r.playerResult : null;
    sum += r.playerPoints || 0;
    return {n: i + 1, track: r.trackName, pos: res && !res.dnf ? res.position : null, dnf: !!res?.dnf, from: res?.startingPosition ?? null, mine: r.tally?.mine ?? sum, chase: r.tally?.chase ?? null};
  });
  // The last point on your line is where the table says you ended.
  if (races.length) races.at(-1).mine = me.points;
  const best = key => { const top = Math.max(...rows.map(r => r[key])); return rows.find(r => r.me && r[key] === top) || rows.find(r => r[key] === top); };
  const teams = new Map();
  for (const r of rows) teams.set(r.team, (teams.get(r.team) || 0) + r.earned);
  const [teamName, teamPoints] = [...teams].sort((a, b) => b[1] - a[1] || (b[0] === game.teamName) - (a[0] === game.teamName))[0];
  const climbs = races.filter(r => r.pos && r.from).map(r => ({...r, gain: r.from - r.pos})).sort((a, b) => b.gain - a.gain || a.pos - b.pos);
  // Without the title it takes a win or a top 10 to have the drive of the year.
  const climb = climbs.find(r => r.gain > 0 && (won || r.pos <= 10)), drive = climb || races.find(r => r.pos === 1) || null;
  const crew = (game.staff || []).find(s => s.typeId === 'crew_chief')?.name || '';
  const sponsor = sponsorCompany(careerPrimaryLogoId())?.name || '';
  // With playoffs the title race starts again after the regular season; in Elimination Style the last race decides it.
  const run = playoffs(), mine = run && myRow(), knockout = run?.format === 'elimination';
  let race = run ? races.slice(regularRaces() - 1) : races;
  // Not in them, your title race is the regular season. Race 26's own totals are from after the points were reset.
  if (run && !mine.playoff) {
    race = races.slice(0, regularRaces()).map(r => ({...r}));
    Object.assign(race.at(-1), {mine: mine.regular.points, chase: Math.max(...table.filter(e => e.regular && !e.isPlayer).map(e => e.regular.points))});
  }
  const out = knockout && mine.playoff?.out ? KNOCKOUT[mine.playoff.round].name : '';
  return {race, knockout, pos, won, out, missed: !!run && !mine.playoff, champ: rows[0], second: rows[1], series: series.name, year: game.season.year, driver, team: game.teamName, field: Math.max(series.fieldSize || 0, rows.length),
    rows, me, rival, races, last: races.at(-1), best, teamName, teamPoints, drive, crew, sponsor, titles: (game.titles || 0) + 1};
}

// ── Season Review ────────────────────────────────────────
// Every race as a bar, taller the better you finished, in medal colors for the podium. Under it the title race: your
// points race by race against the best of the rest.
function reviewMoment(s) {
  const margin = s.me.points - (s.rival?.points || 0);
  const tone = r => r.dnf ? 'out' : !r.pos ? 'none' : MEDAL_TONE[r.pos - 1] || (r.pos <= 10 ? 'top' : '');
  const bars = s.races.map((r, i) => `<li class="${tone(r)}" style="--i:${i};--h:${r.dnf ? .06 : r.pos ? (s.field + 1 - r.pos) / s.field : 0}" aria-label="Race ${r.n}, ${esc(r.track)}: ${r.dnf ? 'out of the race' : r.pos ? place(r.pos) : 'not run'}" title="${esc(r.track)}: ${r.dnf ? 'Out' : r.pos ? place(r.pos) : 'Not run'}"></li>`).join('');
  const marks = s.races.map(r => `<span>${r.n === 1 || r.n % 6 === 0 ? r.n : ''}</span>`).join('');
  return splash('post review', `<div class="sheet">
    <header class="head"><h1 id="moment-title">Season Review</h1><p class="where">${esc(s.series)}<span>Year ${s.year}</span></p></header>
    <dl class="figures">
      ${[['Wins', s.me.wins], ['Top 5s', s.me.top5], ['Top 10s', s.me.top10], ['Points', s.me.points], !s.won ? ['Finished', place(s.pos)] : s.knockout ? ['Final race', place(s.me.final)] : ['Won by', margin]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
    </dl>
    <section class="part" aria-labelledby="every-race"><h2 id="every-race">Every Race</h2>
      <ol class="strip" style="--n:${s.races.length}">${bars}</ol><p class="marks" aria-hidden="true" style="--n:${s.races.length}">${marks}</p></section>
    <section class="part" aria-labelledby="title-race"><h2 id="title-race">${s.missed ? 'The Regular Season' : 'The Title Race'}</h2>${titleRace(s)}</section>
  </div>${nextButton()}`);
}
function titleRace(s) {
  const W = 1000, H = 150, padR = 210, n = s.race.length, top = Math.max(1, ...s.race.map(r => Math.max(r.mine, r.chase || 0)));
  const x = i => n < 2 ? 0 : i / (n - 1) * (W - padR), y = v => H - 4 - v / top * (H - 22);
  const line = list => list.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const mine = s.race.map((r, i) => [i, r.mine]), chase = s.race.flatMap((r, i) => r.chase == null ? [] : [[i, r.chase]]);
  const wins = s.race.flatMap((r, i) => r.pos === 1 ? [`<circle cx="${x(i).toFixed(1)}" cy="${y(r.mine).toFixed(1)}" r="5"/>`] : []).join('');
  const end = mine.at(-1), last = chase.at(-1), showChase = chase.length >= n / 2;
  // The two names at the ends of the lines keep clear of each other, and of the button under them.
  let a = y(end[1]), b = last ? y(last[1]) : 0;
  if (showChase && Math.abs(a - b) < 50) { const mid = (a + b) / 2, up = a <= b ? -1 : 1; a = mid + 25 * up; b = mid - 25 * up; }
  const low = Math.max(0, Math.max(a, showChase ? b : 0) - (H - 14)), close = showChase && Math.abs(a - b) < 50 + low;
  if (close || a > H - 14) a -= low;
  if (close || b > H - 14) b -= low;
  const label = (cy, name, value, cls) => `<text class="${cls}" x="${W - padR + 16}" y="${(cy - 3).toFixed(1)}">${esc(name)}</text><text class="${cls} v" x="${W - padR + 16}" y="${(cy + 19).toFixed(1)}">${value}</text>`;
  const them = s.won ? 'Closest rival' : 'Points leader', final = s.knockout && s.me.final;
  const said = `Your points rose to ${end[1]} by the last race${showChase ? `; the ${them.toLowerCase()} ended on ${last[1]}` : ''}.`;
  return `<svg class="race" viewBox="0 0 ${W} ${H + 12}" role="img" aria-label="${said}">
    <g class="grid">${[.25, .5, .75, 1].map(k => `<line x1="0" x2="${W - padR}" y1="${y(top * k).toFixed(1)}" y2="${y(top * k).toFixed(1)}"/>`).join('')}</g>
    ${showChase ? `<path class="chase" d="${line(chase)}" pathLength="1"/>` : ''}
    <path class="mine" d="${line(mine)}" pathLength="1"/>
    <g class="wins">${wins}</g>
    ${label(a, s.driver, final ? `${place(s.me.final)} in the final race` : s.out ? `Out in the ${s.out}` : `${end[1]} pts`, 'you')}${showChase ? label(b, them, s.won && s.knockout && s.rival ? `${place(s.rival.final)} in the final race` : `${last[1]} pts`, 'them') : ''}
  </svg>`;
}

// ── Awards Night ─────────────────────────────────────────
// The champion first and largest, then the rest read out one by one. Yours are in gold.
function awardsMoment(s) {
  const rows = [], {champ, second} = s, ours = champ.me || champ.ours, best = s.won || s.teamName === s.team;
  const add = (award, who, team, note, mine) => who && rows.push({award, who, team, note, mine});
  const pick = (award, key, word) => { const r = s.best(key); if (r) add(award, r.driver, r.team, plural(r[key], word), r.me); };
  if (second) add('Runner-up', second.driver, second.team, s.knockout ? `${place(second.final)} in the final race` : `${plural(champ.points - second.points, 'point')} back`, second.me);
  pick('Most Wins', 'wins', 'win');
  pick('Most Top 5s', 'top5', 'top 5');
  pick('Most Top 10s', 'top10', 'top 10');
  add('Team of the Year', s.teamName, '', plural(s.teamPoints, 'point'), s.teamName === s.team);
  if (s.drive) add('Drive of the Year', s.driver, s.drive.track, s.drive.from && s.drive.from > s.drive.pos ? `${place(s.drive.from)} to ${place(s.drive.pos)}` : 'Race win', true);
  // Yours when the title or Team of the Year is.
  if (best && s.crew) add('Crew Chief of the Year', s.crew, s.team, 'Crew chief', true);
  if (best && s.sponsor) add('Partner of the Year', s.sponsor, s.team, 'Primary sponsor', true);
  return splash('post awards', `<div class="sheet">
    <header class="head"><h1 id="moment-title">Awards Night</h1><p class="where">${esc(s.series)}<span>Year ${s.year}</span></p></header>
    <section class="crowned${ours ? '' : ' theirs'}" aria-label="${esc(s.series)} Champion">
      <p class="award">${esc(s.series)} Champion</p>
      <p class="who">${esc(champ.driver)}</p>
      <p class="note">${esc(champ.team)}<span>${s.knockout ? `${place(champ.final)} in the final race` : plural(champ.points, 'point')}</span></p>
    </section>
    <ul class="honors">${rows.map((r, i) => `<li class="${r.mine ? 'mine' : ''}" style="--i:${i}"><p class="award">${esc(r.award)}</p><p class="who">${esc(r.who)}</p><p class="note">${[r.team, r.note].filter(Boolean).map(esc).join('<span></span>')}</p></li>`).join('')}</ul>
  </div>${nextButton()}`);
}

// ── The Champion's Check ─────────────────────────────────
// The season payout made out to your team on a giant check, the amount counting up; the top of the field's payouts
// beside it, with your other cars under them if they finished further back.
function checkMoment(s, info) {
  const purse = info.playerPayout + info.teamPayout, top = info.payouts.slice(0, 10), ours = s.rows.flatMap((r, i) => i >= 10 && r.ours ? [{pos: i + 1, name: r.driver, isTeamCar: true, amount: seasonPayout(2, i + 1, s.rows.length)}] : []);
  const line = p => `<li class="${p.isPlayer ? 'me' : p.isTeamCar ? 'ours' : ''}"><span>${p.pos}</span><b>${esc(p.isPlayer ? s.driver : (p.pos > 10 ? p.name : whoIs({name: p.name}).driver))}</b><span>${fmt$(p.amount)}</span></li>`;
  const left = String(info.message || '').split(/(?<=\.)\s+/).filter(t => /leaves the team/.test(t));
  const shown = splash('post check', `<div class="sheet">
    <header class="head"><h1 id="moment-title">The Champion&rsquo;s Check</h1><p class="where">${esc(s.series)}<span>Year ${s.year}</span></p></header>
    <div class="mine">
      <figure class="cheque" aria-label="A check for ${fmt$(purse)} made out to ${esc(s.team)}">
        <div class="top"><b>${esc(s.series)}</b><span>Year ${s.year}</span><span>No. ${String(s.year).padStart(4, '0')}</span></div>
        <div class="to"><span>Pay to the order of</span><b>${esc(s.team)}</b><output class="sum" data-to="${purse}">${fmt$(purse)}</output></div>
        <p class="words">${inWords(purse)} dollars</p>
        <div class="foot"><span>Memo<b>${esc(s.series)} Champion</b></span><span class="sign">${SIGNATURE}<i>Series Commissioner</i></span></div>
      </figure>
      ${ledger([['Your car', fmt$(info.playerPayout), 'in'], info.teamPayout && ['Your other cars', fmt$(info.teamPayout), 'in'], ['Season payout', fmt$(purse), 'total in'], ['Titles', info.titles ?? s.titles]])}
      ${left.length ? `<ul class="notes">${left.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    </div>
    <ol class="finish" aria-label="Season payouts">${top.map(line).join('')}${ours.map(p => line(p).replace('class="ours"', 'class="ours beyond"')).join('')}</ol>
  </div>${nextButton()}`);
  countUp($('#moment .sum'));
  return shown;
}

function countUp(out) {
  const to = +out.dataset.to;
  if (stillness.matches || !to) return;
  const start = performance.now() + 700, time = 1500;
  out.textContent = fmt$(0);
  const step = now => {
    if (!out.isConnected) return;
    const p = Math.min(1, Math.max(0, (now - start) / time)), e = 1 - (1 - p) ** 4;
    out.textContent = fmt$(Math.round(to * e / 100) * 100);
    if (p < 1) requestAnimationFrame(step);
    else out.textContent = fmt$(to);
  };
  requestAnimationFrame(step);
}

// Whole dollars in words, the way a check spells them out.
function inWords(n) {
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const small = k => k < 20 ? ones[k] : tens[Math.floor(k / 10)] + (k % 10 ? `-${ones[k % 10]}` : '');
  const three = k => [k >= 100 && `${ones[Math.floor(k / 100)]} hundred`, k % 100 && small(k % 100)].filter(Boolean).join(' ');
  const words = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [1, '']].flatMap(([unit, name]) => {
    const k = Math.floor(Math.round(n) / unit) % 1000;
    return k ? [`${three(k)}${name ? ` ${name}` : ''}`] : [];
  }).join(' ') || 'zero';
  return words[0].toUpperCase() + words.slice(1);
}

// A quick hand on the signature line.
const SIGNATURE = '<svg viewBox="0 0 220 60" aria-hidden="true"><path pathLength="1" d="M6 44c10-2 18-20 24-30 4-7 8-6 6 2-3 12-12 26-8 28 5 2 12-14 18-18 4-3 5 2 3 7-2 6 0 9 6 4 6-6 10-14 15-12 4 2-3 12 2 13 7 1 14-13 21-14 5 0 1 9 6 10 8 1 18-8 28-10 9-2 16 1 26-1 10-2 22-8 34-10"/><path pathLength="1" d="M60 50c30-4 70-6 120-8"/></svg>';

// ── Champions Edition ────────────────────────────────────
// The paper's front page, the word across the top and the photo from the stage under it.
function championsPaper(s, photo) {
  const titles = s.titles, rival = s.rival, d = s.drive;
  const story = [
    `${s.driver} and ${s.team} are the ${s.series} champions. The title was settled at ${s.last?.track || 'the final race'}${s.last?.pos ? `, where ${s.driver} finished ${place(s.last.pos)}` : ''}, and ${s.knockout && rival ? `that was the best of the Championship 4, with ${rival.driver} next in ${place(rival.final)}` : rival ? `it was won by ${plural(s.me.points - rival.points, 'point')} over ${rival.driver}` : 'the points lead was never given up'}.`,
    `The season brought ${plural(s.me.wins, 'win')}, ${s.me.top5} top-five finishes and ${s.me.top10} top tens across ${plural(s.races.filter(r => r.pos || r.dnf).length, 'race')}.${d?.from && d.from > d.pos ? ` The drive of the year came at ${d.track}, from ${place(d.from)} on the grid to ${place(d.pos)} at the flag.` : ''}`,
    [s.crew && `${s.crew} led the crew as crew chief`, s.sponsor && `${s.sponsor} rode on the hood all season`].filter(Boolean).join(', and ') + (s.crew || s.sponsor ? '.' : ''),
    `${titles > 1 ? `It is championship number ${titles} for the team. ` : ''}The trophy goes home to the ${s.team} shop, and the defense of the title begins in Year ${s.year + 1}.`,
  ].filter(Boolean);
  const quote = CHAMPION_QUOTES[s.year % CHAMPION_QUOTES.length], reporter = RACE_NEWS_REPORTERS[s.year % RACE_NEWS_REPORTERS.length], cut = 2;
  const read = splash('paper champions', `<article class="page">
    <header class="mast"><p class="name">The Stock Car Times</p><p class="date"><span>Champions Edition</span><span>Year ${s.year}</span><span>${esc(s.series)}</span></p></header>
    <h1 id="moment-title" class="extra">Champions</h1>
    <h2 class="deck">${esc(s.team)} wins the ${esc(s.series)}</h2>
    <p class="by">By ${esc(reporter)}</p>
    ${photo ? `<figure class="shot"><figcaption>${esc(s.team)} on stage with the ${esc(s.series)} trophy.</figcaption></figure>` : ''}
    <div class="copy first">${story.slice(0, cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <figure class="talk"><img src="${reporterPhoto(reporter)}" width="600" height="400" alt="${esc(reporter)} interviewing ${esc(s.driver)}."><figcaption><blockquote>&ldquo;${esc(quote)}&rdquo;</blockquote><cite>${esc(s.driver)}, speaking to ${esc(reporter)}</cite></figcaption></figure>
    <div class="copy">${story.slice(cut).map(p => `<p>${esc(p)}</p>`).join('')}</div>
  </article>${nextButton()}`);
  if (photo) {
    const img = new Image();
    img.src = photo;
    img.alt = `${s.team}'s car on the championship stage, confetti falling.`;
    $('#moment .shot').prepend(img);
  }
  return read.then(() => { delete game.pendingSeasonNews; saveGame(); });
}

const CHAMPION_QUOTES = [
  'This one belongs to everybody back at the shop. Every single one of them earned it.',
  'You dream about this as a kid. Thirty-six races, and we never stopped pushing.',
  'We came here to win it, and we did. Now we come back and do it again.',
  'I could not be prouder of this team. The car was fast every weekend.',
];
