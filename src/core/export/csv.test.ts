import { describe, expect, it } from 'vitest';
import { generateDemo } from '../demo';
import { replay } from '../match/replay';
import { createTestMatch } from '../match/testing';
import type { Match } from '../schemas/match';
import {
  BOM,
  csvDialect,
  PLAYER_STAT_COLUMNS,
  playerStatRows,
  RESULT_COLUMNS,
  resultRows,
  rosterRows,
  toCsv,
  type ExportGame,
} from './csv';

const demo = generateDemo({
  today: '2026-12-02',
  deviceId: '00000000-0000-4000-8000-000000000001',
  lang: 'fr',
});
const games: ExportGame[] = demo.games.map(({ match, events }) => ({
  match,
  state: replay(match, events),
}));
const resultLabels = {
  venue: { home: 'Domicile', away: 'Extérieur' },
  status: { live: 'En cours', finished: 'Terminé', validated: 'Validé' },
  result: { won: 'V', lost: 'D', tied: 'N' },
};
const lines = (csv: string) => csv.slice(BOM.length).split('\r\n').slice(0, -1);

describe('csv', () => {
  it('starts with a BOM and ends every line with CRLF', () => {
    const csv = toCsv(['a', 'b'], [[1, 'x']], 'en');
    expect(csv).toBe('﻿a,b\r\n1,x\r\n');
  });

  it('quotes separators, quotes and line breaks (RFC 4180)', () => {
    expect(toCsv(['h'], [['a;b'], ['say "hi"'], ['two\nlines'], ['a,b']], 'fr')).toBe(
      '﻿h\r\n"a;b"\r\n"say ""hi"""\r\n"two\nlines"\r\na,b\r\n',
    );
    expect(toCsv(['h'], [['a,b']], 'en')).toBe('﻿h\r\n"a,b"\r\n');
  });

  it('follows the app language for the separator and decimals', () => {
    expect(csvDialect('fr')).toEqual({ separator: ';', decimal: ',' });
    expect(csvDialect('en-GB')).toEqual({ separator: ',', decimal: '.' });
    expect(toCsv(['a', 'b'], [[12.5, 3]], 'fr')).toBe('﻿a;b\r\n12,5;3\r\n');
    expect(toCsv(['a', 'b'], [[12.5, 3]], 'en')).toBe('﻿a,b\r\n12.5,3\r\n');
  });

  it('neutralizes formulas in text cells, never in numbers', () => {
    const csv = toCsv(
      ['h'],
      [['=SUM(A1)'], ['+33 6'], ['-x'], ['@me'], ['\tx'], [-3], [null]],
      'en',
    );
    expect(lines(csv)).toEqual(['h', "'=SUM(A1)", "'+33 6", "'-x", "'@me", "'\tx", '-3', '']);
  });

  it('lists the roster by team', () => {
    const rows = rosterRows([demo.team], demo.players);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toEqual([
      demo.team.name,
      demo.team.season,
      expect.any(String),
      expect.any(String),
      expect.any(String),
    ]);
  });

  it('writes one result row per game, oldest first', () => {
    const rows = resultRows(games, resultLabels);
    expect(rows).toHaveLength(6);
    expect(rows.map((r) => r[0])).toEqual([...rows.map((r) => r[0])].sort());
    for (const row of rows) {
      expect(row).toHaveLength(RESULT_COLUMNS.length);
      const [us, them, result] = [row[6] as number, row[7] as number, row[8]];
      expect(result).toBe(us > them ? 'V' : us < them ? 'D' : 'N');
    }
  });

  it("writes one line per player and game whose points add up to the team's score", () => {
    const rows = playerStatRows(games, { yes: 'Oui', no: 'Non' });
    const sheets = games.reduce((n, g) => n + g.match.players.length, 0);
    expect(rows).toHaveLength(sheets);
    for (const { match, state } of games) {
      const own = rows.filter((r) => r[0] === match.date && r[2] === match.opponent);
      expect(own.reduce((sum, r) => sum + (r[6] as number), 0)).toBe(state.score.us);
    }
    expect(rows.every((r) => r.length === PLAYER_STAT_COLUMNS.length)).toBe(true);
    // The demo games are timed: minutes are numbers with one decimal at most.
    expect(rows.every((r) => typeof r[16] === 'number')).toBe(true);
  });

  it('leaves minutes and plus-minus empty in a game without lineups', () => {
    const game = createTestMatch();
    const p = game.players[0]!;
    game.push({
      type: 'shot',
      period: 1,
      payload: { playerId: p.playerId, x: 0, y: 3, made: true, value: 2, valueOverridden: false },
    });
    game.push({ type: 'match_end', period: 1, payload: {} });
    const match = {
      ...game.match,
      id: '00000000-0000-4000-8000-000000000999',
      teamName: 'Lions',
      date: '2026-12-01',
      opponent: 'Hawks',
      createdAt: '2026-12-01T18:00:00.000Z',
      status: 'finished',
    } as Match;
    const rows = playerStatRows([{ match, state: game.state() }], { yes: 'Yes', no: 'No' });
    const scorer = rows.find((r) => r[3] === p.jersey)!;
    expect(scorer[6]).toBe(2);
    expect(scorer[15]).toBeNull();
    expect(scorer[16]).toBeNull();
    expect(lines(toCsv([...PLAYER_STAT_COLUMNS], [scorer], 'en'))[1]).toMatch(/,No,,$/);
  });
});
