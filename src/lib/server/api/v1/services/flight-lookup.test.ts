import { TZDate } from '@date-fns/tz';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Airport, Flight } from '#lib/db/types.ts';
import type { ApiPrincipal } from '../principal';

const mocks = vi.hoisted(() => ({
  flight: null as unknown,
  track: undefined as unknown,
  match: vi.fn(),
  writes: [] as Record<string, unknown>[],
  isPublicDemo: vi.fn(() => false),
  requireFlightScope: vi.fn(async () => 'own'),
}));

/*
 * A query chain that records what an update sets, so the tests can tell what
 * was written without a database.
 */
vi.mock('#lib/db/index.ts', () => {
  const chain = (): object =>
    new Proxy(() => {}, {
      get: (_, key) => {
        if (key === 'then') return undefined;
        if (key === 'set')
          return (values: Record<string, unknown>) => {
            mocks.writes.push(values);
            return chain();
          };
        if (key === 'execute') return async () => undefined;
        if (key === 'executeTakeFirst')
          return async () => ({ track: mocks.track });
        return () => chain();
      },
    });
  return {
    db: {
      transaction: () => ({
        execute: (run: (trx: object) => unknown) => run(chain()),
      }),
    },
  };
});
vi.mock('#lib/db/queries.ts', () => ({
  getFlightPrimitive: async () => mocks.flight,
}));
vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: mocks.isPublicDemo,
}));
vi.mock('../access', () => ({
  requireFlightScope: mocks.requireFlightScope,
}));
vi.mock('./flights', () => ({
  flightDto: async (id: number) => ({ id }),
}));
vi.mock(
  '#lib/server/flight/lookup/complete-flight.ts',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('#lib/server/flight/lookup/complete-flight.ts')
    >()),
    findStoredFlightMatch: mocks.match,
  }),
);

const { lookupFlightDetails } = await import('./flight-lookup');
const { FlightLookupError } =
  await import('#lib/server/flight/lookup/errors.ts');

const principal = { user: { id: 'me' } } as unknown as ApiPrincipal;

const airport = (id: number, icao: string, tz: string) =>
  ({ id, icao, iata: null, tz, lat: id, lon: id }) as Airport;
const cph = airport(1, 'EKCH', 'Europe/Copenhagen');
const jfk = airport(2, 'KJFK', 'America/New_York');

const flight = (overrides: Partial<Flight> = {}) =>
  ({
    id: 7,
    date: '2026-06-01',
    datePrecision: 'day',
    departure: null,
    arrival: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffActual: null,
    landingActual: null,
    duration: null,
    departureTerminal: null,
    departureGate: null,
    arrivalTerminal: null,
    arrivalGate: null,
    departureRunway: null,
    arrivalRunway: null,
    flightNumber: 'SK909',
    aircraftReg: null,
    from: cph,
    to: jfk,
    aircraft: null,
    airline: null,
    ...overrides,
  }) as Flight;

const result = {
  from: cph,
  to: jfk,
  departure: new TZDate('2026-06-01T11:21:00Z', cph.tz),
  arrival: new TZDate('2026-06-01T19:52:00Z', jfk.tz),
  departureGate: 'C33',
};

beforeEach(() => {
  mocks.flight = flight();
  mocks.track = undefined;
  mocks.writes = [];
  mocks.match.mockReset().mockResolvedValue({ kind: 'match', result });
  mocks.isPublicDemo.mockReset().mockReturnValue(false);
  mocks.requireFlightScope.mockClear();
});

describe('lookupFlightDetails', () => {
  it('writes the filled fields and returns them with the flight', async () => {
    const response = await lookupFlightDetails(principal, 7);
    expect(response).toMatchObject({
      data: {
        flight: { id: 7 },
        changed: ['departureGate', 'departure', 'arrival', 'duration'],
      },
      fill: {
        departureGate: { current: null, proposed: 'C33', action: 'filled' },
      },
    });
    expect(mocks.writes).toEqual([
      {
        departureGate: 'C33',
        departure: '2026-06-01T11:21:00.000Z',
        arrival: '2026-06-01T19:52:00.000Z',
        duration: 8 * 3600 + 31 * 60,
      },
    ]);
  });

  it('writes nothing and returns an empty list when nothing is missing', async () => {
    mocks.flight = flight({
      departure: '2026-06-01T11:20:00.000Z',
      arrival: '2026-06-01T19:50:00.000Z',
      departureGate: 'C30',
    });
    const response = await lookupFlightDetails(principal, 7);
    expect(response.data.changed).toEqual([]);
    expect(mocks.writes).toEqual([]);
    expect(response.fill.departureGate).toEqual({
      current: 'C30',
      proposed: 'C33',
      action: 'kept',
    });
  });

  it("uses the track's times instead of the lookup's", async () => {
    // Leaves the gate at 11:15 and reaches it at 19:57.
    const at = (time: string) => Date.parse(`2026-06-01T${time}Z`) / 1000;
    const near = ({ lat, lon }: { lat: number; lon: number }, north = 0) => [
      lon,
      lat + north,
    ];
    mocks.track = {
      coordinates: [
        [...near(cph), 0],
        [...near(cph, 0.001), 0],
        [...near(cph, 0.03), 100],
        [...near(jfk, 0.03), 100],
        [...near(jfk, 0.001), 0],
        [...near(jfk), 0],
      ],
      times: [
        at('11:14:00'),
        at('11:15:00'),
        at('11:30:00'),
        at('19:45:00'),
        at('19:56:00'),
        at('19:57:00'),
      ],
    };
    // The departure is the track's already, and there is no arrival yet.
    mocks.flight = flight({ departure: '2026-06-01T11:15:00.000Z' });
    const { fill } = await lookupFlightDetails(principal, 7);
    expect(fill.departure?.action).toBe('unchanged');
    expect(fill.arrival).toMatchObject({
      action: 'filled',
      proposed: '2026-06-01T19:57:00.000Z',
    });

    // This one isn't the track's, so the lookup's is worth asking about.
    mocks.flight = flight({ departure: '2026-06-01T11:00:00.000Z' });
    const typed = await lookupFlightDetails(principal, 7);
    expect(typed.fill.departure).toMatchObject({
      action: 'kept',
      proposed: '2026-06-01T11:21:00.000Z',
    });
  });

  it('overwrites the fields it is asked to', async () => {
    mocks.flight = flight({ departureGate: 'C30' });
    const response = await lookupFlightDetails(principal, 7, {
      overwrite: ['departureGate'],
    });
    expect(response.data.changed).toContain('departureGate');
    expect(response.fill.departureGate?.action).toBe('overwritten');
    expect(mocks.writes).toEqual([
      expect.objectContaining({ departureGate: 'C33' }),
    ]);
  });

  it('answers 409 and writes nothing when several flights match', async () => {
    mocks.match.mockResolvedValue({ kind: 'ambiguous', count: 2 });
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'conflict',
      status: 409,
    });
    expect(mocks.writes).toEqual([]);
  });

  it('answers 404 when no flight matches', async () => {
    mocks.match.mockResolvedValue({ kind: 'none' });
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    });
  });

  it('answers 422 for a date the lookup cannot search', async () => {
    mocks.match.mockRejectedValue(
      new FlightLookupError(
        'invalid_date',
        'Date must be within 365 days of today',
      ),
    );
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'validation_failed',
      message: 'Date must be within 365 days of today',
    });
  });

  it('refuses a flight without a flight number before looking it up', async () => {
    mocks.flight = flight({ flightNumber: null });
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'validation_failed',
    });
    expect(mocks.match).not.toHaveBeenCalled();
  });

  it('checks the update scope before looking anything up', async () => {
    mocks.requireFlightScope.mockRejectedValueOnce(new Error('denied'));
    await expect(lookupFlightDetails(principal, 7)).rejects.toThrow('denied');
    expect(mocks.requireFlightScope).toHaveBeenCalledWith(
      principal,
      'update',
      7,
    );
    expect(mocks.match).not.toHaveBeenCalled();
  });

  it('does not look flights up in the public demo', async () => {
    mocks.isPublicDemo.mockReturnValue(true);
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(mocks.match).not.toHaveBeenCalled();
  });

  it('answers 409 when the flight changed during the lookup', async () => {
    mocks.match.mockImplementation(async () => {
      mocks.flight = flight({ flightNumber: 'SK911' });
      return { kind: 'match', result };
    });
    await expect(lookupFlightDetails(principal, 7)).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(mocks.writes).toEqual([]);
  });
});
