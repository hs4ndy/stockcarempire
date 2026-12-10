// Owner's Call: after a Career race there is a 30% chance that something off the
// track needs a decision. Situations live in owner-calls-data.js.
const OWNER_CALL_CHANCE = .30;
const OWNER_CALL_CASH_SCALE = [1, 2, 5];

// ─── Choosing a situation ────────────────────────────────────
function ownerCallPeople(who) {
  if (who === 'any') return crewMembers();
  if (who === 'driver') return game.hiredDrivers || [];
  if (who === 'staff') return game.staff || [];
  return (game.staff || []).filter(s => s.typeId === who);
}

function ownerCallCash(amount) {
  return Math.round(amount * OWNER_CALL_CASH_SCALE[game.currentSeries] / 100) * 100;
}

function ownerCallAffordable(effects) {
  return !(effects.$ < 0) || game.money + ownerCallCash(effects.$) >= 0;
}

// Two people are needed when a call names both, even if they share a role.
function ownerCallFits([, who, other, , ...choices]) {
  if (!choices.some(([, effects]) => ownerCallAffordable(effects))) return false;
  if (who === 'owner') return true;
  if (who === 'team') return crewMembers().length >= 2;
  const people = ownerCallPeople(who);
  if (!people.length) return false;
  return !other || ownerCallPeople(other).some(b => people.some(a => a !== b));
}

// Unhappy people find trouble twice as often.
function pickCrewMember(people) {
  const weight = m => crewMorale(m) < 40 ? 2 : 1;
  let roll = crewRandom() * people.reduce((sum, m) => sum + weight(m), 0);
  return people.find(m => (roll -= weight(m)) < 0) || people.at(-1);
}

function rollOwnerCall() {
  delete game.ownerCall;
  // The first race of a career already brings sponsors and a save prompt.
  if (!game.history?.length && game.season.raceIndex < 2) return;
  if (crewRandom() >= OWNER_CALL_CHANCE) return;
  // Someone about to quit is not part of it.
  const leaving = new Set(game.pendingQuits || []);
  const stays = m => !leaving.has(crewKey(m));
  const fits = OWNER_CALLS.filter(ownerCallFits);
  let fresh = fits.filter(c => !(game.ownerCallsSeen || []).includes(c[0]));
  if (!fresh.length) { game.ownerCallsSeen = []; fresh = fits; }
  const [id, who, other] = fresh[Math.floor(crewRandom() * fresh.length)];
  const call = { id };
  if (who !== 'owner' && who !== 'team') {
    let people = ownerCallPeople(who).filter(stays);
    if (other) people = people.filter(a => ownerCallPeople(other).some(b => b !== a && stays(b)));
    if (!people.length) return;
    const member = pickCrewMember(people);
    call.who = crewKey(member);
    if (other) call.other = crewKey(pickCrewMember(ownerCallPeople(other).filter(b => b !== member && stays(b))));
  }
  (game.ownerCallsSeen ??= []).push(id);
  game.ownerCall = call;
}

// ─── Reading a saved call ────────────────────────────────────
function openOwnerCall() {
  const saved = game?.ownerCall;
  const data = saved && OWNER_CALLS.find(c => c[0] === saved.id);
  if (!data) return null;
  const who = saved.who ? crewByKey(saved.who) : null;
  const other = saved.other ? crewByKey(saved.other) : null;
  if ((saved.who && !who) || (saved.other && !other)) return null;
  const firstName = m => crewName(m).split(' ')[0];
  let a = who && firstName(who), b = other && firstName(other);
  if (a && a === b) { a = crewName(who); b = crewName(other); }
  return { who, other, a, b, choices: data.slice(4), text: ownerCallText(data[3], { a, b }) };
}

function ownerCallText(text, { a, b }) {
  return text.replace(/\{(a|b)\}/g, (_, key) => key === 'a' ? a : b);
}

function ownerCallRest(call) {
  return crewMembers().filter(m => m !== call.who && m !== call.other);
}

// With nobody else on the payroll, team morale has nowhere to land. Word still
// gets around, so it moves reputation instead.
function ownerCallEffects(effects, call) {
  if (!effects.t || ownerCallRest(call).length) return effects;
  const { t, ...rest } = effects;
  return { ...rest, r: (rest.r || 0) + Math.sign(t) * Math.max(1, Math.round(Math.abs(t) / 3)) };
}

function ownerCallSigned(value) { return `${value > 0 ? '+' : '−'}${Math.abs(value)}`; }

// [text, is it good for the team]
function ownerCallChips(raw, call) {
  const e = ownerCallEffects(raw, call), chips = [];
  const add = (value, label) => { if (value) chips.push([`${label} ${ownerCallSigned(value)}`, value > 0]); };
  if (e.q) chips.push([`${call.a} leaves the team`, false]);
  add(e.m, `${call.a} morale`);
  add(e.o, `${call.b} morale`);
  add(e.t, 'Team morale');
  if (e.$) chips.push([`${e.$ > 0 ? '+' : '−'}${fmt$(Math.abs(ownerCallCash(e.$)))}`, e.$ > 0]);
  if (e.w) chips.push([`${call.a} salary +${e.w}%`, false]);
  add(e.r, 'Reputation');
  add(e.x, `${call.a} OVR`);
  add(e.y, `${call.b} OVR`);
  add(e.p, 'Your OVR');
  add(e.c, 'Your car condition');
  if (e.g) chips.push(['Could go either way', null]);
  return chips.length ? chips : [['No change', null]];
}

// ─── Making the decision ─────────────────────────────────────
function raiseCrewSkill(member, amount) {
  if (member.driverId) {
    const driver = HIREABLE_DRIVERS.find(d => d.id === member.driverId);
    member.startSkill ??= driver?.skill ?? 50;
    const ceiling = hiredDriverPotential(member, driver);
    member.skill = Math.min(99, Math.round((hiredDriverSkill(member) + amount) * 10) / 10);
    member.potential = Math.max(ceiling, Math.ceil(member.skill));
  } else {
    member.startOverall ??= member.overall;
    member.overall = Math.min(99, Math.round((member.overall + amount) * 100) / 100);
  }
}

function applyOwnerCallEffects(raw, call) {
  const e = ownerCallEffects(raw, call);
  if (e.m) changeMorale(call.who, e.m);
  if (e.o) changeMorale(call.other, e.o);
  if (e.t) ownerCallRest(call).forEach(m => changeMorale(m, e.t));
  if (e.$) game.money += ownerCallCash(e.$);
  if (e.w) call.who.weeklyCost = Math.round(call.who.weeklyCost * (1 + e.w / 100));
  if (e.r) game.reputation = clamp(Math.round(((game.reputation ?? 50) + e.r) * 10) / 10, 0, 100);
  if (e.x) raiseCrewSkill(call.who, e.x);
  if (e.y) raiseCrewSkill(call.other, e.y);
  if (e.p) game.playerSkill = clamp(game.playerSkill + e.p, 0, 98);
  if (e.c) {
    const car = game.cars.find(c => c.assignedDriverId === 'player') || game.cars[0];
    if (car) car.condition = clamp(car.condition + e.c, 0, 100);
  }
  if (e.q) releaseCrew(crewKey(call.who));
}

// Returns null when the choice is not available, otherwise the outcome of a
// gamble ({text, chips}) or {} when the result was already on the button.
function decideOwnerCall(index) {
  const call = openOwnerCall();
  const choice = call?.choices[index];
  if (!choice || !ownerCallAffordable(choice[1])) return null;
  const [, effects] = choice;
  const outcome = effects.g && effects.g[crewRandom() < effects.g[0] ? 1 : 2];
  const result = outcome ? { text: ownerCallText(outcome[0], call), chips: ownerCallChips(outcome[1], call) } : {};
  delete game.ownerCall;
  applyOwnerCallEffects(effects, call);
  if (outcome) applyOwnerCallEffects(outcome[1], call);
  saveGame();
  return result;
}

// ─── Window ──────────────────────────────────────────────────
function renderOwnerCallChips(chips) {
  return `<span class="call-effects">${chips.map(([text, good]) =>
    `<span class="${good === null ? '' : good ? 'green' : 'red'}">${newsEscape(text)}</span>`).join('')}</span>`;
}

function renderOwnerCall(call) {
  const people = [call.who, call.other].filter(Boolean);
  return `<form class="modal">
    <div class="modal-header"><h3 id="owner-call-title" tabindex="-1">Owner’s Call</h3></div>
    <div class="modal-body">
      ${people.map(m => `<p class="call-person"><strong>${newsEscape(crewName(m))}</strong><span>${newsEscape(crewRole(m))}</span><span>Morale ${Math.round(crewMorale(m))}</span></p>`).join('')}
      <p class="call-text" id="owner-call-text">${newsEscape(call.text)}</p>
      <div class="call-choices">${call.choices.map(([label, effects], i) => {
        const open = ownerCallAffordable(effects);
        return `<button type="button" class="btn call-choice" data-call-choice="${i}" ${open ? '' : 'disabled'}><span class="call-label">${newsEscape(ownerCallText(label, call))}</span>${renderOwnerCallChips(open ? ownerCallChips(effects, call) : [['Not enough cash', null]])}</button>`;
      }).join('')}</div>
    </div>
  </form>`;
}

function showOwnerCall(onClose) {
  const career = game;
  const call = openOwnerCall();
  if (!call) { delete game.ownerCall; return false; }
  const shield = [...document.body.children].filter(e => e.tagName !== 'SCRIPT').map(e => [e, e.inert]);
  shield.forEach(([e]) => { e.inert = true; });
  const overlay = document.createElement('div');
  overlay.id = 'owner-call';
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'owner-call-title');
  overlay.setAttribute('aria-describedby', 'owner-call-text');
  overlay.innerHTML = renderOwnerCall(call);
  const close = () => {
    overlay.remove();
    shield.forEach(([e, was]) => { e.inert = was; });
    if (game === career) onClose();
  };
  overlay.querySelector('form').onsubmit = e => e.preventDefault();
  overlay.onclick = e => {
    if (e.target.closest('[data-call-done]')) { close(); return; }
    const button = e.target.closest('[data-call-choice]');
    if (!button || button.disabled || game !== career) return;
    const result = decideOwnerCall(+button.dataset.callChoice);
    if (!result) return;
    if (!result.text) { close(); return; }
    overlay.querySelector('#owner-call-text').textContent = result.text;
    overlay.querySelector('.call-choices').outerHTML = `<div class="call-outcome">${renderOwnerCallChips(result.chips)}</div>`;
    overlay.querySelectorAll('.call-person').forEach(el => el.remove());
    overlay.querySelector('form').insertAdjacentHTML('beforeend', '<div class="modal-footer"><button type="button" class="btn btn-primary" data-call-done>Continue</button></div>');
    overlay.querySelector('[data-call-done]').focus();
  };
  overlay.onkeydown = e => {
    e.stopPropagation();
    if (e.key !== 'Tab') return;
    const nodes = [...overlay.querySelectorAll('button:not([disabled])')], first = nodes[0], last = nodes.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement.id === 'owner-call-title')) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.body.append(overlay);
  overlay.querySelector('#owner-call-title').focus({ preventScroll: true });
  return true;
}

// ─── After a race ────────────────────────────────────────────
function showCrewQuit(onClose) {
  const career = game;
  const key = game.pendingQuits?.find(crewByKey);
  if (!key) { delete game.pendingQuits; return false; }
  const member = crewByKey(key), name = crewName(member);
  gameNotice(`${name} Quit`, `${name} was unhappy and has left your team.`).then(() => {
    if (game !== career) return;
    game.pendingQuits = game.pendingQuits.filter(k => k !== key);
    releaseCrew(key);
    onClose();
  });
  return true;
}

// Anyone leaving goes first, then the decision. Each step returns here through
// onClose until nothing is waiting.
function showPendingCrewEvent(onClose) {
  if (!game || activeGameDialog || document.getElementById('owner-call')) return false;
  return showCrewQuit(onClose) || (!!game.ownerCall && showOwnerCall(onClose));
}
