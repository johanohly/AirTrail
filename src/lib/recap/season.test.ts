import { expect, it } from 'vitest';

import { recapSeason } from './season';

it('keeps the same season across midnight on New Year’s Eve', () => {
  expect(recapSeason(new Date(2026, 11, 14, 23, 59))).toBeNull();
  expect(recapSeason(new Date(2026, 11, 15))).toEqual({
    year: 2026,
    over: false,
  });
  expect(recapSeason(new Date(2026, 11, 31, 23, 59))).toEqual({
    year: 2026,
    over: false,
  });
  expect(recapSeason(new Date(2027, 0, 1))).toEqual({ year: 2026, over: true });
  expect(recapSeason(new Date(2027, 0, 31, 23, 59))).toEqual({
    year: 2026,
    over: true,
  });
  expect(recapSeason(new Date(2027, 1, 1))).toBeNull();
});
