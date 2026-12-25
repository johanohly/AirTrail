import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: number; duration: number | null; [column: string]: unknown };

const mocks = vi.hoisted(() => ({
  durationsFilled: false,
  flights: [] as Row[],
  /** Runs before each write, as another request could. */
  beforeWrite: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => {
  const update = (values: object, matches: (row: Row) => boolean) => ({
    where: (column: string, _operator: string, value: unknown) =>
      update(values, (row) => matches(row) && row[column] === value),
    executeTakeFirst: async () => {
      mocks.beforeWrite();
      const rows = mocks.flights.filter(matches);
      for (const row of rows) Object.assign(row, values);
      return { numUpdatedRows: BigInt(rows.length) };
    },
  });
  return {
    db: {
      updateTable: () => ({
        set: (values: object) => update(values, () => true),
      }),
    },
  };
});
vi.mock('#lib/db/queries.ts', () => ({
  listFlightBaseQuery: () => {
    const pending = {
      where: () => pending,
      orderBy: () => pending,
      execute: async () =>
        mocks.flights
          .filter((row) => row.duration === null)
          .map((row) => ({ ...row })),
    };
    return pending;
  },
}));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: {
    get: async () => ({ data: { durationsFilled: mocks.durationsFilled } }),
    markDurationsFilled: async () => {
      mocks.durationsFilled = true;
    },
  },
}));

const { backfillDurations, storedFlightDuration } =
  await import('./backfill-durations');

type StoredFlight = Parameters<typeof storedFlightDuration>[0];

const flight = (fields: object = {}) =>
  ({
    departure: '2024-03-05T07:00:00.000Z',
    arrival: '2024-03-05T09:00:00.000Z',
    from: { id: 1, lat: 55.6179, lon: 12.656 },
    to: { id: 2, lat: 51.4706, lon: -0.4619 },
    ...fields,
  }) as StoredFlight;

describe('the duration filled in for a stored flight', () => {
  it('is the time between departure and arrival', () => {
    expect(storedFlightDuration(flight())).toBe(7200);
    expect(storedFlightDuration(flight({ from: null }))).toBe(7200);
  });

  it('reads times stored with an offset', () => {
    expect(
      storedFlightDuration(flight({ arrival: '2024-03-05T10:00:00+01:00' })),
    ).toBe(7200);
  });

  it('is estimated from the distance without both times', () => {
    const estimate = storedFlightDuration(flight({ arrival: null }));
    expect(estimate).toBeGreaterThan(5400);
    expect(estimate).toBeLessThan(7200);
  });

  it.each([
    ['an arrival before the departure', { arrival: '2024-03-04T09:00:00Z' }],
    ['an arrival a day late', { arrival: '2024-03-06T09:00:00Z' }],
    ['the same departure and arrival', { arrival: '2024-03-05T07:00:00Z' }],
    ['an unreadable time', { arrival: 'unknown' }],
    ['no arrival at the same airport', { arrival: null, to: flight().from }],
    ['no arrival and no airport', { arrival: null, to: null }],
  ])('is left out for %s', (_, fields) => {
    expect(storedFlightDuration(flight(fields))).toBeNull();
  });
});

describe('backfilling durations', () => {
  const durations = () => mocks.flights.map(({ duration }) => duration);

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    mocks.durationsFilled = false;
    mocks.flights = [
      { ...flight(), id: 1, duration: null },
      { ...flight(), id: 2, duration: 1234 },
      { ...flight({ arrival: null, to: null }), id: 3, duration: null },
      { ...flight(), id: 4, duration: null },
    ];
    mocks.beforeWrite.mockReset();
  });

  it('fills the empty ones it can work out, and only once', async () => {
    await backfillDurations();
    expect(durations()).toEqual([7200, 1234, null, 7200]);

    mocks.flights[0]!.duration = null;
    await backfillDurations();
    expect(durations()).toEqual([null, 1234, null, 7200]);
  });

  it('keeps a duration saved while it runs', async () => {
    mocks.beforeWrite.mockImplementationOnce(() => {
      mocks.flights[0]!.duration = 5000;
    });
    await backfillDurations();
    expect(durations()).toEqual([5000, 1234, null, 7200]);
  });

  it('goes on after an interrupted run', async () => {
    mocks.beforeWrite
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw new Error('connection lost');
      });
    await expect(backfillDurations()).rejects.toThrow('connection lost');
    expect(durations()).toEqual([7200, 1234, null, null]);

    await backfillDurations();
    expect(durations()).toEqual([7200, 1234, null, 7200]);
  });
});
