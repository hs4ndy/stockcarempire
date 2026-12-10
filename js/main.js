// ============================================================
// STOCK CAR EMPIRE - Main Entry Point & Event Handling
// ============================================================

// ─── Race playback state ──────────────────────────────────────
let racePlayback = {
  results: null,
  events:  null,
  playerResult: null,
  step: 0,
  speed: 1,       // 1 = normal, 3 = fast, 99 = instant
  timer: null,
  skipRequested: false,
};

// ─── Startup ─────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  showScreen('intro');
});

function enterGame() {
  if (!game) return;
  try {
    showScreen('game');
    updateHeader();
    showTab('dashboard');
    if (showPendingTrophy() || showPendingRivalry(returnFromRaceNews) || showPendingCrewEvent(returnFromRaceNews)) return;
    offerCareerTutorial();
    showRetirementNotice();
  } catch (e) {
    console.error('Failed to load game UI:', e);
    toast('Save file could not be loaded. Starting fresh.', 'error');
    deleteSave();
    showScreen('intro');
  }
}

// ─── Intro / New Game ─────────────────────────────────────────
function openIntroPanel(key, focusTarget) {
  const popup = document.getElementById('intro-popup');
  const home = document.querySelector('.intro-layout');
  const isHome = key === 'home';
  home.inert = !isHome;
  popup.hidden = isHome;
  for (const panel of popup.querySelectorAll('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== key;
  }
  if (!isHome) {
    const title = document.getElementById('intro-title-' + key);
    popup.firstElementChild.setAttribute('aria-labelledby', title.id);
    (focusTarget || title).focus();
  } else {
    focusTarget?.focus();
  }
}

function backFromIntroPanel() {
  const current = document.querySelector('#intro-popup [data-panel]:not([hidden])')?.dataset.panel;
  if (!current) return;
  if (current === 'lan' && typeof lanCancelJoin === 'function') lanCancelJoin();
  const parent = current === 'career' ? 'single' : current === 'lan' ? 'multi' : 'home';
  openIntroPanel(parent, document.querySelector('[data-menu="' + current + '"]'));
}

document.getElementById('screen-intro')?.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.menu) openIntroPanel(button.dataset.menu);
  else if (button?.hasAttribute('data-back') || event.target.id === 'intro-popup') backFromIntroPanel();
});

document.getElementById('intro-popup')?.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    backFromIntroPanel();
  }
  if (event.key !== 'Tab') return;
  const controls = [...event.currentTarget.querySelectorAll('section:not([hidden]) :is(button, input):not(:disabled)')]
    .filter(control => control.getClientRects().length);
  const first = controls[0], last = controls[controls.length - 1];
  if (!first) return;
  if (event.shiftKey && (document.activeElement === first || document.activeElement.tagName === 'H3')) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

document.getElementById('btn-start-new')?.addEventListener('click', () => {
  showScreen('setup');
});

document.getElementById('btn-load-game')?.addEventListener('click', () => {
  openIntroPanel('home');
  showLoadModal();
});

document.getElementById('btn-dual-race')?.addEventListener('click', () => {
  quickRacePlayers = 2;
  showQuickRaceScreen();
});
document.getElementById('btn-quick-race')?.addEventListener('click', () => {
  quickRacePlayers = 1;
  showQuickRaceScreen();
});

// New career is a two-step setup: details, then difficulty.
let pendingCareer = null;
let setupDifficulty = DEFAULT_DIFFICULTY;

document.getElementById('btn-create-team')?.addEventListener('click', () => {
  const teamName   = document.getElementById('inp-team-name').value.trim();
  const driverName = document.getElementById('inp-driver-name').value.trim();
  const carName    = document.getElementById('inp-car-name').value.trim();
  if (!teamName)   { toast('Please enter a team name.', 'warning'); return; }
  if (!driverName) { toast('Please enter a driver name.', 'warning'); return; }
  if (!carName)    { toast('Please name your first car.', 'warning'); return; }
  pendingCareer = { teamName, driverName, carName };
  showSetupDifficulty();
});

function renderSetupDifficultyCards() {
  const grid = document.getElementById('setup-difficulty-grid');
  if (!grid) return;
  grid.innerHTML = DIFFICULTIES.filter(d => d.id !== 'allout').map(d => `
    <button type="button" class="difficulty-card${d.id === setupDifficulty ? ' selected' : ''}"
         data-diff="${d.id}" aria-pressed="${d.id === setupDifficulty}" onclick="setSetupDifficulty('${d.id}')">
      <span class="difficulty-name">${d.name}</span>
      <span class="difficulty-blurb">${d.blurb}</span>
    </button>`).join('');
}

function setSetupDifficulty(id) {
  const keepFocus = document.activeElement?.matches('#setup-difficulty-grid .difficulty-card');
  setupDifficulty = id;
  renderSetupDifficultyCards();
  if (keepFocus) document.querySelector(`#setup-difficulty-grid [data-diff="${id}"]`)?.focus();
}

function showSetupDifficulty() {
  document.querySelector('#screen-setup .setup-panel:not(#setup-difficulty)')?.classList.add('hidden');
  document.getElementById('setup-difficulty')?.classList.remove('hidden');
  renderSetupDifficultyCards();
}

function backToSetupDetails() {
  document.getElementById('setup-difficulty')?.classList.add('hidden');
  document.querySelector('#screen-setup .setup-panel:not(#setup-difficulty)')?.classList.remove('hidden');
}

document.getElementById('btn-begin-career')?.addEventListener('click', () => {
  if (!pendingCareer) { backToSetupDetails(); return; }
  const { teamName, driverName, carName } = pendingCareer;
  newGame(teamName, driverName, carName);
  game.difficulty = setupDifficulty;
  const d = difficultyById(setupDifficulty);
  toast(`Welcome to Stock Car Empire, ${driverName} - racing on ${d.name}.`, 'success', 5000);
  pendingCareer = null;
  backToSetupDetails();          // reset the screen for next time
  enterGame();
});

// Allow Enter key on setup form
document.getElementById('inp-car-name')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('btn-create-team').click();
});

// ─── Navigation ───────────────────────────────────────────────
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    showTab(tab);
    updateHeader();
  });
});

// ─── Quick Race ───────────────────────────────────────────────
function showQuickRaceScreen() {
  document.getElementById('quick-race-modal')?.remove();
  openIntroPanel('home');
  quickRaceStep=1;
  document.body.insertAdjacentHTML('beforeend', renderQuickRaceModal());
  if (quickRaceSeries !== null) selectQuickRaceSeries(quickRaceSeries);
  const results = document.getElementById('screen-quick-results');
  if (results) results.inert = true;
  const modal = document.getElementById('quick-race-modal');
  modal.querySelector('button').focus();
  modal.onkeydown = event => {
    if (event.key === 'Escape') closeQuickRaceSettings();
    if (event.key !== 'Tab') return;
    const controls = [...modal.querySelectorAll('button:not(:disabled),input,select')].filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
}

// Quick Race difficulty is chosen in the modal before launching
let quickRaceDifficulty = DEFAULT_DIFFICULTY;
let quickRaceLength = 'standard';
const quickRaceRules={crashes:true,damage:true};
let quickRaceSeries = null;
let quickRaceStep=1;
let quickRacePlayers = 1;
const quickRaceCars = [{number: '1', color: '#e8001d'}, {number: '2', color: '#58a6ff'}];
let quickRaceLastResult = null;
let quickRaceCompleted = 0;
const quickRaceWins = [0, 0];
const quickRaceFinishes = [[], []];
const quickRacePoints = [0, 0];

function showQuickRaceResults() {
  document.getElementById('screen-quick-results')?.remove();
  showScreen('intro');
  document.getElementById('screen-intro').inert = true;
  document.body.insertAdjacentHTML('beforeend', renderQuickRaceResults());
  document.getElementById('screen-quick-results').onkeydown = event => {
    if (event.key === 'Escape') leaveQuickRaceResults();
    if (event.key !== 'Tab') return;
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const first = buttons[0], last = buttons.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const photo = quickRaceLastResult?.photo?.canvas;
  if (photo) {
    photo.setAttribute('role', 'img');
    photo.setAttribute('aria-label', 'Trackside photograph of the last race finish');
    document.getElementById('quick-finish-photo').prepend(photo);
  }
  document.getElementById('quick-race-again').focus();
}

function closeQuickRaceSettings() {
  document.getElementById('quick-race-modal')?.remove();
  if (quickRaceLastResult) showQuickRaceResults();
  else document.querySelector('[data-menu="' + (quickRacePlayers === 2 ? 'multi' : 'single') + '"]')?.focus();
}

function leaveQuickRaceResults() {
  quickRaceLastResult = null;
  quickRaceCompleted = 0;
  quickRaceWins.fill(0);
  quickRaceFinishes.forEach(finishes => finishes.length = 0);
  quickRacePoints.fill(0);
  document.getElementById('screen-quick-results')?.remove();
  document.getElementById('screen-intro').inert = false;
  showScreen('intro');
  document.querySelector('#screen-intro [data-panel]:not([hidden]) button')?.focus();
}
function setQuickRaceCar(index, key, value) {
  const car = quickRaceCars[index];
  if (key === 'number') {
    const number = normalizeCarNumber(value);
    if (number) car.number = number;
  }
  if (key === 'color' && /^#[0-9a-f]{6}$/i.test(value)) car.color = value;
  const root = document.getElementById(`quick-player-${index + 1}`);
  if (!root) return;
  const preview = root.querySelector('.quick-car-preview');
  preview.style.setProperty('--car-color', car.color);
  const digits = preview.querySelector('strong');
  digits.textContent = carNumberKey(car.number);
  digits.style.color = carAppearance(car).numberColor;
  const numberInput = root.querySelector('#quick-solo-number');
  const paintInput = root.querySelector('#quick-solo-color');
  if (numberInput) numberInput.value = car.number;
  if (paintInput && paintInput.value !== car.color) paintInput.value = car.color;
  for (const swatch of root.querySelectorAll('.quick-swatch')) {
    swatch.setAttribute('aria-pressed', String(swatch.dataset.color === car.color));
  }
  refreshQuickRaceNumberWarning();
}
function refreshQuickRaceNumberWarning() {
  const duplicate = quickRacePlayers === 2 && carNumberKey(quickRaceCars[0].number) === carNumberKey(quickRaceCars[1].number);
  document.getElementById('quick-number-warning').hidden = !duplicate;
  document.querySelector('.quick-key-help').hidden = duplicate;
}


function setQuickRaceDifficulty(id) {
  quickRaceDifficulty = id;
  const hint=document.getElementById('quick-difficulty-hint');if(hint)hint.textContent={beginner:'Learn the draft.',amateur:'Find your rhythm.',semipro:'Keep the tow.',pro:'Earn every position.',allout:'Maximum competition.'}[id];
  const ruleRoot=document.getElementById("quick-race-rules");if(ruleRoot) ruleRoot.innerHTML=renderRaceRuleControls(id,quickRaceRules,"quick");
  document.querySelectorAll('#quick-race-modal .difficulty-card').forEach(el => {
    el.classList.toggle('selected', el.dataset.diff === id);
    el.setAttribute('aria-pressed', String(el.dataset.diff === id));
  });
}

function selectQuickRaceSeries(fieldSize) {
  quickRaceSeries = fieldSize;
  document.querySelectorAll('#quick-race-modal .quick-series-btn').forEach(el => {
    const selected = Number(el.dataset.fieldSize) === fieldSize;
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', String(selected));
  });
  const next=document.getElementById('quick-next');if(next)next.disabled=false;
  const confirmButton = document.getElementById('btn-quick-race-confirm');
  if (confirmButton) confirmButton.disabled = false;
}

function confirmQuickRace() {
  if (quickRaceSeries === null || quickRaceStep!==2) return;
  if (quickRacePlayers === 2 && carNumberKey(quickRaceCars[0].number) === carNumberKey(quickRaceCars[1].number)) {
    refreshQuickRaceNumberWarning();
    document.querySelector('#quick-player-2 button').focus();
    return;
  }
  handleStartQuickRace(quickRaceSeries);
}

function handleStartQuickRace(fieldSize) {
  const series = SERIES.find(s => s.fieldSize === fieldSize) || SERIES[0];
  if (quickRacePlayers === 2 && carNumberKey(quickRaceCars[0].number) === carNumberKey(quickRaceCars[1].number)) {
    showQuickRaceScreen();
    setQuickRaceStep(2);
    refreshQuickRaceNumberWarning();
    return;
  }
  quickRaceSeries = fieldSize;
  document.getElementById('quick-race-modal')?.remove();
  document.getElementById('screen-quick-results')?.remove();
  const AI_COLORS = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#c0392b','#16a085','#8e44ad','#2980b9','#27ae60'];
  const aiEntries = [];
  const usedNumbers = new Set(quickRaceCars.slice(0, quickRacePlayers).map(c => carNumberKey(c.number)));
  if (quickRacePlayers === 2) aiEntries.push({entrantId: 'player2', name: 'PLAYER 2', number: quickRaceCars[1].number, appearance:{...carAppearance(quickRaceCars[1]),hoodSponsorId:quickRaceCars[1].hoodSponsorId}, color: quickRaceCars[1].color, power: 0.75, isSecondPlayer: true});
  // Unique human driver names for the field
  const namePool = [...AI_DRIVER_NAMES].sort(() => Math.random() - 0.5);
  for (let i = 0; i < fieldSize - quickRacePlayers; i++) {
    const nm = namePool[i % namePool.length] + (i >= namePool.length ? ' Jr.' : '');
    const number = freeCarNumber(usedNumbers); usedNumbers.add(number);
    aiEntries.push({ entrantId: `quick-${i + 1}`, name: nm, color: AI_COLORS[i % AI_COLORS.length], number, power: rand(0.35, 0.80) });
  }
  showScreen('game-race');
  launch3DRace(
    { playerAppearance:{...carAppearance(quickRaceCars[0]),hoodSponsorId:quickRaceCars[0].hoodSponsorId}, playerColor: quickRaceCars[0].color, playerNumber: quickRaceCars[0].number, playerName: quickRacePlayers === 2 ? 'PLAYER 1' : 'YOU', dualPlayer: quickRacePlayers === 2, playerPower: 0.75, fieldSize,
      seriesId: series.id,
      difficulty: quickRaceDifficulty, raceLength:quickRaceLength, raceRules:{...quickRaceRules}, captureFinishPhoto:true, onQuit:leaveQuickRaceResults, aiEntries },
    (pos, order, photo, quitDNF, facts) => {
      quickRaceCompleted++;
      const players = order.filter(r => r.isPlayer).map(r => {
        const index = r.entrantId === 'player2' ? 1 : 0;
        if (r.position === 1) quickRaceWins[index]++;
        quickRaceFinishes[index].push(r.position);
        quickRacePoints[index] += r.dnf ? 0 : (series.points[r.position - 1] || 0);
        const averageFinish = quickRaceFinishes[index].reduce((sum, position) => sum + position, 0) / quickRaceFinishes[index].length;
        return {...r, index, start: facts.startingPositions[r.entrantId], wins:quickRaceWins[index], averageFinish,
          totalPoints:quickRacePoints[index], races:quickRaceFinishes[index].length,
          appearance:{...carAppearance(quickRaceCars[index])}};
      }).sort((a,b) => a.index-b.index);
      quickRaceLastResult = {players, photo, race:quickRaceCompleted};
      showQuickRaceResults();
    }
  );
}

// ─── Settings / Career ────────────────────────────────────────
function handleSetDifficulty(id) {
  const keepFocus = document.activeElement?.matches('#main-content .difficulty-card');
  const d = difficultyById(id);
  game.difficulty = d.id;
  retireExhaustedCars();
  saveGame();
  toast(`Difficulty set to ${d.name}.`, 'success');
  renderTab(activeTab());
  if (keepFocus) document.querySelector(`#main-content .difficulty-card[data-diff="${d.id}"]`)?.focus();
  showRetirementNotice();
}

function setCareerCarAppearance(carId, key, value) {
  const car = game.cars.find(c => c.id === carId);
  if (!car) return;
  if (key === 'number') {
    const res = setCarNumber(carId, value);
    if (!res.ok) toast(res.msg, 'error');
  } else if (key === 'color' && /^#[0-9a-f]{6}$/i.test(value)) setCarColor(carId,value);
  const root = document.getElementById(`career-custom-${carId}`);
  if (!root) return;
  root.querySelector('.quick-car-preview').style.setProperty('--car-color',car.color);
  root.querySelector('.quick-car-preview strong').textContent=carNumberKey(car.number);
  root.querySelector('input[inputmode="numeric"]').value=car.number;
  root.querySelector('input[type="color"]').value=car.color;
  root.querySelectorAll('[data-color]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.color===car.color)));
  document.querySelector(`#car-${carId} .car-num`).textContent=`#${car.number}`;
}

function handleSetCarColor(carId, color) {
  setCarColor(carId, color);
  // Update paint choices in place so the open section and keyboard focus stay put.
  const card = document.getElementById('car-' + carId);
  if (!card) return;
  card.querySelectorAll('.color-swatch').forEach(button => {
    const selected = button.dataset.color === color;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

async function handleSetCarNumber(carId) {
  const car = game.cars.find(c => c.id === carId);
  if (!car) return;
  const val = await gamePrompt(`Car number for "${car.name}" (1–99 or 01–09):`, car.number || 1);
  if (val === null) return;                       // cancelled
  const res = setCarNumber(carId, val);
  if (!res.ok) { toast(res.msg, 'error'); return; }
  toast(`${car.name} is now #${res.number}.`, 'success');
  renderTab(activeTab());                          // stay on the tab you're on
}

// Which career tab is currently showing
function activeTab() {
  return document.querySelector('.nav-btn.active')?.dataset.tab || 'dashboard';
}

// ─── Dashboard handlers ───────────────────────────────────────
function handleOpenRaceWeekend() {
  if (!currentRace()) return;
  showScreen('race-setup');
  document.getElementById('race-setup-content').innerHTML = renderRaceSetup();
}

// Races can no longer be skipped - run them or simulate them.
function handleSkipRace() {
  toast('Enter Race Weekend and choose Drive Race or Simulate Race to continue the season.', 'warning');
}

function handleEndSeason() {
  if (!isSeasonOver()) { toast('Season is not over yet!', 'warning'); return; }
  const info = endSeason();
  game.pendingSeasonNews=info;saveGame();
  // Show result modal
  document.body.insertAdjacentHTML('beforeend', renderEndSeasonModal(info));
}

function handleDismissEndSeason() {
  document.getElementById('end-season-modal')?.remove();
  updateHeader();
  renderTab('dashboard');
  if(game.pendingSeasonNews)showCareerMilestoneNews('season',game.pendingSeasonNews);
}

// ─── Garage handlers ─────────────────────────────────────────
// Modals must be children of <body>. Rendering them inside #main-content puts
// them under an element whose entry animation leaves a transform behind, which
// makes position:fixed resolve against that element - the overlay ends up at
// the bottom of the page instead of centred on screen.
function showUpgradeModal(carId) {
  document.getElementById('upgrade-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend', renderUpgradeModal(carId));
}

function closeUpgradeModal(event) {
  if (event && event.target.id !== 'upgrade-modal') return;
  document.getElementById('upgrade-modal')?.remove();
}

function handleRepair(carId, cost) {
  const result = repairCar(carId);
  if (!result.ok) { toast(result.msg, 'error'); return; }
  toast(`Car repaired for ${fmt$(result.cost)}.`, 'success');
  updateHeader();
  renderTab('garage');
}

function handleUpgrade(carId, upgradeId) {
  const scrollTop=document.querySelector('#upgrade-modal .modal-body')?.scrollTop||0;
  const result = upgradeCar(carId, upgradeId);
  if (!result.ok) { toast(result.msg, 'error'); return; }
  const car = game.cars.find(c => c.id === carId);
  const upg = CAR_CLASSES[car.classId].upgrades.find(u => u.id === upgradeId);
  toast(`${upg?.name} fitted.`, 'success');
  updateHeader();
  // Refresh the modal (tier counts move) and the garage behind it
  showUpgradeModal(carId);
  renderTab(activeTab());
  const body=document.querySelector('#upgrade-modal .modal-body');
  if(body)body.scrollTop=scrollTop;
}

async function handleUpgradeAll(carId) {
  const career = game;
  const car = career.cars.find(c => c.id === carId);
  if (!car) return;
  const quote = planAllCarUpgrades(car);
  if (!quote.parts.length || game.money < quote.cost) return;
  const confirmed = await gameConfirm(
    `Install ${quote.parts.length} parts for ${fmt$(quote.cost)}? This fills each tier with its lowest-cost remaining parts.`,
    'Upgrade All'
  );
  if (!confirmed || career !== game) return;
  const result = upgradeAllCarParts(carId, quote);
  if (!result.ok) {
    toast(result.msg, 'error');
    showUpgradeModal(carId);
    return;
  }
  toast(`Fitted ${result.count} parts for ${fmt$(result.cost)}.`, 'success');
  updateHeader();
  renderTab(activeTab());
  showUpgradeModal(carId);
  document.querySelector('#upgrade-modal .modal-close')?.focus();
}

async function handleRenameCar(carId) {
  const car = game.cars.find(c => c.id === carId);
  if (!car) return;
  const name = await gamePrompt('Enter new car name:', car.name);
  if (!name || !name.trim()) return;
  renameCar(carId, name);
  renderTab('garage');
}

async function handleSellCar(carId) {
  const car = game.cars.find(c => c.id === carId);
  if (!car) return;
  const cls = CAR_CLASSES[car.classId];
  const val = Math.round(cls.sellValue * (car.condition / 100));
  if (!await gameConfirm(`Sell ${car.name} for ${fmt$(val)}?`)) return;
  const result = sellCar(carId);
  if (!result.ok) { toast(result.msg, 'error'); return; }
  toast(`${car.name} sold for ${fmt$(result.value)}.`, 'success');
  updateHeader();
  renderTab('garage');
}

// ─── Team handlers ────────────────────────────────────────────
function handleHireStaff(typeId) {
  const result = hireStaff(typeId);
  if (!result.ok) { toast(result.msg, 'error'); return; }
  toast(`${result.name} hired!`, 'success');
  updateHeader();
  renderTab('team');
}

async function handleFireStaff(staffId) {
  const s = game.staff.find(st => st.id === staffId);
  if (!await gameConfirm(`Release ${s?.name} from your staff? Their salary payments will stop.`)) return;
  fireStaff(staffId);
  toast('Staff member released.', 'info');
  renderTab('team');
}

// Cars a hired driver could actually take: not the one you drive, and not
// already occupied by another hired driver.
function freeCarsForHire() {
  return (game.cars || []).filter(c =>
    c.assignedDriverId !== 'player' &&
    !(game.hiredDrivers || []).find(h => h.carId === c.id)
  );
}

function openHireDriverModal(driverId) {
  // You need a car before you can put a driver in one.
  if (!game.cars || game.cars.length === 0) {
    toast('No car - you must buy a car before hiring a driver.', 'error');
    return;
  }
  if (freeCarsForHire().length === 0) {
    toast('No free car - every car already has a driver. Buy another car first.', 'error');
    return;
  }
  document.getElementById('hire-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend', renderHireDriverModal(driverId));
}

function closeHireModal(event) {
  if (event && event.target.id !== 'hire-modal') return;
  document.getElementById('hire-modal')?.remove();
}

function confirmHireDriver(driverId) {
  const carId = document.getElementById('hire-car-select')?.value;
  if (!carId) { toast('Select a car.', 'warning'); return; }
  const result = hireDriver(driverId, carId);
  if (!result.ok) { toast(result.msg, 'error'); return; }
  const d = HIREABLE_DRIVERS.find(dr => dr.id === driverId);
  toast(`${d?.name} hired!`, 'success');
  document.getElementById('hire-modal')?.remove();
  updateHeader();
  renderTab('team');
}

async function handleFireDriver(driverId) {
  const entry = game.hiredDrivers.find(h => h.driverId === driverId);
  const d     = HIREABLE_DRIVERS.find(dr => dr.id === driverId);
  if (!await gameConfirm(`Release ${d?.name}?`)) return;
  fireDriver(driverId);
  toast(`${d?.name} released.`, 'info');
  renderTab('team');
}

// ─── Market handlers ──────────────────────────────────────────
async function handleBuyCar() {
  const name = await gamePrompt('Name your new car:');
  if (!name || !name.trim()) return;
  const result = buyCar(name.trim());
  if (!result.ok) { toast(result.msg, 'error'); return; }
  toast(`${name} added to your garage!`, 'success');
  updateHeader();
  renderTab('market');
}

// ─── Bank ─────────────────────────────────────────────────────
function handleTakeLoan(offerId) {
  const res = takeLoan(offerId);
  if (!res.ok) { toast(res.msg, 'error'); return; }
  toast(`${res.loan.name}: ${fmt$(res.loan.principal)} received. Repay ${fmt$(res.loan.balance)} within ${res.loan.term} races.`, 'success', 6000);
  updateHeader();
  renderTab('market');
}

function handleRepayLoan(loanId, amount) {
  const res = repayLoan(loanId, amount);
  if (!res.ok) { toast(res.msg, 'error'); return; }
  toast(res.cleared ? `Loan cleared - ${fmt$(res.paid)} paid.` : `${fmt$(res.paid)} paid off.`, 'success');
  updateHeader();
  renderTab('market');
}

function handleDonate(causeId) {
  const res = donateToCharity(causeId);
  if (!res.ok) { toast(res.msg, 'error'); return; }
  toast(`${fmt$(res.cost)} pledged to ${res.name}. Reputation now ${res.reputation}.`, 'success', 5000);
  updateHeader();
  renderTab('market');
}

// ─── Race Weekend ─────────────────────────────────────────────
// Cars with nobody in them simply sit the race out - that is not an error.
// Returns { error } if the team genuinely cannot enter, plus { idle } listing
// any car being left at home so we can say so.
function validateRaceEntry(playerCarId) {
  if (!game.cars || game.cars.length === 0) {
    return { error: 'No active car. Buy a replacement in Market, or take out a loan if needed. Retired cars are in the Garage graveyard.' };
  }
  if (!game.cars.some(c => c.id === playerCarId && !hireForCar(c.id))) {
    return { error: 'You need an available car to drive. Release a driver or buy another car before racing.' };
  }

  const rules=raceFeatureRules(game.difficulty,game.raceRules);
  if(rules.damage && enteredCars(playerCarId).some(c=>c.condition<=0)) return {error:'Repair the entered cars in Garage before racing: an entered car has zero condition.'};
  const idle = game.cars.filter(c =>
    c.id !== playerCarId && !hireForCar(c.id)
  );
  return { error: null, idle };
}

// Cars that will actually take the green: yours plus any with a hired driver
function enteredCars(playerCarId) {
  return game.cars.filter(c => c.id === playerCarId || hireForCar(c.id));
}

// Every career race includes the player driving an unoccupied owned car.
function selectPlayerRaceCar() {
  const available = game.cars.filter(c => !hireForCar(c.id));
  const selectedId = document.querySelector('input[name="drive-car"]:checked')?.value;
  const car = available.find(c => c.id === selectedId)
    || available.find(c => c.assignedDriverId === 'player') || available[0];
  if (!car) return null;
  game.cars.forEach(c => {
    if (c === car) c.assignedDriverId = 'player';
    else if (c.assignedDriverId === 'player') c.assignedDriverId = null;
  });
  return car.id;
}

// Tell the player which cars are staying home, without blocking them
function noteIdleCars(idle) {
  if (!idle || !idle.length) return;
  const names = idle.map(c => `#${c.number || 1} ${c.name}`).join(', ');
  toast(`${names} ${idle.length === 1 ? 'has' : 'have'} no driver and will not be entered.`, 'warning', 5000);
}

function handleStartRace() {
  const race   = currentRace();
  const series = SERIES[game.currentSeries];

  // Determine which car the player is driving
  const playerCarId = selectPlayerRaceCar();

  // Cars without a driver just sit this one out
  const check = validateRaceEntry(playerCarId);
  if (check.error) { toast(check.error, 'error', 6000); return; }
  noteIdleCars(check.idle);

  // Entry fee is charged per car actually entered, not per car owned
  const entryFee = series.entryFee * Math.max(1, enteredCars(playerCarId).length);
  if (game.money < entryFee) {
    toast(`You need ${fmt$(entryFee)} to enter these cars. Take out a loan in Market > Loans and Financing, or enter fewer cars.`, 'error');
    return;
  }
  game.money -= entryFee;

  // Player power based on their car + skill
  const pCar = game.cars.find(c => c.assignedDriverId === 'player') || game.cars[0];
  const playerPower = careerRacePower(pCar, game.playerSkill);

  // Build AI entry list for 3D race
  const aiEntries = [];
  const usedNums  = new Set([carNumberKey(pCar?.number || 1)]);
  const usedNames = new Set([game.driverName || game.teamName]);

  const nextNum = (preferred) => {
    let n = preferred;
    if (!n || usedNums.has(carNumberKey(n))) { do { n = randInt(2, 99); } while (usedNums.has(String(n))); }
    usedNums.add(carNumberKey(n));
    return n;
  };
  // Drivers are people - always show a human name in the race, never a team word.
  const nextDriverName = (preferred) => {
    if (preferred && !usedNames.has(preferred)) { usedNames.add(preferred); return preferred; }
    const free = AI_DRIVER_NAMES.filter(n => !usedNames.has(n));
    const nm = free.length ? pick(free) : `${pick(AI_DRIVER_NAMES).split(' ')[1]} #${usedNames.size}`;
    usedNames.add(nm);
    return nm;
  };

  // Player's own teammate cars (other cars in game.cars not driven by player)
  game.cars.forEach(car => {
    if (car.id === pCar?.id) return; // skip the car the player is driving
    const hired = hireForCar(car.id);
    if (!hired) return;                    // nobody in it - stays in the garage
    const hiredName = HIREABLE_DRIVERS.find(d => d.id === hired.driverId)?.name;
    if (!car.driverName) car.driverName = nextDriverName();
    // Teammate pace reflects both the car and how good the driver has become
    aiEntries.push({
      entrantId:  car.id,
      name:       nextDriverName(hiredName || car.driverName),
      teamName:   game.teamName,
      color:      car.color || pCar?.color || '#e8001d',
      number:     nextNum(car.number),
      power:      careerRacePower(car, driverRaceSkill(hired)),
      appearance:{...carAppearance(car),hoodSponsorId:careerPrimaryLogoId()},
      isTeammate: true,
      health: car.condition,
      carId:      car.id,          // lets the 3D result map back to this car
    });
  });

  const contenders = championshipContenderIds();
  game.season.aiTeams.forEach(team => {
    team.cars.forEach(car => {
      aiEntries.push({
        entrantId: car.id,
        name:      nextDriverName(car.driverName),
        teamName:  team.name,
        color:     car.color || team.color,
        number:    nextNum(car.number),
        power:     careerRivalPower(car, contenders.has(car.id)),
        raceNerve: contenders.has(car.id) ? 1.12 : undefined,
        isContender: contenders.has(car.id),
        isRival: (game.rivalries||[]).includes(car.id),
      });
    });
  });
  // Pad with generic backmarkers to fill field
  while (aiEntries.length < series.fieldSize - 1) {
    const tmpl = pick(AI_TEAM_TEMPLATES);
    aiEntries.push({
      entrantId: uid(),
      name: nextDriverName(),
      teamName: tmpl.name,
      color: tmpl.color,
      number: nextNum(),
      power: rand(0.28, 0.48),
    });
  }

  // Switch to race screen and launch 3D
  // Retain owned entries and the season's contenders when a full field must
  // leave out ordinary rivals. Grid order is determined separately below.
  aiEntries.sort((a,b) => (b.isTeammate ? 2 : b.isContender ? 1 : 0) - (a.isTeammate ? 2 : a.isContender ? 1 : 0));
  showScreen('game-race');

  launch3DRace(
    {
      playerAppearance:{...carAppearance(pCar),hoodSponsorId:careerPrimaryLogoId()},
      playerColor:  pCar?.color  || '#e8001d',
      playerNumber: pCar?.number || 1,
      playerPower,
      playerName:   game.driverName || game.teamName,
      playerCarId,
      fieldSize:    aiEntries.length + 1,
      seriesId:     series.id,
      difficulty:   game.difficulty || DEFAULT_DIFFICULTY,
      raceRules: {...game.raceRules},
      raceLength: game.raceLength,
      playerHealth: pCar?.condition ?? 100,
      quitWithDNF: true,
      rivalryContacts: true,
      qualifyBoost: Math.round(staffTotal('qualifying') / ANALYST_QUALI_BONUS),   // Data Analysts sharpen the grid draw
      qualifyAI:    true,
      aiEntries:    aiEntries,
    },
    (playerPosition, trackOrder, finishPhoto, quitDNF = false, raceFacts = {}) => {
      // 3D race complete - playerPosition is 1-indexed finish position
      // Run background sim to get AI standings (player result will be overridden)
      const simResult = simulateRace({ playerCarId, trackId: race.trackId, fullField: true });

      // Your team-mates raced on track alongside you, so their real finishing
      // order has to carry over too - otherwise the car you pushed to the win
      // shows up somewhere else entirely in the results.
      // The FULL on-track order, every car - not just ours. Filtering this to
      // our own cars made the merge treat those few entries as the whole
      // field, handing them the top positions regardless of where they really
      // finished.
      const teamOrder = trackOrder || [];

      // Slot the player's real 3D finish into the field, shifting everyone
      // else so every position stays unique.
      const stub = {
        entrantId:   'player',
        carId:       playerCarId,
        displayName: `${game.teamName} / ${game.driverName || 'You'}`,
        teamName:    game.teamName,
        teamColor:   pCar?.color || '#e8001d',
        isPlayer:    true,
        dnf:         false,
        position:    playerPosition,
      };
      const merged     = simResult.results.map(r => (r.isPlayer ? stub : r));
      let allResults = reRankWithTeamOrder(merged, playerPosition, teamOrder);
      if (quitDNF) allResults = classifyQuitDNF(allResults);
      for(const actual of teamOrder) {
        const result=allResults.find(r=>r.entrantId===actual.entrantId || (actual.carId && r.carId===actual.carId));
        if(result){result.raceHealth=actual.raceHealth;result.crashes=actual.crashes;}
      }
      const pr         = allResults.find(r => r.isPlayer);
      pr.startingPosition = raceFacts.startingPosition ?? null;
      pr.simulated = false;
      const prize      = pr.prize;
      const pts        = pr.points;

      applyRaceResults(allResults);

      // Persist race state
      race.status       = 'completed';
      race.playerResult = pr;
      race.playerPoints = pts;
      race.earnings     = prize;

      if (!quitDNF) declareContactRivalry(teamOrder);
      postRaceUpdate(pr, prize, allResults);
      saveGame();
      prepareCareerNews(race, pr, finishPhoto, false, quitDNF);

      // Show results modal over the now-blank race screen
      showScreen('game');
      document.body.insertAdjacentHTML('beforeend',
        renderRaceResultsModal(allResults, [], pr)
      );
    }
  );
}

// ─── Simulate Race (instant, no 3D) ───────────────────────────
function handleSimulateRace() {
  const race   = currentRace();
  const series = SERIES[game.currentSeries];
  if (!race) return;

  // Determine player car
  const playerCarId = selectPlayerRaceCar();

  const check = validateRaceEntry(playerCarId);
  if (check.error) { toast(check.error, 'error', 6000); return; }
  noteIdleCars(check.idle);

  // Deduct entry fee - only for cars actually entered
  const entryFee = series.entryFee * Math.max(1, enteredCars(playerCarId).length);
  if (game.money < entryFee) {
    toast(`You need ${fmt$(entryFee)} to enter these cars. Take out a loan in Market > Loans and Financing, or enter fewer cars.`, 'error');
    return;
  }
  game.money -= entryFee;

  // Run full simulation
  const simResult = simulateRace({ playerCarId, trackId: race.trackId });
  const pr = simResult.playerResult;
  if (!pr) { toast('Simulation error.', 'error'); return; }

  pr.simulated = true;
  applyRaceResults(simResult.results);
  race.status       = 'completed';
  race.playerResult = pr;
  race.playerPoints = pr.points;
  race.earnings     = pr.prize;
  postRaceUpdate(pr, pr.prize, simResult.results);
  saveGame();
  prepareCareerNews(race, pr, null, true);

  showScreen('game');
  document.body.insertAdjacentHTML('beforeend',
    renderRaceResultsModal(
      simResult.results.sort((a, b) => a.position - b.position),
      simResult.events,
      pr
    )
  );
}

// ─── Kept for potential future use (unused with 3D mode) ──────
function handleRaceSkipToEnd() {}
function handleRaceSpeed() {}

// ─── (Legacy playback removed - replaced by 3D race) ─────────
function startRacePlayback(results, events, playerResult) {
  // no-op placeholder
  setPhaseLabel('start');
  scheduleNextEvent();
}

function scheduleNextEvent() {
  if (racePlayback.skipRequested) { finishRacePlayback(); return; }
  const delay = racePlayback.speed === 1 ? 900 : 350;
  racePlayback.timer = setTimeout(showNextEvent, delay);
}

function showNextEvent() {
  const { events, step } = racePlayback;
  if (step >= events.length) {
    finishRacePlayback();
    return;
  }

  const evt = events[step];
  racePlayback.step++;

  // Update phase label
  if (evt.phase) setPhaseLabel(evt.phase);

  // Add event to log
  const log = document.getElementById('race-events');
  if (log) {
    const el = document.createElement('div');
    el.className = `race-event evt-${evt.type} ${evt.isPlayer ? 'evt-player' : ''}`;
    el.textContent = evt.text;
    log.prepend(el);
    // Limit to 15 entries
    while (log.children.length > 15) log.removeChild(log.lastChild);
  }

  // Refresh leaderboard every few events
  if (racePlayback.step % 3 === 0) {
    const lb = document.getElementById('race-leaderboard');
    if (lb) lb.innerHTML = renderLeaderboard(racePlayback.results, true);
  }

  scheduleNextEvent();
}

function setPhaseLabel(phase) {
  const el = document.getElementById('race-phase-label');
  if (el) el.textContent = PHASE_LABELS[phase] || phase;
}

function finishRacePlayback() {
  if (racePlayback.timer) clearTimeout(racePlayback.timer);

  const lb = document.getElementById('race-leaderboard');
  if (lb) lb.innerHTML = renderLeaderboard(racePlayback.results, true);
  setPhaseLabel('finish');

  const log = document.getElementById('race-events');
  if (log) {
    const el = document.createElement('div');
    el.className = 'race-event evt-finish';
    el.textContent = 'Checkered flag - race complete.';
    log.prepend(el);
  }

  // Show results modal after short delay
  setTimeout(() => {
    document.body.insertAdjacentHTML('beforeend',
      renderRaceResultsModal(racePlayback.results, racePlayback.events, racePlayback.playerResult)
    );
  }, 800);
}

// ─── Save reminder ────────────────────────────────────────────
// Auto-save only runs once a slot is bound, so nag (gently) while a career is
// unsaved: after the first race, then every few races after that.
function checkSaveReminder() {
  if (!game) return;
  if (currentSlot !== null && currentSlot !== undefined) return;   // already saving
  const done = game.season.calendar.filter(r => r.status === 'completed').length;
  if (done === 0) return;
  const last = game._lastSaveNag || 0;
  if (done === 1 || done - last >= 3) {
    game._lastSaveNag = done;
    setTimeout(() => showSaveReminder(done), 1400);
  }
}

function showSaveReminder(racesDone) {
  if (document.getElementById('save-reminder')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-overlay" id="save-reminder">
      <div class="modal">
        <div class="modal-header"><h3>Save Your Career</h3></div>
        <div class="modal-body">
          <p>You have run ${racesDone} race${racesDone === 1 ? '' : 's'} and this career has not been saved yet.
             Pick a slot and the game will keep saving there automatically.</p>
          <p class="muted-text small">Nothing is written to a save slot until you choose one, so closing the tab now would lose this career.</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="dismissSaveReminder()">Later</button>
          <button class="btn btn-primary" onclick="dismissSaveReminder(); handleSaveGame();">Choose Slot</button>
        </div>
      </div>
    </div>`);
}

function dismissSaveReminder() {
  document.getElementById('save-reminder')?.remove();
}

// Surface what happened off-track during the race weekend
function reportLoanNotes() {
  if(game.lastCrashReputationPenalty){toast(`Repeated crashes cost ${game.lastCrashReputationPenalty} reputation.`, 'warning',6000);game.lastCrashReputationPenalty=0;}
  reportSponsorOffers();
  const notes = [
    ...(game.lastDriverNotes || []).map(t => ({ t, type: 'success' })),
    ...(game.lastLoanNotes   || []).map(t => ({ t, type: t.includes('overdue') ? 'error' : 'info' })),
  ];
  notes.forEach((n, i) => setTimeout(() => toast(n.t, n.type, 6000), 400 + i * 600));
  game.lastDriverNotes = [];
  game.lastLoanNotes   = [];
}

function handleCloseResults() {
  if (pendingRaceNews) { showRaceNews(); return; }
  document.getElementById('results-modal')?.remove();
  showScreen('game');
  updateHeader();
  renderTab('dashboard');
  reportLoanNotes();
  if(!showRetirementNotice()) checkSaveReminder();
}

// ─── Settings / save ─────────────────────────────────────────
function handleExportCareer() {
  if (!game) return;
  try {
    const backup = {
      format: 'stock-car-empire-career',
      version: 1,
      exportedAt: new Date().toISOString(),
      career: game,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'});
    const name = String(game.teamName || 'career').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const download = document.createElement('a');
    download.download = `stock-car-empire-${name || 'career'}.json`;
    const url = URL.createObjectURL(blob);
    download.href = url;
    document.body.append(download);
    try { download.click(); } finally {
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  } catch (error) {
    console.warn('Career export failed:', error);
    toast('Could not export this career. Please try again.', 'error');
  }
}

function handleSaveGame() {
  showSaveModal();
}

function showSaveModal() {
  if (!game) return;
  document.body.insertAdjacentHTML('beforeend', renderSaveModal());
}

function showLoadModal() {
  document.body.insertAdjacentHTML('beforeend', renderLoadModal());
}

function handleSaveToSlot(slot) {
  if (!game) return;
  const previousSlot = currentSlot;
  if (!saveToSlot(slot)) {
    currentSlot = previousSlot;
    toast('Saving could not be completed. Browser storage may be full or unavailable. Check storage and try again.', 'error', 7000);
    return;
  }
  document.getElementById('save-slot-modal')?.remove();
  updateHeader();
  if (activeTab() === 'settings') renderTab('settings');
  toast(`Career saved to Slot ${slot + 1}.`, 'success');
}

function handleLoadFromSlot(slot) {
  if (loadFromSlot(slot)) {
    document.getElementById('save-slot-modal')?.remove();
    enterGame();
  } else {
    toast('This career could not be loaded. Try another save slot.', 'error');
  }
}

async function handleDeleteSlot(slot) {
  if (!await gameConfirm(`Delete the career in Slot ${slot + 1}? This cannot be undone.`)) return;
  deleteSlot(slot);
  document.getElementById('save-slot-modal')?.remove();
  showLoadModal();
}

function closeSaveModal() {
  document.getElementById('save-slot-modal')?.remove();
}

async function handleNewGamePrompt() {
  const warning = currentSlot === null
    ? 'Start a new career? Your unsaved career will be lost.'
    : `Start a new career? This deletes your current career from Slot ${currentSlot + 1}. Other save slots are kept.`;
  if (!await gameConfirm(warning)) return;
  deleteSave();
  location.reload();
}

// Keyboard shortcut: S to save
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    if(activeGameDialog||carStudio){e.preventDefault();return;}
    e.preventDefault();
    handleSaveGame();
  }
});

function returnToMainMenu() {
  if (!game) return;
  if (currentSlot === null || currentSlot === undefined) {
    showSaveModal();
    toast('Save your career to a slot before returning to the menu.', 'info');
    return;
  }
  if (currentSlot !== null && !saveToSlot(currentSlot)) { toast('Could not save your career. Try saving again before leaving.', 'error'); return; }
  game = null;
  currentSlot = null;
  showScreen('intro');
}

function handleRaceRule(key,value,scope='career') {
  if(!['crashes','damage'].includes(key)) return;
  if(scope==='quick') {quickRaceRules[key]=value;return;}
  game.raceRules={crashes:game.raceRules?.crashes!==false,damage:game.raceRules?.damage!==false,[key]:value};
  retireExhaustedCars();saveGame();renderTab('settings');showRetirementNotice();
}
function showRetirementNotice() {
  if(!game?.pendingRetirementNotice || document.getElementById('retirement-modal')) return false;
  const names=newsEscape(game.pendingRetirementNotice);delete game.pendingRetirementNotice;
  document.body.insertAdjacentHTML('beforeend',`<div class="modal-overlay" id="retirement-modal" role="dialog" aria-modal="true" aria-labelledby="retirement-title"><div class="modal"><div class="modal-header"><h3 id="retirement-title">Vehicle Retired</h3></div><div class="modal-body"><p>${names} reached zero lifetime health and moved to your Vehicle Graveyard.</p><p>Buy a replacement in Market. Loans are available if you need funds. Hired drivers keep their contracts and can be assigned another car from Team.</p></div><div class="modal-footer"><button class="btn btn-secondary" onclick="closeVehicleModal('retirement-modal');showTab('garage')">Garage</button><button class="btn btn-primary" onclick="closeVehicleModal('retirement-modal');showTab('market')">Buy a Replacement</button></div></div></div>`);
  bindVehicleModal('retirement-modal');
  return true;
}
function showVehicleGraveyard() {
  document.getElementById('graveyard-modal')?.remove();
  document.body.insertAdjacentHTML('beforeend',renderVehicleGraveyard());
  bindVehicleModal('graveyard-modal');
}
function handleAssignDriverCar(driverId,carId) {
  const hire=game.hiredDrivers.find(h=>h.driverId===driverId), car=game.cars.find(c=>c.id===carId);
  if(!hire || !car || car.assignedDriverId==='player' || hireForCar(carId)) return;
  hire.carId=carId;car.assignedDriverId=driverId;saveGame();renderTab('team');
}

function bindVehicleModal(id) {
  const modal=document.getElementById(id);modal._returnFocus=document.activeElement;
  document.querySelectorAll('.screen').forEach(s=>s.inert=true);
  modal.querySelector('button')?.focus();
  modal.onkeydown=e=>{
    if(e.key==='Escape'){closeVehicleModal(id);return;}
    if(e.key!=='Tab')return;
    const controls=[...modal.querySelectorAll('button,select')],first=controls[0],last=controls[controls.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
}
function closeVehicleModal(id) {
  const modal=document.getElementById(id),focus=modal?._returnFocus;modal?.remove();
  document.querySelectorAll('.screen').forEach(s=>s.inert=false);
  if(focus?.isConnected)focus.focus();
}

async function handleRepairAll(){const cost=game.cars.reduce((n,c)=>n+carRepairCost(c),0);if(!await gameConfirm(`Repair all damaged cars for ${fmt$(cost)}? Lifetime health will not change.`))return;const r=repairAllCars();if(!r.ok){toast(r.msg,'error');return;}updateHeader();renderTab('garage');toast(`${r.count} cars repaired for ${fmt$(r.cost)}.`,'success');}

function syncRaceSlider(input, options, id) {
  const index = options.findIndex(option => option.id === id);
  const label = options[index].label;
  input.value = index;
  input.setAttribute('aria-valuetext', label);
  input.style.setProperty('--slider-progress', `${index / (options.length - 1) * 100}%`);
  document.getElementById(`${input.id}-value`).textContent = label;
}

function setRaceGraphicsPreset(input) {
  const options = graphicsSliderOptions();
  let id = options[Number(input.value)].id;
  try {
    localStorage.setItem('sce_graphics_preset', id);
  } catch (_) {
    id = raceGraphicsPreset();
    toast('Graphics setting could not be saved.', 'error');
  }
  syncRaceSlider(input, options, id);
}

function setRaceLength(scope, index) {
  const selected = RACE_LENGTHS[Number(index)] || raceLengthOption();
  let option = selected;
  if (scope === 'quick') quickRaceLength = selected.id;
  else {
    const previous = game.raceLength;
    game.raceLength = selected.id;
    if (currentSlot !== null && !saveToSlot(currentSlot)) {
      game.raceLength = previous;
      option = raceLengthOption(previous);
      toast('Race length could not be saved.', 'error');
    }
  }
  syncRaceSlider(document.getElementById(`${scope}-race-length`), RACE_LENGTHS, option.id);
}

function setQuickRaceStep(step) {
  if (step === 2 && quickRaceSeries === null) return;
  quickRaceStep = step === 2 ? 2 : 1;
  document.getElementById('quick-stage-race').hidden = quickRaceStep !== 1;
  document.getElementById('quick-stage-cars').hidden = quickRaceStep !== 2;
  document.getElementById('quick-next').hidden = quickRaceStep !== 1;
  document.getElementById('quick-back').hidden = quickRaceStep !== 2;
  document.getElementById('btn-quick-race-confirm').hidden = quickRaceStep !== 2;
  document.getElementById('quick-step-label').textContent = quickRaceStep === 1
    ? 'Race setup · Step 1 of 2' : 'Car setup · Step 2 of 2';
  if (quickRaceStep === 2) {
    const series = SERIES.find(s => s.fieldSize === quickRaceSeries);
    document.getElementById('quick-car-summary').textContent = `${series.name} · ${difficultyById(quickRaceDifficulty).name}`;
  }
  document.querySelector('#quick-race-modal .quick-setup-body').scrollTop = 0;
  document.getElementById(quickRaceStep === 2 ? 'btn-quick-race-confirm' : 'quick-next').focus();
}
