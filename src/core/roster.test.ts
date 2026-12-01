import { describe, expect, it } from 'vitest';
import { compareJerseys, duplicateJerseys, isValidJersey, sortRoster } from './roster';

describe('isValidJersey', () => {
  it.each(['0', '00', '1', '9', '10', '99', ' 23 '])('accepts %s', (value) => {
    expect(isValidJersey(value)).toBe(true);
  });

  it.each(['', '000', '07', '100', '-1', '1.5', 'A', '01'])('rejects "%s"', (value) => {
    expect(isValidJersey(value)).toBe(false);
  });
});

describe('compareJerseys', () => {
  it('orders 0 before 00 before 1 before 10', () => {
    expect(['10', '1', '00', '0'].sort(compareJerseys)).toEqual(['0', '00', '1', '10']);
  });
});

describe('sortRoster', () => {
  it('sorts by jersey then last name without mutating input', () => {
    const input = [
      { usualJersey: '7', lastName: 'Martin' },
      { usualJersey: '4', lastName: 'Zola' },
      { usualJersey: '7', lastName: 'Bernard' },
    ];
    const sorted = sortRoster(input);
    expect(sorted.map((p) => p.lastName)).toEqual(['Zola', 'Bernard', 'Martin']);
    expect(input[0]?.lastName).toBe('Martin');
  });
});

describe('duplicateJerseys', () => {
  it('reports numbers used twice', () => {
    expect(
      duplicateJerseys([{ usualJersey: '5' }, { usualJersey: '0' }, { usualJersey: '5' }]),
    ).toEqual(new Set(['5']));
  });
});
