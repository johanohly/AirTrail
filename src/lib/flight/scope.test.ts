import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  canShowFlightScope,
  parseFlightScopeSearchParams,
  readFlightScope,
  resolveFlightScope,
  writeFlightScope,
} from './scope';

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

describe('remembered flight scope', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads back the last choice of each user', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });

    writeFlightScope('admin', { scope: 'user', userId: 'other' });

    expect(readFlightScope('admin')).toEqual({
      scope: 'user',
      userId: 'other',
    });
    expect(readFlightScope('someone-else')).toEqual({ scope: 'mine' });
  });

  it.each(['all', '{"scope":"team"}', '{"scope":"user"}'])(
    'ignores a stored value it does not know: %s',
    (stored) => {
      vi.stubGlobal('localStorage', { getItem: () => stored });

      expect(readFlightScope('admin')).toEqual({ scope: 'mine' });
    },
  );

  it('falls back to mine when storage is unavailable', () => {
    const unavailable = () => {
      throw new Error('storage unavailable');
    };
    vi.stubGlobal('localStorage', {
      getItem: unavailable,
      setItem: unavailable,
    });

    expect(() => writeFlightScope('admin', { scope: 'all' })).not.toThrow();
    expect(readFlightScope('admin')).toEqual({ scope: 'mine' });
  });
});

describe('canShowFlightScope', () => {
  const users = [{ id: 'other' }];

  it('always shows a user their own flights', () => {
    const access = { canReadAny: false, users: [] };
    expect(canShowFlightScope({ scope: 'mine' }, access)).toBe(true);
  });

  it.each([
    [{ scope: 'all' } as const],
    [{ scope: 'user', userId: 'other' } as const],
  ])('shows %o only with the permission', (scope) => {
    expect(canShowFlightScope(scope, { canReadAny: true, users })).toBe(true);
    expect(canShowFlightScope(scope, { canReadAny: false, users })).toBe(false);
  });

  it('does not show a deleted user', () => {
    expect(
      canShowFlightScope(
        { scope: 'user', userId: 'deleted' },
        { canReadAny: true, users },
      ),
    ).toBe(false);
  });
});
