import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateRandomString as generateServerRandomString } from '#lib/server/utils/random.ts';

import { generateRandomString } from './string';

describe.each([
  ['client', generateRandomString],
  ['server', generateServerRandomString],
])('generateRandomString (%s)', (_, generate) => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds slugs from crypto randomness, not Math.random', () => {
    const mathRandom = vi.spyOn(Math, 'random');
    expect(generate(12)).toMatch(/^[a-z0-9]{12}$/);
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('skips bytes that would bias the alphabet', () => {
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(((
      bytes: Uint8Array,
    ) => {
      bytes.fill(252);
      bytes[1] = 0;
      bytes[3] = 35;
      bytes[5] = 36;
      return bytes;
    }) as typeof crypto.getRandomValues);
    expect(generate(3)).toBe('a9a');
  });

  it('keeps the default length', () => {
    expect(generate()).toHaveLength(12);
  });
});
