import { beforeAll, describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  advancePeriodCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  opponentScoreCommand,
  shotCommand,
} from '@/core/match/commands';
import { createTestMatch } from '@/core/match/testing';
import type { Match } from '@/core/schemas/match';
import { initI18n } from '@/i18n';
import { recapContent, recapShareText } from './recapText';
import { wrapLines } from './shareRecap';

let t: TFunction;
beforeAll(async () => {
  const i18n = await initI18n('fr');
  t = i18n.getFixedT('fr');
});

function game(): { match: Match; state: ReturnType<ReturnType<typeof createTestMatch>['state']> } {
  const g = createTestMatch('quarters', 6);
  const [a, b] = g.players;
  g.push(shotCommand(g.ctx(), { playerId: a!.playerId, made: true, value: 3 }));
  g.push(freeThrowCommand(g.ctx(), { playerId: b!.playerId, attempted: 2, made: 1 }));
  g.push(advancePeriodCommand(g.ctx()));
  g.push(opponentScoreCommand(g.ctx(), 3));
  g.push(opponentScoreCommand(g.ctx(), 2));
  for (let i = 0; i < 5; i++)
    g.push(foulCommand(g.ctx(), { playerId: b!.playerId, kind: 'personal' }));
  g.push(endMatchCommand(g.ctx()));
  const match = {
    ...g.match,
    id: '00000000-0000-4000-8000-000000000999',
    teamId: '00000000-0000-4000-8000-000000000998',
    teamName: 'Lions',
    opponent: 'Loups',
    date: '2026-12-05',
  } as Match;
  return { match, state: g.state() };
}

describe('recap texts', () => {
  it('writes the key facts in French when there is no AI recap', () => {
    const { match, state } = game();
    const content = recapContent(t, 'fr', match, state);
    expect(content.ai).toBe(false);
    expect(content.headline).toBe('Lions 4–5 Loups');
    expect(content.points).toEqual([
      'Défaite 4–5, −1',
      'Meilleur marqueur : #4 Last0, 3 points',
      'Période la plus difficile : Quart-temps 2 (0–5)',
      'Meilleure période : Quart-temps 1 (4–0)',
      'Lancers francs : 1/2 (50 %)',
      'Tirs à 3 points : 1/1 (100 %)',
      "5 fautes d'équipe · joueurs chargés : #5 Last1 (5, exclu)",
    ]);
  });

  it('shares the AI recap as plain text with its sections', () => {
    const { match, state } = game();
    const withRecap: Match = {
      ...match,
      recap: {
        verdict: 'Le deuxième quart-temps a tout changé.',
        keyPoints: ['0 point marqué au QT2.'],
        priorities: ['Les lancers francs.'],
        language: 'fr',
        generatedAt: '2026-12-05T20:00:00.000Z',
        promptVersion: '1.0.0',
        unsourced: [],
      },
    };
    const text = recapShareText(t, recapContent(t, 'fr', withRecap, state));
    expect(text).toBe(
      [
        'Lions 4–5 Loups · 5 décembre 2026',
        '',
        'Le deuxième quart-temps a tout changé.',
        '',
        'Points clés',
        '• 0 point marqué au QT2.',
        '',
        "À travailler à l'entraînement",
        '• Les lancers francs.',
        '',
        'Résumé fait avec CoachBoard',
      ].join('\n'),
    );
  });

  it('wraps image lines on word boundaries', () => {
    const measure = (s: string) => s.length;
    expect(wrapLines(measure, 'un deux trois quatre', 9)).toEqual(['un deux', 'trois', 'quatre']);
    expect(wrapLines(measure, '', 9)).toEqual([]);
  });
});
