import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CreateFlight } from '#lib/db/types.ts';
import {
  createEmptyImportMappings,
  createEmptyImportUnknowns,
  type ProcessResult,
} from '#lib/import/model.ts';

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  invalidate: vi.fn(),
  notifySaved: vi.fn(),
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));
vi.mock('svelte-sonner', () => ({ toast: mocks.toast }));
vi.mock('#lib/trpc/index.ts', () => ({
  api: { flight: { createMany: { mutate: mocks.createMany } } },
}));
vi.mock('#lib/trpc/invalidation.ts', () => ({
  invalidateFlightData: mocks.invalidate,
}));
vi.mock('#lib/components/recap/home/save-confirmation.svelte.ts', () => ({
  notifySaved: mocks.notifySaved,
  preloadStampCard: vi.fn(),
}));

const { ImportRun } = await import('./import-run.svelte');

const flight = (note: string) =>
  ({
    date: '2025-01-01',
    from: { id: 1 },
    to: { id: 2 },
    note,
  }) as unknown as CreateFlight;
const result = (
  notes: string[],
  rest: Partial<ProcessResult> = {},
): ProcessResult => ({
  flights: notes.map(flight),
  unknowns: createEmptyImportUnknowns(),
  exportedUsers: [],
  ...rest,
});
const job = (read: () => ProcessResult) => ({
  read: vi.fn(async () => read()),
  dedupe: true,
  mode: 'personal' as const,
});
const sent = () =>
  mocks.createMany.mock.calls.map(([{ flights }]) =>
    flights.map(({ note }: CreateFlight) => note),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.invalidate.mockResolvedValue(undefined);
  mocks.createMany.mockImplementation(
    async ({ flights }: { flights: CreateFlight[] }) => {
      if (flights.some(({ note }) => note === 'bad'))
        throw new Error('Arrival must be after departure');
      return {
        insertedFlights: flights.filter(({ note }) => note !== 'known').length,
        updatedFlights: flights.filter(({ note }) => note === 'known').length,
        attachedPassengers: 0,
      };
    },
  );
});

describe('ImportRun', () => {
  it('saves a file with the chosen options and refreshes the flights', async () => {
    const run = new ImportRun();
    const restore = {
      ...job(() => result(['a', 'known'])),
      dedupe: false,
      mode: 'restore' as const,
    };
    expect(await run.start(restore, () => true)).toBe(true);

    expect(mocks.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ dedupe: false, mode: 'restore' }),
    );
    expect(run).toMatchObject({
      busy: false,
      importedCount: 1,
      updatedCount: 1,
    });
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.notifySaved).toHaveBeenCalledWith('Imported 1 flight');
    expect(mocks.toast.success).toHaveBeenCalledWith('Updated 1 flight');
  });

  it('saves nothing while the user still has to choose', async () => {
    const run = new ImportRun();
    const users = [
      { id: 'x', username: 'x', displayName: 'X', mappedUserId: null },
    ];
    const file = job(() => result(['a'], { exportedUsers: users }));
    expect(await run.start(file, () => false)).toBe(false);
    expect(mocks.createMany).not.toHaveBeenCalled();
    expect(run.exportedUsers).toEqual(users);

    expect(await run.start(file)).toBe(true);
    expect(run.importedCount).toBe(1);
  });

  it('holds unknown airlines back until they are mapped or left empty', async () => {
    const unknowns = {
      ...createEmptyImportUnknowns(),
      airports: { XXX: [1] },
      airlines: { ZZ: [2] },
    };
    const file = job(() => result(['a', 'airport', 'airline'], { unknowns }));
    const run = new ImportRun();
    await run.start(file, () => true);
    expect(sent()).toEqual([['a']]);
    expect(run.unknowns).toEqual(unknowns);

    expect(await run.importRemaining(createEmptyImportMappings())).toBe(true);
    expect(sent()).toEqual([['a'], ['airline']]);
    expect(run.importedCount).toBe(2);
    expect(run.unknowns.airports).toEqual({ XXX: [1] });
  });

  it('remembers the mappings of earlier rounds', async () => {
    const unknowns = {
      ...createEmptyImportUnknowns(),
      airports: { XXX: [0], YYY: [1] },
    };
    const file = job(() => result(['a', 'b'], { unknowns }));
    const run = new ImportRun();
    await run.start(file, () => true);
    const airport = (id: number) => ({ id }) as never;
    const pending = (airports: object) => ({
      ...createEmptyImportMappings(),
      airports: airports as never,
    });
    await run.importRemaining(pending({ XXX: airport(1) }));
    await run.importRemaining(pending({ YYY: airport(2) }));
    expect(file.read).toHaveBeenLastCalledWith(
      pending({ XXX: airport(1), YYY: airport(2) }),
    );
  });

  it('shows flights the server refuses by their place in the file', async () => {
    const run = new ImportRun();
    await run.start(
      job(() => result(['a', 'bad'], { skippedRows: 2 })),
      () => true,
    );
    expect(run.failures).toEqual([
      { index: 1, message: 'Arrival must be after departure' },
    ]);
    expect(run.rowProblems).toEqual([]);
    expect(mocks.toast.warning).toHaveBeenCalledWith(
      'Skipped 2 rows that could not be parsed',
    );
    expect(mocks.toast.error).toHaveBeenCalledWith(
      'Skipped 1 flight with validation errors',
    );
  });

  it('names the spreadsheet row where the source knows it', async () => {
    const run = new ImportRun();
    const problem = { row: 9, message: 'No date.', skipped: true };
    await run.start(
      job(() =>
        result(['a', 'bad'], {
          sources: [{ row: 2 }, { row: 7 }],
          rowProblems: [problem],
        }),
      ),
      () => true,
    );
    expect(run.failures).toEqual([]);
    expect(run.rowProblems).toEqual([
      {
        row: 7,
        message: "Arrival must be after departure. The flight isn't imported.",
        skipped: true,
      },
      problem,
    ]);
  });

  it('says so when a file has nothing new', async () => {
    mocks.createMany.mockResolvedValue({
      insertedFlights: 0,
      updatedFlights: 0,
      attachedPassengers: 0,
    });
    const run = new ImportRun();
    await run.start(
      job(() => result(['a'])),
      () => true,
    );
    expect(mocks.toast.info).toHaveBeenCalledWith('No new flights to import');
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });

  it('counts saved flights as imported when showing them fails', async () => {
    mocks.invalidate.mockRejectedValue(new Error('offline'));
    const run = new ImportRun();
    expect(await run.start(job(() => result(['a'])))).toBe(true);
    expect(run.importedCount).toBe(1);
  });

  it('forgets the flights of the file before', async () => {
    const run = new ImportRun();
    await run.start(job(() => result(['a'])));
    await run.start(job(() => result(['b', 'c'])));
    expect(sent()).toEqual([['a'], ['b', 'c']]);
    expect(run.importedCount).toBe(2);
  });

  it('reports a file that cannot be read and stays ready', async () => {
    const run = new ImportRun();
    const broken = job(() => {
      throw new Error('Not a CSV file');
    });
    expect(await run.start(broken, () => true)).toBe(false);
    expect(mocks.toast.error).toHaveBeenCalledWith('Not a CSV file');
    expect(run.busy).toBe(false);
  });

  it('forgets everything on reset', async () => {
    const run = new ImportRun();
    const file = job(() => result(['a']));
    await run.start(file, () => true);
    run.reset();
    expect(run.importedCount).toBe(0);
    expect(await run.importRemaining(createEmptyImportMappings())).toBe(false);
    await run.start(file, () => true);
    expect(sent()).toEqual([['a'], ['a']]);
  });
});
