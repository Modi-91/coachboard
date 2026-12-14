import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { start } from './helpers';

/** The bits of a File the share stub reads (the e2e code compiles without the DOM types). */
interface SharedFile {
  name: string;
  type: string;
  text(): Promise<string>;
}

test.beforeEach(async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Try with demo data' }).click();
  await expect(page.getByRole('heading', { name: 'Campus Owls' })).toBeVisible();
});

const games = (page: Page) => page.getByRole('main').getByRole('listitem');

async function selectGames(page: Page, count: number) {
  await page.getByRole('navigation').getByRole('link', { name: 'Games' }).click();
  await expect(games(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const boxes = page.getByRole('checkbox');
  for (let i = 0; i < count; i++) await boxes.nth(i).click();
  await expect(page.getByText(`${count} selected`)).toBeVisible();
}

async function download(page: Page, action: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), action()]);
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') };
}

test('exports two games as a results spreadsheet', async ({ page }) => {
  await selectGames(page, 2);
  await page.getByRole('toolbar').getByRole('button', { name: 'Export' }).click();
  await page.getByText('Results (.csv)').click();
  const csv = await download(page, () =>
    page.getByRole('button', { name: 'Send the file' }).click(),
  );
  expect(csv.name).toMatch(/^coachboard-results-.*\.csv$/);
  expect(csv.text.startsWith('﻿')).toBe(true);
  const lines = csv.text.slice(1).split('\r\n').filter(Boolean);
  expect(lines[0]).toBe(
    'Date,Team,Opponent,Venue,Competition,Status,Points for,Points against,Result',
  );
  expect(lines).toHaveLength(3);
});

test('deletes two games and brings them back with Undo', async ({ page }) => {
  await selectGames(page, 2);
  await page.getByRole('toolbar').getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete 2 games?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(games(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(games(page)).toHaveCount(6);
});

test('deletes a team with its roster and games', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Teams' }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Campus Owls' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete 1 team?' });
  await expect(dialog.getByText('10 players, 6 games and 0 practice plans')).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: 'Create my team' })).toBeVisible();
  // The team's games went with it: the Games page asks for a team first.
  await page.getByRole('navigation').getByRole('link', { name: 'Games' }).click();
  await expect(page.getByRole('heading', { name: 'Create a team first' })).toBeVisible();
});

test('exports the whole playbook, deletes it, and imports it back', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Playbook' }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByText('6 selected')).toBeVisible();
  await page.getByRole('toolbar').getByRole('button', { name: 'Export' }).click();
  const file = await download(page, () =>
    page.getByRole('button', { name: 'Send the file' }).click(),
  );
  expect(JSON.parse(file.text)).toMatchObject({ format: 'coachboard-play' });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete 6 plays?' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByText('6 plays deleted')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import' })).toBeVisible();

  await page.getByRole('button', { name: 'Import' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a file' }).click(),
  ]);
  await chooser.setFiles({
    name: file.name,
    mimeType: 'application/json',
    buffer: Buffer.from(file.text),
  });
  await expect(page.getByText('6 plays', { exact: false }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(6);
});

test('a game in progress has no checkbox', async ({ page }) => {
  // Turn the most recent demo game back into a game in progress, straight in IndexedDB.
  // A string, as the e2e code compiles without the DOM types.
  await page.evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('coachboard');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const store = db.transaction('matches', 'readwrite').objectStore('matches');
      const all = store.getAll();
      all.onsuccess = () => {
        const latest = all.result.sort((a, b) => b.date.localeCompare(a.date))[0];
        store.put({ ...latest, status: 'live' }).onsuccess = () => {
          db.close();
          resolve();
        };
      };
    };
  })`);
  await page.reload();
  await page.getByRole('navigation').getByRole('link', { name: 'Games' }).click();
  await expect(games(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(5);
  await expect(page.getByText("Games in progress can't be selected")).toBeVisible();
});

test('sends three plays as QR codes', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Playbook' }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  const boxes = page.getByRole('checkbox');
  for (let i = 0; i < 3; i++) await boxes.nth(i).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Show as QR codes' }).click();
  await expect(page.getByRole('dialog').getByRole('img').first()).toBeVisible();
});

test('shares a CoachBoard file as .txt when the phone refuses .json', async ({ page }) => {
  await page.evaluate(() => {
    const shared: { name: string; type: string; text: string }[] = [];
    (globalThis as unknown as { shared: typeof shared }).shared = shared;
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data: { files?: SharedFile[] }) => data.files?.[0]?.type === 'text/plain',
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files?: SharedFile[] }) => {
        const file = data.files![0]!;
        shared.push({ name: file.name, type: file.type, text: await file.text() });
      },
    });
  });
  await selectGames(page, 1);
  await page.getByRole('toolbar').getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Send the file' }).click();
  await expect(page.getByText('File sent.')).toBeVisible();
  const shared = await page.evaluate(
    () =>
      (globalThis as unknown as { shared: { name: string; type: string; text: string }[] }).shared,
  );
  expect(shared).toHaveLength(1);
  expect(shared[0]!.name).toMatch(/\.txt$/);
  expect(shared[0]!.type).toBe('text/plain');
  expect(JSON.parse(shared[0]!.text)).toMatchObject({ format: 'coachboard-bundle' });
});
