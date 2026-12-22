import { expect, test, type Page, type Route } from '@playwright/test';
import { createTeam, start } from './helpers';

/**
 * V2 after the game: the key facts without AI, the AI recap written when the game is
 * validated, and sharing it in one tap. The AI is the default (Ollama on this computer),
 * answered here by a fake server so the test needs no model.
 */
const OLLAMA = 'http://localhost:11434/v1/chat/completions';

function recapAnswer(route: Route) {
  return route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      model: 'fake-model',
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'call_1',
                type: 'function',
                function: {
                  name: 'write_match_recap',
                  arguments: JSON.stringify({
                    verdict: 'The early three by #7 decided a very tight game.',
                    key_points: ['#7 scored 3 points.', 'Final score 3 to 0.', 'No foul.'],
                    training_priorities: ['Keep moving the ball.'],
                  }),
                },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 900, completion_tokens: 120 },
    }),
  });
}

async function playShortGame(page: Page) {
  await createTeam(page, 'Owls', [
    ['Alex', 'Morel', '7'],
    ['Sam', 'Diallo', '12'],
    ['Noah', 'Petit', '23'],
    ['Liam', 'Roux', '9'],
    ['Jade', 'Faure', '15'],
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
  await page.getByRole('button', { name: 'Shot · 3 pts' }).click();
  await page.getByRole('button', { name: /^#7 / }).click();
  await page.getByRole('button', { name: 'Made', exact: true }).click();
  await page.getByRole('button', { name: 'End game' }).first().click();
  await page.getByRole('button', { name: 'End the game now' }).click();
}

test('shows key facts, writes the AI recap on validation and shares it', async ({ page }) => {
  test.setTimeout(60_000);
  // The phone's share sheet is replaced by the clipboard, which the test reads.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined });
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          (globalThis as unknown as { copied: string }).copied = text;
        },
      },
    });
  });
  // First the AI cannot be reached.
  await page.route(OLLAMA, (route) => route.abort('connectionrefused'));
  await start(page);
  await playShortGame(page);

  const points = page.getByTestId('recap-points');
  await expect(points.getByText('Win 3–0, by 3')).toBeVisible();
  await expect(points.getByText('Top scorer: #7 Morel, 3 points')).toBeVisible();
  await expect(page.getByText('Key facts', { exact: true })).toBeVisible();

  // Asked by hand, the failure is explained; the key facts stay.
  await page.getByRole('button', { name: 'Write it with the AI' }).click();
  await expect(page.getByRole('alert').getByText(/could not write the recap/)).toBeVisible({
    timeout: 15_000,
  });
  await expect(points.getByText('Win 3–0, by 3')).toBeVisible();

  // The AI answers again: validating the game writes the recap on its own.
  await page.unroute(OLLAMA);
  await page.route(OLLAMA, recapAnswer);
  await page.getByRole('button', { name: 'Validate the game' }).click();
  await expect(page.getByText('The early three by #7 decided a very tight game.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('AI', { exact: true })).toBeVisible();
  await expect(page.getByText('Keep moving the ball.')).toBeVisible();

  // One tap: the recap as text, ready to paste in a message.
  await page.getByRole('button', { name: 'Share as text' }).click();
  await expect(page.getByText('Recap copied: paste it into your message.')).toBeVisible();
  const copied = await page.evaluate(() => (globalThis as unknown as { copied: string }).copied);
  expect(copied).toContain('Owls 3–0 Paris Tech');
  expect(copied).toContain('• #7 scored 3 points.');
  expect(copied).toContain('To work on at practice');

  // The recap is saved with the game: still there after a reload.
  await page.reload();
  await expect(page.getByText('The early three by #7 decided a very tight game.')).toBeVisible();
});
