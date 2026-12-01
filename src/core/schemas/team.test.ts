import { describe, expect, it } from 'vitest';
import { playerInputSchema, teamInputSchema } from './team';

describe('team schemas', () => {
  it('trims and requires a team name', () => {
    expect(teamInputSchema.parse({ name: '  Lions  ', season: '2026-27' })).toEqual({
      name: 'Lions',
      season: '2026-27',
    });
    expect(teamInputSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('defaults the season to an empty string', () => {
    expect(teamInputSchema.parse({ name: 'Lions' }).season).toBe('');
  });

  it('validates player jersey numbers', () => {
    expect(
      playerInputSchema.safeParse({ firstName: 'Alex', lastName: 'Morel', usualJersey: '00' })
        .success,
    ).toBe(true);
    expect(
      playerInputSchema.safeParse({ firstName: 'Alex', lastName: 'Morel', usualJersey: '100' })
        .success,
    ).toBe(false);
  });
});
