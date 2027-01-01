import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  /** Whether each try gets the lock. The last answer repeats. */
  answers: [] as boolean[],
  open: 0,
}));
vi.mock('kysely', () => ({
  sql: () => ({
    execute: async () => {
      const [isMine] = mocks.answers;
      if (mocks.answers.length > 1) mocks.answers.shift();
      return { rows: [{ isMine }] };
    },
  }),
}));
vi.mock('#lib/db/index.ts', () => ({
  db: {
    transaction: () => ({
      execute: async (run: (trx: object) => unknown) => {
        mocks.open++;
        try {
          return await run({});
        } finally {
          mocks.open--;
        }
      },
    }),
  },
}));

const { ImportBusyError, withImportLock } = await import('./import-lock');

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('saves at once when nobody else does', async () => {
  mocks.answers = [true];
  const save = vi.fn(async () => undefined);
  expect(await withImportLock('me', save)).toBeUndefined();
  expect(save).toHaveBeenCalledTimes(1);
});

it('waits for its turn without holding on to a connection', async () => {
  mocks.answers = [false, false, true];
  const save = vi.fn(async () => 'saved');
  const saving = withImportLock('me', save);
  await vi.advanceTimersByTimeAsync(50);
  expect(save).not.toHaveBeenCalled();
  expect(mocks.open).toBe(0);
  await vi.advanceTimersByTimeAsync(500);
  expect(await saving).toBe('saved');
  expect(save).toHaveBeenCalledTimes(1);
});

it('gives up after a while, and never saves', async () => {
  mocks.answers = [false];
  const save = vi.fn();
  const saving = withImportLock('me', save).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(11_000);
  expect(await saving).toBeInstanceOf(ImportBusyError);
  expect(save).not.toHaveBeenCalled();
});

it('passes on why saving failed, and does not try again', async () => {
  mocks.answers = [true];
  const save = vi.fn().mockRejectedValue(new Error('No'));
  await expect(withImportLock('me', save)).rejects.toThrow('No');
  expect(save).toHaveBeenCalledTimes(1);
});
