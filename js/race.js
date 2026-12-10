// ============================================================
// STOCK CAR EMPIRE - Race Simulation Engine
// ============================================================

/**
 * Simulate a full race and return structured results.
 *
 * @param {object} opts
 *   playerCarId   - which of the player's own cars they are driving
 *   trackId       - the track being raced
 * @returns {object}  { results, events, playerResult }
 */
function simulateRace({ playerCarId, trackId, fullField = false }) {
  const track = TRACKS.find(t => t.id === trackId);
  const series = SERIES[game.currentSeries];

  // Build the full entry list
  const entries = buildEntryList(playerCarId, trackId, fullField);

  // Calculate initial performance scores
  entries.forEach(e => {
    e.perfScore = calcPerf(e, track) * (e.isPlayer || e.isTeammate ? 0.78 : 1);
  });

  // Keep managed simulation competitive around the midfield without assigning finishes.
  const rivalScores=entries.filter(e=>!e.isPlayer&&!e.isTeammate).map(e=>e.perfScore).sort((a,b)=>a-b);
  const midpoint=rivalScores[Math.floor(rivalScores.length/2)];
  if(Number.isFinite(midpoint))for(const e of entries)if(e.isPlayer||e.isTeammate)e.perfScore=midpoint+clamp((e.perfScore-50)*.15,-5,5);

  // --- Run the simulation in 5 phases ---
  const phases = ['start', 'early', 'mid', 'late', 'finish'];
  const featureRules=raceFeatureRules(game.difficulty,game.raceRules);
  // Abstract simulation has no collision geometry. One possible recoverable
  // contact incident per event replaces independent per-car DNF lotteries.
  if(featureRules.crashes && Math.random()<.40) {
    const rivals=entries.filter(e=>!e.isPlayer);
    const victim=pick(rivals);
    if(victim) {victim.simCrashPhase=pick(['early','mid','late']);}
  }
  if(featureRules.crashes && Math.random()<.01) entries.find(e=>e.isPlayer).simCrashPhase='mid';
  const events  = [];

  // Starting grid (sorted by perf with some qualifying randomness).
  // Data Analysts turn practice data into a better lap, so your cars qualify
  // stronger and with less scatter.
  const analystQuali = staffTotal('qualifying');
  entries.forEach(e => {
    const ours = e.isPlayer || e.isTeammate;
    const scatter = e.isContender ? 4 : ours && analystQuali > 0 ? 5 : 8;
    e.qualifyScore = e.perfScore + rand(-scatter, scatter) + (ours ? Math.min(analystQuali, 14) - 4 : 0);
  });
  entries.sort((a, b) => b.qualifyScore - a.qualifyScore);
  entries.forEach((e, i) => { e.position = i + 1; });

  // Track lead changes
  let currentLeader = entries[0];
  let cautionCount  = 0;

  for (const phase of phases) {
    const phaseEvents = runPhase(entries, phase, track, currentLeader, cautionCount);
    events.push(...phaseEvents.events);
    if (phaseEvents.caution) cautionCount++;
    // Re-sort after phase
    entries.sort((a, b) => {
      if (a.dnf && !b.dnf) return 1;
      if (!a.dnf && b.dnf) return -1;
      if (a.dnf && b.dnf) return b.dnfLap - a.dnfLap; // later DNF = better
      return a.position - b.position;
    });
    entries.forEach((e, i) => { if (!e.dnf) e.position = i + 1; });

    // Check for new leader
    const leader = entries.find(e => !e.dnf);
    if (leader && leader.id !== currentLeader.id) {
      currentLeader = leader;
      const tmpl = pick(RACE_EVENTS.leadChange);
      events.push({
        phase,
        type: 'lead_change',
        text: tmpl.replace('{car}', leader.displayName).replace('{lap}', randInt(20, track.laps - 20)),
        isPlayer: leader.isPlayer,
      });
    }
  }

  // Final positions.
  // These MUST come from the running order the phases produced - the closing
  // phase decides the race. Re-sorting on the pre-race perfScore here threw
  // the whole race away and handed the win to whoever qualified strongest,
  // so the car reported leading at the flag could still lose.
  entries.sort((a, b) => {
    if (a.dnf && !b.dnf) return 1;
    if (!a.dnf && b.dnf) return -1;
    if (a.dnf && b.dnf) return b.dnfLap - a.dnfLap;
    return a.position - b.position;
  });
  entries.forEach((e, i) => { e.position = i + 1; });

  // Build results array
  const results = entries.map(e => ({
    entrantId:   e.id,
    carId:       e.carId || null,
    displayName: e.displayName,
    teamName:    e.teamName,
    teamColor:   e.teamColor,
    position:    e.position,
    dnf:         e.dnf,
    raceHealth: featureRules.damage ? clamp((game.cars.find(c=>c.id===e.carId)?.condition ?? 100)-(e.damageTaken||0),0,100) : undefined,
    crashes: e.crashes||0,
    isPlayer:    e.isPlayer,
    points:      series.points[e.position - 1] || 0,
    prize:       e.dnf ? Math.round(series.prize[Math.min(e.position - 1, series.prize.length - 1)] * 0.4)
                       : (series.prize[e.position - 1] || series.prize[series.prize.length - 1]),
  }));

  const playerResult = results.find(r => r.isPlayer) || null;

  return { results, events, playerResult };
}

// ─── Build entry list ────────────────────────────────────────
function buildEntryList(playerCarId, trackId, fullField = false) {
  const series  = SERIES[game.currentSeries];
  const entries = [];
  if (!game.cars.some(c => c.id === playerCarId) || hireForCar(playerCarId)) {
    throw new Error('The player must drive an available car owned by their team.');
  }

  // Player entry
  if (playerCarId) {
    const car = game.cars.find(c => c.id === playerCarId);
    if (car) {
      entries.push({
        id:          'player',
        carId:       car.id,
        displayName: `${game.teamName} / ${game.driverName || 'You'}`,
        teamName:    game.teamName,
        teamColor:   '#e8001d',
        isPlayer:    true,
        dnf:         false,
        // Performance inputs
        speed:       car.speed,
        handling:    car.handling,
        reliability: car.reliability,
        condition:   car.condition,
        driverSkill: game.playerSkill,
        hasCrchief:  game.staff.some(s => s.typeId === 'crew_chief'),
        hasEngineer: game.staff.some(s => s.typeId === 'engineer'),
        analysts:    analystCount(),
        staffSimulation: staffTotal('simulation'),
      });
    }
  }

  // Your other cars, driven by hired drivers. These are real entries: they
  // race, score points and appear in the standings under their driver's name.
  game.cars.forEach(car => {
    if (car.id === playerCarId) return;                 // that's the one you drive
    const hire = (game.hiredDrivers || []).find(h => h.carId === car.id);
    if (!hire) return;                                  // no driver = not entered
    const drv = HIREABLE_DRIVERS.find(d => d.id === hire.driverId);
    if (!drv) return;
    const carScore = (car.speed + car.handling + car.reliability) / 300;
    const skill    = driverRaceSkill(hire);    // live: develops over the season, moves with morale
    const power    = clamp(carScore * 0.72 + (skill / 100) * 0.28, 0.25, 0.98);
    entries.push({
      id:          car.id,
      carId:       car.id,
      displayName: `${game.teamName} / ${drv.name}`,
      teamName:    game.teamName,
      teamColor:   car.color || '#e8001d',
      isPlayer:    false,
      isTeammate:  true,
      dnf:         false,
      syntheticPower: power * (car.condition / 100),
      aggression:  (drv.aggression || 50) / 100,
    });
  });

  // AI team entries
  const contenders = championshipContenderIds();
  game.season.aiTeams.forEach(team => {
    team.cars.forEach(car => {
      entries.push({
        id:          car.id,
        displayName: `${team.name} / ${car.driverName}`,
        teamName:    team.name,
        teamColor:   team.color,
        isPlayer:    false,
        dnf:         false,
        syntheticPower: careerRivalPower(car, contenders.has(car.id)),
        isContender: contenders.has(car.id),
        aggression:  team.aggression,
      });
    });
  });

  // Pad to field size with generic backmarkers
  while (entries.length < series.fieldSize) {
    const tmpl = pick(AI_TEAM_TEMPLATES);
    entries.push({
      id:          uid(),
      displayName: `${tmpl.name} / ${pick(AI_DRIVER_NAMES)}`,
      teamName:    tmpl.name,
      teamColor:   tmpl.color,
      isPlayer:    false,
      dnf:         false,
      syntheticPower: rand(0.25, 0.45),
      aggression:  tmpl.aggression,
    });
  }

  // Do not accidentally omit a recurring contender just because a hired
  // teammate occupied the last available slot in a full field.
  entries.sort((a,b) => (b.isPlayer || b.isTeammate ? 2 : b.isContender ? 1 : 0) - (a.isPlayer || a.isTeammate ? 2 : a.isContender ? 1 : 0));
  return fullField ? entries : entries.slice(0, series.fieldSize);
}

// ─── Merge a real 3D finish into simulated results ───────────
// The player's actual on-track finish replaces their simulated one. Everyone
// else has to shift around them, otherwise two cars share a position and one
// position goes missing (the "duplicate positions in the Top 10" bug).
function reRankWithPlayerAt(results, playerPosition) {
  const series  = SERIES[game.currentSeries];
  const player  = results.find(r => r.isPlayer);
  const others  = results.filter(r => !r.isPlayer)
                         .sort((a, b) => a.position - b.position);

  // Finishers first, DNFs always at the back
  const running = others.filter(r => !r.dnf);
  const retired = others.filter(r => r.dnf);

  const idx = clamp(playerPosition - 1, 0, running.length);
  if (player) running.splice(idx, 0, player);

  const ordered = [...running, ...retired];
  return ordered.map((r, i) => {
    const pos = i + 1;
    const prizeTable = series.prize;
    const basePrize  = prizeTable[pos - 1] !== undefined
      ? prizeTable[pos - 1]
      : prizeTable[prizeTable.length - 1];
    return {
      ...r,
      position: pos,
      points:   r.dnf ? 0 : (series.points[pos - 1] || 0),
      prize:    r.dnf ? Math.round(basePrize * 0.4) : basePrize,
    };
  });
}

// ─── Merge the whole team's real 3D finish into simulated results ────
// Every car of yours that ran on track (you and any team-mates) is placed in
// the order they actually finished, relative to each other. The simulated
// field then fills in around them, keeping every position unique.
//
// Without this only the player's result was real, so a team-mate you shoved to
// the win could still be shown mid-pack.
function reRankWithTeamOrder(results, playerPosition, trackOrder) {
  const series = SERIES[game.currentSeries];
  const order  = trackOrder || [];
  if (!order.length) return reRankWithPlayerAt(results, playerPosition);

  // The 3D race IS the race, so its finishing order is authoritative for the
  // WHOLE field, not just your cars. An earlier version kept your team as one
  // contiguous block anchored on your own finish, which quietly moved a
  // team-mate who had actually won back to just ahead of you whenever a rival
  // finished between the two of you.
  const pool = results.slice();
  const used = new Array(pool.length).fill(false);
  const driverOf = r => String(r.displayName || '').split(' / ').pop().trim();

  const take = pred => {
    for (let i = 0; i < pool.length; i++) {
      if (!used[i] && pred(pool[i])) { used[i] = true; return pool[i]; }
    }
    return null;
  };

  // Resolve every identifiable car before consuming fallbacks. Otherwise an
  // unmatched guest car near the front can steal a result that has a stable
  // match later in the order, shifting two identities instead of one.
  const slots = order.map(o => {
    let r = null;
    if (o.isPlayer)         r = take(x => x.isPlayer);
    else if (o.entrantId)   r = take(x => x.entrantId === o.entrantId); // stable AI identity
    if (!r && o.carId)      r = take(x => x.carId === o.carId);         // your other cars
    if (!r && o.label)      r = take(x => driverOf(x) === String(o.label).trim());
    return { o, r };
  });

  const ordered = [];
  for (const slot of slots) {
    const { o } = slot;
    let r = slot.r;
    let usedFallback = false;
    if (!r) {
      r = take(x => !x.isPlayer);                                      // any spare rival
      usedFallback = !!r;
    }
    // Older saves can still need a temporary race-day backmarker. When no
    // stable result identity exists, preserve the driver and team that were
    // actually shown on track instead of displaying a different simulated car.
    if (r && usedFallback && o.label) {
      const driver = String(o.label).trim();
      const teamName = o.teamName || r.teamName;
      r = {
        ...r,
        entrantId:  o.entrantId || r.entrantId,
        displayName: teamName ? `${teamName} / ${driver}` : driver,
        teamName,
        teamColor:  o.teamColor || r.teamColor,
      };
    }
    // Retirement is decided on track too. The simulation runs its own
    // reliability rolls, and letting those stand would retire a car that
    // plainly took the flag in front of you.
    if (r) ordered.push(r.dnf === !!o.dnf ? r : { ...r, dnf: !!o.dnf });
  }
  // Anything the track order did not cover keeps its simulated order at the back
  for (let i = 0; i < pool.length; i++) if (!used[i]) ordered.push(pool[i]);

  // Retirements always classify behind the runners
  const runners = ordered.filter(r => !r.dnf);
  const retired = ordered.filter(r => r.dnf);

  return [...runners, ...retired].map((r, i) => {
    const pos = i + 1;
    const table = series.prize;
    const base  = table[pos - 1] !== undefined ? table[pos - 1] : table[table.length - 1];
    return {
      ...r,
      position: pos,
      points:   r.dnf ? 0 : (series.points[pos - 1] || 0),
      prize:    r.dnf ? Math.round(base * 0.4) : base,
    };
  });
}

// Voluntary Career withdrawal always classifies behind every other entrant,
// including other DNFs. Retain their running order and use existing DNF scoring.
function classifyQuitDNF(results) {
  const player = results.find(r => r.isPlayer);
  if (!player) throw new Error('A Career withdrawal requires the player entry.');
  const series = SERIES[game.currentSeries];
  return [...results.filter(r => !r.isPlayer), {...player, dnf:true}].map((r, i) => {
    const position = i + 1;
    const prize = series.prize[position - 1] ?? series.prize[series.prize.length - 1];
    return {...r, position, points:r.dnf ? 0 : (series.points[position - 1] || 0), prize:r.dnf ? Math.round(prize * .4) : prize};
  });
}

// ─── Calculate performance score ─────────────────────────────
function calcPerf(entry, track) {
  if (entry.syntheticPower !== undefined) {
    // AI / hired entry: use synthetic power directly.
    // Rival teams get a difficulty bump; your own cars do not.
    const diff = difficultyById(game.difficulty || DEFAULT_DIFFICULTY);
    const mult = entry.isTeammate ? 1 : diff.aiPower;
    const base = entry.syntheticPower * 100 * mult;
    const scatter = entry.isContender ? 3 : 6;
    return base + rand(-scatter, scatter);
  }

  // Player entry with real stats
  const sw  = track.speedW;
  const hw  = track.handW;
  const wt  = sw + hw;
  const raw = (entry.speed * sw + entry.handling * hw) / wt;
  const condMod   = entry.condition / 100;
  const skillMod  = 0.25 + entry.driverSkill / 100 * 0.35; // 0.25–0.60
  const chiefBonus = entry.hasCrchief ? 2 : 0;
  const engBonus   = entry.hasEngineer ? 2 : 0;
  const analystBonus = (entry.analysts || 0) * 2;   // setup work found in the data
  const supportBonus = entry.staffSimulation ?? (chiefBonus + engBonus + analystBonus);
  const base = raw * condMod + entry.driverSkill * 0.1 + supportBonus;
  return clamp(base, 10, 99) + rand(-5, 5);
}

// ─── Run a single race phase ──────────────────────────────────
function runPhase(entries, phase, track, currentLeader, cautionCount) {
  const events  = [];
  let   caution = false;
  const liveEntries = entries.filter(e => !e.dnf);

  // --- Position churn ---
  // Re-evaluate performance with fresh noise.
  // Track position is sticky: where you qualified sets the opening phase, and
  // running up front is worth a little every phase after. Without this the
  // grid was decorative and qualifying could not matter.
  const fieldN = liveEntries.length || 1;
  liveEntries.forEach(e => {
    const gridEdge = phase === 'start' ? (e.qualifyScore - e.perfScore) * 0.8 : 0;
    const momentum = e.position ? (fieldN - e.position) / fieldN * 6 : 0;
    const scatter = e.isContender ? 5 : 10;
    e.phaseScore = e.perfScore + rand(-scatter, scatter) + gridEdge + momentum;
    if(e.simCrashPhase===phase) {
      e.crashes=1;e.damageTaken=18;e.incidentPenalty=14;
      events.push({phase,type:'contact',text:`${e.displayName} spins after contact, recovers and rejoins at reduced pace.`,isPlayer:e.isPlayer});
    }
    e.phaseScore-=(e.incidentPenalty||0);
    const features=raceFeatureRules(game.difficulty,game.raceRules);
    if(features.damage) e.damageTaken=(e.damageTaken||0)+rand(0,2);

  });

  // Sort by phaseScore
  const active = liveEntries.filter(e => !e.dnf).sort((a, b) => b.phaseScore - a.phaseScore);
  active.forEach((e, i) => { e.position = i + 1; });

  // --- Caution flag (random, less likely late) ---
  const cautionChance = raceFeatureRules(game.difficulty,game.raceRules).crashes ? (phase === 'finish' ? 0.04 : 0.08) : 0;
  if (Math.random() < cautionChance && cautionCount < 4) {
    caution = true;
    events.push({
      phase,
      type:     'caution',
      text:     pick(RACE_EVENTS.caution),
      isPlayer: false,
    });
    // Bunch the field up after caution
    active.forEach((e, i) => {
      const bunching = rand(0, 3);
      e.position = clamp(e.position + (Math.random() > 0.5 ? -1 : 1) * Math.floor(bunching), 1, active.length);
    });
    // Re-sort
    active.sort((a, b) => a.position - b.position);
    active.forEach((e, i) => { e.position = i + 1; });
  }

  // --- Player-specific event ---
  const playerEntry = entries.find(e => e.isPlayer && !e.dnf);
  if (playerEntry && Math.random() < 0.35) {
    const isGood = Math.random() < 0.55;
    const eventText = isGood ? pick(RACE_EVENTS.good) : pick(RACE_EVENTS.bad);
    if (!isGood) {
      playerEntry.position = clamp(playerEntry.position + randInt(1, 4), 1, active.length);
    } else {
      playerEntry.position = clamp(playerEntry.position - randInt(1, 3), 1, active.length);
    }
    events.push({
      phase,
      type:     isGood ? 'player_good' : 'player_bad',
      text:     eventText,
      isPlayer: true,
    });
  }

  return { events, caution };
}

// ─── Build the final results for the race modal ───────────────
function formatRaceResults(results) {
  const series = SERIES[game.currentSeries];
  return results.map(r => {
    const pts = series.points[r.position - 1] || 0;
    return { ...r, pts };
  });
}
