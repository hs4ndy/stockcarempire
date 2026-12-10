# Owner's Call and crew morale (VERSION 184)

After a Career race there is a 30% chance of an **Owner's Call**: one off-track situation, two or three choices, and the price of each choice on its button. It follows the results, Race News, the trophy and any rivalry notice, and comes before the dashboard.

## Morale

Every hired driver and support staff member has `morale`, 0 to 100. Drivers start at their `HIREABLE_DRIVERS` rating, staff at 75 (`MORALE_NEUTRAL`). At 75 nothing changes. Older saves gain the same starting values on load.

- **Drivers on track** (`driverRaceSkill`): up to +6 OVR at 100, down to -9 at 0. Used in driven and simulated races. Displayed OVR is unchanged.
- **Driver development** (`moraleGrowth`): 1.5x speed at 100, 0.4x at 0.
- **Staff work** (`staffEffects`): 115% at 100, 70% at 0. Upgrade slots never change.
- **Staff development** (`developSupportStaff`): staff now gain up to 10 OVR over time, capped at 99. Each OVR gained adds 1% to their effects.
- **Race results** (`updateCrewMorale`): morale moves 3% of the way toward 40 (last or DNF) to 95 (win) each race. Drivers use their own finish, staff the team's best.
- **Quitting** (`rollCrewQuits`): under 20 morale there is a 10% to 40% chance of leaving after each race. The player is told first, then the person leaves.

Team shows team, driver and staff averages, plus a bar for each person.

## Calls

`js/owner-calls-data.js` holds 164 situations (28 KB of text, no images): 36 for any driver, 16 between two people, 16 for anyone, 14 for any staff member, 10 or 11 for each staff role, 9 for the whole team and 22 that need no crew. The effect keys are listed at the top of that file. `js/owner-calls.js` chooses, applies and shows them.

- The first race of a career never has one.
- A situation does not repeat until every one that fits the current team has been used.
- People under 40 morale are twice as likely to be the subject.
- Cash is written in Grassroots dollars and multiplied by 1, 2 or 5 for the series.
- A choice the team cannot afford is disabled. Every situation has at least one choice without a cash cost.
- When nobody else is on the payroll, a team morale effect becomes reputation instead.
- Gambles say "Could go either way" and show the outcome before continuing.
- `game.ownerCall` and `game.pendingQuits` are saved before the window opens, so a reload cannot skip them.
- Calls use their own random generator (`crewRandom`), never racing randomness.

## Balance check

30 simulated careers of 3 seasons with eight people on the payroll, about 5.4 calls a season. Always choosing the kindest option: average morale 72, no one quits. Random choices: 57, one person every 16 seasons. Always the harshest: 46, one person about every 3 seasons.

## Adding one

Add a line to the matching section of `owner-calls-data.js` with a new id. `test/owner-calls.test.js` checks its shape, that a choice without a cash cost exists and that no choice is simply better than another.
