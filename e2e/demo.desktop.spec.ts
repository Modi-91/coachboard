import { expect, test } from '@playwright/test';
import { start } from './helpers';

test.beforeEach(async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Try with demo data' }).click();
  await expect(page.getByRole('heading', { name: 'Campus Owls' })).toBeVisible();
});

test('the demo data fills every screen', async ({ page }) => {
  await expect(page.getByText('10 players')).toBeVisible();

  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByText('4 W – 2 L')).toBeVisible();
  await expect(page.getByText('Based on 6 completed games.', { exact: false })).toBeVisible();

  await page.getByRole('link', { name: 'Games' }).click();
  await expect(page.getByRole('link', { name: /Medicine Wolves/ })).toBeVisible();
  await page.getByRole('link', { name: /Medicine Wolves/ }).click();
  // The overtime game shows its extra period.
  await expect(page.getByRole('columnheader', { name: 'OT1' })).toBeVisible();

  await page.getByRole('link', { name: 'Playbook' }).click();
  for (const name of ['Pick and roll', 'Horns flare', '2-3 zone', '1-3-1 zone']) {
    await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  }

  // Ollama is the default: when it is not running, the assistant says so and offers a key.
  await page.getByRole('link', { name: 'Assistant' }).click();
  await expect(page.getByRole('alert').getByText(/Ollama does not answer/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('link', { name: 'Add my key' })).toBeVisible();
});

test('follows a player over the last games', async ({ page }) => {
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByRole('link', { name: /Lucas Moreau/ }).click();
  await expect(page.getByRole('heading', { name: 'Progression' })).toBeVisible();
  await expect(page.getByTestId('progress-trend')).toContainText('Last 3 games');
  await page
    .locator('label')
    .filter({ hasText: /^Fouls$/ })
    .click();
  await expect(page.getByRole('img', { name: 'Fouls, game by game' })).toBeVisible();
  // Without an AI running, the comment button is there and explains the failure.
  await page.getByRole('button', { name: 'Comment with the AI' }).click();
  await expect(page.getByRole('alert').getByText(/could not comment/)).toBeVisible({
    timeout: 15_000,
  });
});

test('switches the whole interface to French', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByText('Français', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paramètres' })).toBeVisible();
  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByText('4 V – 2 D')).toBeVisible();
});

test('backs up, erases the device and restores everything', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up now' }).click();
  const backup = await downloading;
  expect(backup.suggestedFilename()).toMatch(/^coachboard-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = test.info().outputPath('backup.json');
  await backup.saveAs(file);

  await page.getByRole('button', { name: 'Erase all data on this device' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Erase everything' }).click();
  // Back to the very first screen: nothing is left on the device. The app reloads itself
  // after erasing, so wait for that reload instead of navigating (which can collide with it).
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Teams' })).toBeVisible();
  await expect(page.getByText('No team yet')).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  await (await choosing).setFiles(file);
  await expect(page.getByText(/6 games/)).toBeVisible();

  await page.getByRole('link', { name: 'Teams' }).click();
  await expect(page.getByRole('link', { name: /Campus Owls/ })).toBeVisible();
  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByText('4 W – 2 L')).toBeVisible();
});
