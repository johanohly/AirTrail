import { describe, expect, it } from 'vitest';

import { shareSchema } from './share';

describe('shareSchema', () => {
  it('requires a date for a custom expiry', () => {
    const share = { slug: 'trip', expiryOption: 'custom', expiresAt: '' };
    const issues = shareSchema.safeParse(share).error?.issues;
    expect(issues).toMatchObject([
      { path: ['expiresAt'], message: 'Select an expiry date' },
    ]);
    expect(
      shareSchema.safeParse({ ...share, expiresAt: '2026-12-31' }).success,
    ).toBe(true);
    expect(
      shareSchema.safeParse({ ...share, expiryOption: 'never' }).success,
    ).toBe(true);
  });
});
