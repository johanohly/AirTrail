import { describe, expect, it } from 'vitest';

import { customExpiry } from './share-expiry';

describe('customExpiry', () => {
  it('lasts until the end of a newly picked day', () => {
    expect(customExpiry('2026-12-31', null)).toEqual(
      new Date(2026, 11, 31, 23, 59, 59, 999),
    );
  });

  it('keeps the exact time when the day did not change', () => {
    const current = new Date(2026, 11, 31, 2, 30);
    expect(customExpiry('2026-12-31', current)).toBe(current);
  });

  it('moves to the end of another picked day', () => {
    const current = new Date(2026, 11, 31, 2, 30);
    expect(customExpiry('2027-01-05', current)).toEqual(
      new Date(2027, 0, 5, 23, 59, 59, 999),
    );
  });
});
