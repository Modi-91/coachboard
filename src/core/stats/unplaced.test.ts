import { describe, expect, it } from 'vitest';
import { amendCommand, shotCommand } from '../match/commands';
import { createTestMatch } from '../match/testing';
import { gameRecords, placedShots } from './records';
import { summarizeShooting } from './shooting';

/** Quick entry (V2): shots recorded with only their value, placed later or never. */
function game() {
  const t = createTestMatch();
  const id = t.players[0]!.playerId;
  const quick = t.push(shotCommand(t.ctx(), { playerId: id, made: true, value: 3 }));
  t.push(shotCommand(t.ctx(), { playerId: id, made: false, value: 2 }));
  t.push(shotCommand(t.ctx(), { playerId: id, point: { x: 0, y: 2 }, made: true }));
  return { t, id, quick };
}

const records = (t: ReturnType<typeof createTestMatch>) =>
  gameRecords({
    match: { ...t.match, id: 'm', date: '2026-12-01', opponent: 'X', status: 'live' },
    state: t.state(),
  });

describe('shots without a position', () => {
  it('count in the score and the percentages, not in the zones', () => {
    const { t } = game();
    expect(t.state().score.us).toBe(5);
    const { shots } = records(t);
    const s = summarizeShooting(shots, []);
    expect(s.fg).toEqual({ made: 2, attempted: 3 });
    expect(s.fg3).toEqual({ made: 1, attempted: 1 });
    expect(s.unplaced).toEqual({ made: 1, attempted: 2 });
    expect(Object.values(s.zones).reduce((n, z) => n + z.attempted, 0)).toBe(1);
    expect(placedShots(shots)).toHaveLength(1);
  });

  it('need their value', () => {
    const t = createTestMatch();
    expect(() => shotCommand(t.ctx(), { playerId: t.players[0]!.playerId, made: true })).toThrow(
      'VALIDATION_FAILED',
    );
  });

  it('can be placed later without changing the value the coach gave', () => {
    const { t, quick } = game();
    // A spot inside the arc: the shot stays a three, because the coach said so (its zone
    // follows the value, as for any corrected value).
    t.push(amendCommand(t.ctx(), quick.id, { x: 0, y: 4 }));
    const shot = records(t).shots.find((s) => s.id === quick.id)!;
    expect(shot).toMatchObject({ x: 0, y: 4, value: 3, zone: 'top3' });
    expect(t.state().score.us).toBe(5);
  });

  it('placed at a zone said aloud, then tapped, lose the approximate mark', () => {
    const t = createTestMatch();
    const id = t.players[0]!.playerId;
    const said = t.push(
      shotCommand(t.ctx(), {
        playerId: id,
        point: { x: -7.05, y: 1.4 },
        made: true,
        value: 3,
        approximate: true,
      }),
    );
    t.push(amendCommand(t.ctx(), said.id, { x: -6.9, y: 1 }));
    const item = t.state().history.find((h) => h.event.id === said.id)!;
    expect(item.payload).toMatchObject({ x: -6.9, y: 1, approximate: false, value: 3 });
  });
});
