import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CreateFlight } from '#lib/db/types.ts';

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  checkMany: vi.fn(),
  invalidate: vi.fn(),
  notifySaved: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('svelte-sonner', () => ({ toast: mocks.toast }));
vi.mock('#lib/trpc/index.ts', () => ({
  api: {
    flight: {
      createMany: { mutate: mocks.createMany },
      checkMany: { mutate: mocks.checkMany },
    },
  },
}));
vi.mock('#lib/trpc/invalidation.ts', () => ({
  invalidateFlightData: mocks.invalidate,
}));
vi.mock('#lib/components/recap/home/save-confirmation.svelte.ts', () => ({
  notifySaved: mocks.notifySaved,
  preloadStampCard: vi.fn(),
}));

const { ImportRun } = await import('./import-run.svelte');

/** What the server does with a flight, by the note of it. */
const OUTCOMES: Record<string, string> = {
  known: 'known',
  incomplete: 'completed',
};
const outcomeOf = ({ note }: CreateFlight) => OUTCOMES[note ?? ''] ?? 'new';
const flights = (...notes: string[]) =>
  notes.map((note, index) => ({
    index: index * 10,
    flight: {
      date: '2025-01-01',
      from: { id: 1 },
      to: { id: 2 },
      note,
    } as unknown as CreateFlight,
  }));
const personal = { dedupe: true, mode: 'personal' } as const;
const unreachable = new Error('fetch failed', { cause: new TypeError() });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.invalidate.mockResolvedValue(undefined);
  mocks.createMany.mockImplementation(
    async ({ flights }: { flights: CreateFlight[] }) => {
      if (flights.some(({ note }) => note === 'bad'))
        throw new Error('Arrival must be after departure');
      return flights.map(outcomeOf);
    },
  );
  mocks.checkMany.mockImplementation(
    async ({ flights }: { flights: CreateFlight[] }) =>
      flights.map((flight) => ({ outcome: outcomeOf(flight) })),
  );
});

describe('saving', () => {
  it('remembers what happened to each flight and refreshes the list', async () => {
    const run = new ImportRun();
    expect(await run.save(flights('a', 'known', 'incomplete'), personal)).toBe(
      true,
    );
    expect([...run.saved]).toEqual([
      [0, 'new'],
      [10, 'known'],
      [20, 'completed'],
    ]);
    expect(run.isSaving).toBe(false);
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.notifySaved).toHaveBeenCalledWith('Imported 1 flight');
    expect(mocks.toast.success).toHaveBeenCalledWith('Updated 1 flight');
  });

  it('sends the options of the import', async () => {
    const restore = { dedupe: false, mode: 'restore' } as const;
    await new ImportRun().save(flights('a'), restore);
    expect(mocks.createMany).toHaveBeenCalledWith(
      expect.objectContaining(restore),
    );
  });

  it('keeps why the server refused a flight', async () => {
    const run = new ImportRun();
    expect(await run.save(flights('a', 'bad'), personal)).toBe(true);
    expect([...run.failures]).toEqual([
      [10, 'Arrival must be after departure'],
    ]);
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "1 flight couldn't be imported",
    );
  });

  it('gives a flight that failed another chance with the next check', async () => {
    const run = new ImportRun();
    await run.save(flights('bad'), personal);
    await run.check(flights('a'), personal);
    expect(run.failures.size).toBe(0);
  });

  it('adds to what earlier rounds saved', async () => {
    const run = new ImportRun();
    const [first, second] = flights('a', 'b');
    await run.save([first!], personal);
    await run.save([second!], personal);
    expect([...run.saved.keys()]).toEqual([0, 10]);
  });

  it('refreshes nothing when a file has nothing new', async () => {
    await new ImportRun().save(flights('known'), personal);
    expect(mocks.invalidate).not.toHaveBeenCalled();
    expect(mocks.notifySaved).not.toHaveBeenCalled();
  });

  it('counts flights as saved when showing them fails', async () => {
    mocks.invalidate.mockRejectedValue(new Error('offline'));
    const run = new ImportRun();
    expect(await run.save(flights('a'), personal)).toBe(true);
    expect(run.saved.size).toBe(1);
  });

  it('says how many flights are left when the server is gone', async () => {
    const run = new ImportRun();
    mocks.createMany.mockRejectedValue(unreachable);
    expect(await run.save(flights('a', 'b'), personal)).toBe(false);
    expect(run.isSaving).toBe(false);
    expect(run.failures.size).toBe(0);
    expect(mocks.toast.error).toHaveBeenCalledWith(
      expect.stringContaining("couldn't save 2 flights"),
    );
  });
});

describe('checking', () => {
  it('keeps the answers by the place of the flight, and saves nothing', async () => {
    const run = new ImportRun();
    await run.check(flights('a', 'known'), personal);
    expect([...run.checks]).toEqual([
      [0, { outcome: 'new' }],
      [10, { outcome: 'known' }],
    ]);
    expect(mocks.createMany).not.toHaveBeenCalled();
  });

  it('can fail without standing in the way of the import', async () => {
    mocks.checkMany.mockRejectedValue(unreachable);
    const run = new ImportRun();
    await run.check(flights('a'), personal);
    expect(run).toMatchObject({ checkFailed: true, isChecking: false });
    expect(await run.save(flights('a'), personal)).toBe(true);
  });

  it('ignores the answer to an older question', async () => {
    const run = new ImportRun();
    let answerFirst = (_: object[]) => {};
    mocks.checkMany.mockImplementationOnce(
      () => new Promise((resolve) => (answerFirst = resolve)),
    );
    const first = run.check(flights('a'), personal);
    await run.check(flights('known'), personal);
    answerFirst([{ outcome: 'new' }]);
    await first;
    expect(run.checks.get(0)).toEqual({ outcome: 'known' });
    expect(run.isChecking).toBe(false);
  });
});
