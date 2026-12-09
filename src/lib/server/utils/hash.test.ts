import { describe, expect, it } from 'vitest';

import { DUMMY_ARGON2_HASH, hashArgon2, verifyArgon2 } from './hash';

const parameters = (hash: string) => hash.split('$').slice(1, 4).join('$');

describe('dummy argon2 hash', () => {
  it('costs the same to verify as a real password hash', async () => {
    expect(parameters(DUMMY_ARGON2_HASH)).toBe(
      parameters(await hashArgon2('password')),
    );
  });

  it('matches no password', async () => {
    expect(await verifyArgon2(DUMMY_ARGON2_HASH, '')).toBe(false);
    expect(await verifyArgon2(DUMMY_ARGON2_HASH, 'password')).toBe(false);
  });
});
