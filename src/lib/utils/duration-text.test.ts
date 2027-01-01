import { describe, expect, it } from 'vitest';

import { formatDuration, parseDuration } from './duration-text';

describe('durations as text', () => {
  it.each([
    ['1:33', 93],
    ['01:33', 93],
    ['0:05', 5],
    ['1:33:00', 93],
    ['120:00', 7200],
    [' 2:00 ', 120],
    ['1h33', 93],
    ['1h 33m', 93],
    ['2 h', 120],
    ['93 min', 93],
  ])('reads %s', (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes);
  });

  it.each(['', '93', '1:60', '1:3', '1:33:20', '1h75', 'n/a', '-1:30', '1.5'])(
    'does not guess what "%s" means',
    (text) => {
      expect(parseDuration(text)).toBeNull();
    },
  );

  it('writes hours and minutes', () => {
    expect([0, 5, 93, 7200].map(formatDuration)).toEqual([
      '0:00',
      '0:05',
      '1:33',
      '120:00',
    ]);
  });
});
