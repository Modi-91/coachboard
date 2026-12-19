import { expect, type Page } from '@playwright/test';

/** First launch: keep the proposed language (English, from the browser locale). */
export async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Teams' })).toBeVisible();
}

export async function createTeam(page: Page, name: string, players: [string, string, string][]) {
  await page.getByRole('button', { name: 'Create my team' }).click();
  await page.getByLabel('Team name').fill(name);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Add player' }).click();
  for (const [first, last, jersey] of players) {
    await page.getByLabel('First name').fill(first);
    await page.getByLabel('Last name').fill(last);
    await page.getByLabel('Usual number').fill(jersey);
    await page.getByRole('button', { name: 'Save and add another' }).click();
    await expect(page.getByText(`${first} ${last}`)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Cancel' }).click();
}

/** Score shown on the live scoreboard: [us, them]. */
export async function score(page: Page): Promise<[number, number]> {
  const values = await page
    .getByRole('region', { name: 'Final' })
    .locator('p[aria-live]')
    .allInnerTexts();
  return [Number(values[0]), Number(values[1])];
}

/**
 * Taps the court at a point in metres (x from -7.5 to 7.5, y from the baseline), using the
 * same scale as the court drawing: 15.7 m wide with a 0.35 m margin.
 */
export async function tapCourt(page: Page, x: number, y: number) {
  // The previous dialog closes only once its event is saved. Until then, a tap on the
  // court lands on the dialog's backdrop, which closes it and records nothing.
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const court = page
    .getByRole('img', { name: /tap to record a shot/ })
    .locator('canvas')
    .first();
  const box = (await court.boundingBox())!;
  const scale = box.width / 15.7;
  await page.mouse.click(box.x + (x + 7.85) * scale, box.y + (y + 0.35) * scale);
}

/** V1 entry: tap the court for each shot (V2 records shots without the court by default). */
export async function placeShotsOnCourt(page: Page) {
  await page.goto('/#/settings');
  await page.getByLabel('Place shots on the court').click();
  await expect(page.getByLabel('Place shots on the court')).toBeChecked();
  await page.goto('/#/');
}
