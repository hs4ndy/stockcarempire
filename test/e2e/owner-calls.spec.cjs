const path = require('node:path');
const { test, expect } = require('playwright/test');

async function career(page) {
  await page.route('**/three.min.js', r => r.fulfill({ path: path.resolve(__dirname, '../../node_modules/three/build/three.min.js'), contentType: 'application/javascript' }));
  await page.goto('/');
  await page.evaluate(() => {
    newGame('Call Racing', 'Call Driver', 'Car');
    game.tutorial.status = 'skipped';
    game.money = 900000; game.reputation = 100; game.sponsorship.hasDebuted = true;
    buyCar('Second'); hireDriver('drv02', game.cars[1].id); hireStaff('mechanic03'); hireStaff('chief03');
    game.history = [{ year: 1, series: SERIES[0].name, finalPos: 9, wins: 0 }];
    saveToSlot(0); enterGame();
  });
}

test('a call follows the race news, shows its price and returns to the dashboard', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await career(page);
  await page.evaluate(() => {
    let seed = 1;
    do { game.crewSeed = seed++; } while (crewRandom() >= OWNER_CALL_CHANCE);
    game.crewSeed = seed - 1;
    handleSimulateRace();
  });
  await page.locator('#btn-close-results').click();
  await expect(page.locator('#owner-call')).toHaveCount(0);
  await page.locator('#btn-close-news').click();
  if (await page.locator('#trophy-claim').count()) await page.locator('#trophy-claim').click();
  await expect(page.getByRole('dialog', { name: 'Owner’s Call' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#owner-call')).toBeVisible();
  expect(await page.locator('.call-choice').count()).toBeGreaterThanOrEqual(2);
  for (const text of await page.locator('.call-effects').allTextContents()) expect(text.length).toBeGreaterThan(3);

  // A reload cannot dodge the decision.
  await page.reload();
  await page.evaluate(() => { loadFromSlot(0); enterGame(); });
  await expect(page.locator('#owner-call')).toBeVisible();
  await page.evaluate(() => { document.getElementById('owner-call').remove(); document.querySelectorAll('body > *').forEach(e => { e.inert = false; }); game.ownerCall = { id: 'd1', who: 'drv02' }; showPendingCrewEvent(returnFromRaceNews); });
  const before = await page.evaluate(() => ({ cash: game.money, morale: crewMorale(game.hiredDrivers[0]) }));
  await page.getByRole('button', { name: /^Fine Maria/ }).click();
  await expect(page.locator('#owner-call')).toHaveCount(0);
  expect(await page.evaluate(() => ({ cash: game.money, morale: crewMorale(game.hiredDrivers[0]) }))).toEqual({ cash: before.cash + 1500, morale: Math.round((before.morale - 28) * 10) / 10 });
  await expect(page.locator('#main-content')).toHaveAttribute('data-tab', 'dashboard');
  expect(await page.evaluate(() => document.getElementById('screen-game').inert)).toBe(false);
  expect(errors).toEqual([]);
});

test('an unhappy person quits before the next call and Team shows morale', async ({ page }) => {
  await career(page);
  await page.evaluate(() => {
    game.pendingQuits = [game.staff[1].id];
    game.ownerCall = { id: 'm1', who: game.staff[0].id };
    game.crewSeed = 3;
    showPendingCrewEvent(returnFromRaceNews);
  });
  await expect(page.locator('#game-dialog')).toContainText('Marcus Reed Quit');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  expect(await page.evaluate(() => game.staff.map(s => s.name))).toEqual(['Byron Hill']);
  await page.getByRole('button', { name: /^Leave it in/ }).click();
  await expect(page.locator('#owner-call')).toContainText(/inspection|inspectors/);
  await page.locator('#owner-call').getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#owner-call')).toHaveCount(0);
  await page.locator('.nav-btn[data-tab="team"]').click();
  await expect(page.locator('.team-morale .stat-label')).toHaveText(['Team morale', 'Drivers', 'Support staff']);
  await expect(page.locator('.team-roster .stat-row')).toContainText('Morale');
});
