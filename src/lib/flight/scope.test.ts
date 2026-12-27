import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  canShowFlightScope,
  FLIGHT_SCOPE_KEY,
  parseFlightScopeSearchParams,
  readFlightScope,
  resolveFlightScope,
  writeFlightScope,
} from './scope';

const memoryStorage = (initial: Record<string, string> = {}) => {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
};

const throwingStorage = () => ({
  getItem: () => {
    throw new Error('storage unavailable');
  },
  setItem: () => {
    throw new Error('storage unavailable');
  },
});

describe('flight scope', () => {
  it('requires a user for user scope', () => {
    expect(
      parseFlightScopeSearchParams(new URLSearchParams({ scope: 'user' })),
    ).toEqual({ success: false, reason: 'missing_user' });
  });

  it('rejects unknown scopes', () => {
    expect(
      parseFlightScopeSearchParams(new URLSearchParams({ scope: 'team' })),
    ).toEqual({ success: false, reason: 'invalid_scope' });
  });

  it('resolves mine without changing explicit scopes', () => {
    expect(resolveFlightScope({ scope: 'mine' }, 'actor')).toEqual({
      scope: 'user',
      userId: 'actor',
    });
    expect(resolveFlightScope({ scope: 'all' }, 'actor')).toEqual({
      scope: 'all',
    });
  });
});

describe('the stored flight scope', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('brings back the scope the same user chose', () => {
    vi.stubGlobal('localStorage', memoryStorage());

    writeFlightScope('admin', { scope: 'all' });
    expect(readFlightScope('admin')).toEqual({ scope: 'all' });

    writeFlightScope('admin', { scope: 'user', userId: 'other' });
    expect(readFlightScope('admin')).toEqual({
      scope: 'user',
      userId: 'other',
    });
  });

  it('shows another user of the browser their own flights', () => {
    vi.stubGlobal('localStorage', memoryStorage());

    writeFlightScope('admin', { scope: 'all' });
    expect(readFlightScope('someone-else')).toEqual({ scope: 'mine' });
  });

  it('starts with the user\u2019s own flights when nothing is stored', () => {
    vi.stubGlobal('localStorage', memoryStorage());

    expect(readFlightScope('admin')).toEqual({ scope: 'mine' });
  });

  it.each([
    ['text that is not JSON', 'all'],
    ['an unknown scope', '{"userId":"admin","scope":{"scope":"team"}}'],
    [
      'a user scope without a user',
      '{"userId":"admin","scope":{"scope":"user"}}',
    ],
    ['a bare scope', '{"scope":"all"}'],
  ])('ignores %s', (_, stored) => {
    vi.stubGlobal(
      'localStorage',
      memoryStorage({ [FLIGHT_SCOPE_KEY]: stored }),
    );

    expect(readFlightScope('admin')).toEqual({ scope: 'mine' });
  });

  it('works without storage', () => {
    vi.stubGlobal('localStorage', throwingStorage());

    expect(() => writeFlightScope('admin', { scope: 'all' })).not.toThrow();
    expect(readFlightScope('admin')).toEqual({ scope: 'mine' });
  });
});

describe('canShowFlightScope', () => {
  const admin = { canReadAny: true, userIds: new Set(['other']) };

  it('always shows a user their own flights', () => {
    expect(
      canShowFlightScope(
        { scope: 'mine' },
        { canReadAny: false, userIds: new Set() },
      ),
    ).toBe(true);
  });

  it('shows other users\u2019 flights only with the permission', () => {
    const member = { ...admin, canReadAny: false };

    expect(canShowFlightScope({ scope: 'all' }, admin)).toBe(true);
    expect(canShowFlightScope({ scope: 'all' }, member)).toBe(false);
    expect(canShowFlightScope({ scope: 'user', userId: 'other' }, member)).toBe(
      false,
    );
  });

  it('does not show a user who is gone', () => {
    expect(canShowFlightScope({ scope: 'user', userId: 'other' }, admin)).toBe(
      true,
    );
    expect(
      canShowFlightScope({ scope: 'user', userId: 'deleted' }, admin),
    ).toBe(false);
  });
});
