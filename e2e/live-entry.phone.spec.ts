import { expect, test } from '@playwright/test';
import { createTeam, placeShotsOnCourt, score, start, tapCourt } from './helpers';

test('records a whole game live on a phone', async ({ page }) => {
  // A whole game is long: confirmation toasts must also clear before the last taps.
  test.setTimeout(60_000);
  await start(page);
  await placeShotsOnCourt(page);
  await createTeam(page, 'Owls', [
    ['Alex', 'Morel', '7'],
    ['Sam', 'Diallo', '12'],
    ['Noah', 'Petit', '4'],
    ['Liam', 'Roux', '9'],
    ['Jade', 'Faure', '15'],
    ['Zoe', 'Blanc', '5'],
  ]);

  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Opponent').fill('Paris Tech');
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Start the game' }).click();

  // A new game opens on the starting five: four picked, the button waits for the fifth.
  const five = page.getByRole('dialog', { name: 'Starting five' });
  for (const jersey of ['7', '12', '4', '9']) {
    await five.getByRole('button', { name: new RegExp(`^#${jersey} `) }).click();
  }
  await expect(five.getByText('Tap the players on court: 4/5')).toBeVisible();
  await expect(five.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  await five.getByRole('button', { name: /^#15 / }).click();
  await five.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Tap the court where the shot was taken')).toBeVisible();

  // The whole bench view fits on the phone screen: nothing to scroll.
  const overflow = await page.evaluate('document.documentElement.scrollHeight - innerHeight');
  expect(overflow).toBeLessThanOrEqual(0);

  // Corner three (6.60 m line): 3 points for #7.
  await tapCourt(page, 7.1, 0.9);
  await page.getByRole('button', { name: /^#7 / }).click();
  await expect(page.getByText('Shot · 3 pts')).toBeVisible();
  await page.getByRole('button', { name: 'Made', exact: true }).click();
  await expect.poll(() => score(page)).toEqual([3, 0]);

  // Layup missed by #12.
  await tapCourt(page, 0, 2.2);
  await page.getByRole('button', { name: /^#12 / }).click();
  await expect(page.getByText('Shot · 2 pts')).toBeVisible();
  await page.getByRole('button', { name: 'Missed', exact: true }).click();
  await expect.poll(() => score(page)).toEqual([3, 0]);

  // Two free throws, one made, by #4.
  await page.getByRole('button', { name: 'Free throw' }).click();
  await page.getByRole('button', { name: /^#4 / }).click();
  await page.getByRole('button', { name: /2 free throws/ }).click();
  await page.getByRole('button', { name: '1 of 2' }).click();
  await expect.poll(() => score(page)).toEqual([4, 0]);

  // Opponent scores a three, then the bench corrects it to a two with −1.
  await page.getByRole('button', { name: 'Opponent +3' }).click();
  await expect.poll(() => score(page)).toEqual([4, 3]);
  await page.getByRole('button', { name: '−1' }).click();
  await page.getByRole('button', { name: 'Point', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Paris Tech' }).click();
  await expect.poll(() => score(page)).toEqual([4, 2]);

  // Substitution at 7:32 of Q1: #5 comes in for #9.
  await page.getByRole('button', { name: 'Sub', exact: true }).click();
  const sub = page.getByRole('dialog', { name: 'Substitution' });
  for (const digit of ['7', '3', '2']) {
    await sub.getByRole('button', { name: digit, exact: true }).click();
  }
  await expect(sub.getByLabel('Time left')).toHaveText('7:32');
  await sub.getByRole('button', { name: 'Next: players in' }).click();
  await sub.getByRole('button', { name: /^#5 / }).click();
  await sub.getByRole('button', { name: /Next: who goes out/ }).click();
  await sub.getByRole('button', { name: /^#9 / }).click();
  await sub.getByRole('button', { name: 'Confirm the substitution' }).click();
  await expect(page.getByText('In #5 · out #9')).toBeVisible();

  // A foul, then "Undo" cancels it; a second foul stays.
  for (let i = 0; i < 2; i += 1) {
    await page.getByRole('button', { name: 'Foul', exact: true }).click();
    await page.getByRole('button', { name: /^#5 / }).click();
    await page.getByRole('button', { name: 'Personal' }).click();
  }
  await page.locator('#main').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('region', { name: 'Final' })).toContainText(
    /1\s*TO\s*Team fouls\s*TO\s*0/,
  );

  // Timeouts: 2 per team in the first half, then the button for that team is disabled.
  const timeouts = page.getByRole('region', { name: 'Final' });
  await expect(timeouts.getByLabel('Owls: 2 timeouts left')).toBeVisible();
  for (let i = 0; i < 2; i += 1) {
    await page.getByRole('button', { name: 'Timeout', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Owls/ }).click();
  }
  await expect(timeouts.getByLabel('Owls: 0 timeouts left')).toBeVisible();
  await expect(timeouts.getByLabel('Paris Tech: 2 timeouts left')).toBeVisible();
  await page.getByRole('button', { name: 'Timeout', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Owls/ })).toBeDisabled();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Paris Tech/ })
    .click();
  await expect(timeouts.getByLabel('Paris Tech: 1 timeout left')).toBeVisible();

  // Through the four quarters, then end the game.
  for (const period of ['Q2', 'Q3', 'Q4']) {
    await page.getByRole('button', { name: 'Next period' }).click();
    await expect(page.getByRole('region', { name: 'Final' })).toContainText(period);
  }
  // Second half: 3 new timeouts for each team.
  await expect(timeouts.getByLabel('Owls: 3 timeouts left')).toBeVisible();
  await page.locator('#main').getByRole('button', { name: 'End game' }).last().click();

  await expect(page.getByText('Win', { exact: true })).toBeVisible();
  // Minutes and plus-minus: #7 played the whole game (+2), #9 left at 7:32 of Q1 (2 min).
  await expect(page.getByRole('row', { name: '7 Morel 3 0/0 1/1 0/0 0 40 +2' })).toBeVisible();
  await expect(page.getByRole('row', { name: '4 Petit 1 0/0 0/0 1/2 0 40 +2' })).toBeVisible();
  await expect(page.getByRole('row', { name: '9 Roux 0 0/0 0/0 0/0 0 2 +2' })).toBeVisible();
  await expect(page.getByRole('row', { name: '5 Blanc 0 0/0 0/0 0/0 1 38 0' })).toBeVisible();
  await page.getByRole('button', { name: 'Validate the game' }).click();
  await expect(page.locator('#main').getByText('Game validated', { exact: true })).toBeVisible();
  // A validated game that is not backed up yet asks for a backup.
  await expect(page.getByText('Game validated: remember to back up.')).toBeVisible();
});
