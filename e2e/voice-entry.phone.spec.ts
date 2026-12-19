import { expect, test } from '@playwright/test';
import { createTeam, score, start } from './helpers';

/**
 * V2 live entry: a shot without the court, an action typed as a sentence and confirmed,
 * and a live alert. Speech recognition is not available in the test browser, so the
 * sentence is typed: it goes through the same parser and confirmation as a spoken one.
 */
test('records shots without the court and actions from a sentence', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page);
  await createTeam(page, 'Owls', [
    ['Alex', 'Morel', '7'],
    ['Sam', 'Diallo', '12'],
    ['Noah', 'Petit', '23'],
    ['Liam', 'Roux', '9'],
    ['Jade', 'Faure', '15'],
    ['Zoe', 'Blanc', '5'],
  ]);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Opponent').fill('Paris Tech');
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Start the game' }).click();
  const five = page.getByRole('dialog', { name: 'Starting five' });
  for (const jersey of ['7', '12', '23', '9', '15']) {
    await five.getByRole('button', { name: new RegExp(`^#${jersey} `) }).click();
  }
  await five.getByRole('button', { name: 'Confirm' }).click();

  // Quick entry is the default: no court, a shot is "3 pts", the player, made.
  await expect(page.getByRole('img', { name: /tap to record a shot/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Shot · 3 pts' }).click();
  await page.getByRole('button', { name: /^#7 / }).click();
  await page.getByRole('button', { name: 'Made', exact: true }).click();
  await expect.poll(() => score(page)).toEqual([3, 0]);

  // A sentence: understood on the device, shown, recorded only after the tap.
  const input = page.getByLabel('Say or type an action');
  await input.fill('23 marque à 2 points et +3 adversaire');
  await input.press('Enter');
  const confirm = page.getByRole('dialog', { name: 'Record these actions?' });
  await expect(confirm.getByText('#23 made · 2 pts')).toBeVisible();
  await expect(confirm.getByText('Opponent +3')).toBeVisible();
  await expect.poll(() => score(page)).toEqual([3, 0]);
  await confirm.getByRole('button', { name: 'Record 2 actions' }).click();
  await expect.poll(() => score(page)).toEqual([5, 3]);

  // A shot said without its value asks for it before recording.
  await input.fill('le 12 marque');
  await input.press('Enter');
  await expect(confirm.getByText('How many points was this shot worth?')).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Record' })).toBeDisabled();
  await confirm.getByRole('button', { name: '3 pts' }).click();
  await confirm.getByRole('button', { name: 'Record' }).click();
  await expect.poll(() => score(page)).toEqual([8, 3]);

  // Rules still apply: an unknown jersey cannot be recorded.
  await input.fill('faute du 44');
  await input.press('Enter');
  await expect(confirm.getByText('This player is not in this game.')).toBeVisible();
  await confirm.getByRole('button', { name: 'Cancel' }).click();

  // Live alert: three missed shots in a row by #9.
  for (let i = 0; i < 3; i += 1) {
    await input.fill('9 rate à 2 points');
    await input.press('Enter');
    await confirm.getByRole('button', { name: 'Record' }).click();
    await expect(confirm).toBeHidden();
  }
  await expect(page.getByText('#9 has missed 3 shots in a row.')).toBeVisible();

  // Shots without a position show in the history, ready to be placed later.
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByText('#7 made · 3 pts · no position')).toBeVisible();
});
