import { describe, expect, it } from 'vitest';

import {
  argon2Implementations,
  DUMMY_ARGON2_HASH,
  hashArgon2,
  supportsNativeArgon2,
  verifyArgon2,
} from './hash';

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

describe('supportsNativeArgon2', () => {
  const cpuInfo = (flags: string) => () =>
    `processor\t: 0\nmodel name\t: Test CPU\nflags\t\t: ${flags}\n`;

  it('accepts an x64 CPU with SSSE3 and SSE4.1', () => {
    expect(
      supportsNativeArgon2('x64', cpuInfo('fpu sse2 ssse3 sse4_1 sse4_2')),
    ).toBe(true);
  });

  it('rejects an x64 CPU without SSE4.1', () => {
    // An AMD Turion II Neo N40L, from #909.
    expect(
      supportsNativeArgon2(
        'x64',
        cpuInfo('fpu sse sse2 pni cx16 popcnt lahf_lm abm sse4a 3dnowprefetch'),
      ),
    ).toBe(false);
    expect(supportsNativeArgon2('x64', cpuInfo('fpu sse2 ssse3'))).toBe(false);
  });

  it('assumes support when the flags are unknown', () => {
    expect(
      supportsNativeArgon2('x64', () => {
        throw new Error('ENOENT');
      }),
    ).toBe(true);
    expect(supportsNativeArgon2('x64', () => 'processor\t: 0\n')).toBe(true);
    expect(supportsNativeArgon2('arm64', cpuInfo(''))).toBe(true);
  });
});

describe('WebAssembly argon2', () => {
  const { native, wasm } = argon2Implementations;

  it('verifies native hashes, and the native one verifies its hashes', async () => {
    expect(await wasm.verify(await native.hash('secret'), 'secret')).toBe(true);
    expect(await native.verify(await wasm.hash('secret'), 'secret')).toBe(true);
    expect(await wasm.verify(await native.hash('secret'), 'wrong')).toBe(false);
  });

  it('uses the same parameters', async () => {
    expect(parameters(await wasm.hash('password'))).toBe(
      parameters(DUMMY_ARGON2_HASH),
    );
    expect(await wasm.verify(DUMMY_ARGON2_HASH, 'password')).toBe(false);
  });
});
