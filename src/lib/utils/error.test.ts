import { TRPCError } from '@trpc/server';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { getErrorText } from './error';

describe('getErrorText', () => {
  it('reads the first message of a validation error', () => {
    const { error } = z
      .object({ note: z.string().max(1, 'Note is too long') })
      .safeParse({ note: 'long' });
    expect(
      getErrorText(new TRPCError({ code: 'BAD_REQUEST', cause: error })),
    ).toBe('Note is too long');
  });

  it('keeps a message that only looks like one', () => {
    expect(getErrorText(new Error('[import] failed'))).toBe('[import] failed');
  });
});
