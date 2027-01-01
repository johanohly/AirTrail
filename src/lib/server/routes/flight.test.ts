import { TZDate } from '@date-fns/tz';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isPublicDemo: vi.fn(() => false),
  getFlightRoute: vi.fn(),
  getAircraftFromReg: vi.fn(),
  createManyFlights: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: mocks.isPublicDemo,
}));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: async () => ({ integrations: { aeroDataBoxKey: 'key' } }) },
}));
vi.mock('#lib/server/flight/lookup/aerodatabox.ts', () => ({
  getFlightRoute: mocks.getFlightRoute,
  getAircraftFromReg: mocks.getAircraftFromReg,
}));

vi.mock('#lib/server/flight/import-flights.ts', async (original) => ({
  ...(await original<object>()),
  createManyFlights: mocks.createManyFlights,
}));

const { flightRouter } = await import('./flight');

const caller = flightRouter.createCaller({
  session: {},
  user: { id: 'me' },
  authorization: {
    userId: 'me',
    isOwner: false,
    permissions: new Set(['flight.import.own']),
  },
} as never);

beforeEach(() => {
  mocks.isPublicDemo.mockReset().mockReturnValue(false);
  mocks.getFlightRoute.mockReset().mockResolvedValue([]);
  mocks.getAircraftFromReg.mockReset().mockResolvedValue(null);
  mocks.createManyFlights.mockReset().mockResolvedValue({});
});

describe('flight lookups in the public demo', () => {
  beforeEach(() => {
    mocks.isPublicDemo.mockReturnValue(true);
  });

  it('does not look up a flight number', async () => {
    expect(await caller.lookup({ flightNumber: 'SK1' })).toEqual([]);
    expect(mocks.getFlightRoute).not.toHaveBeenCalled();
  });

  it('does not look up an aircraft registration', async () => {
    expect(await caller.lookupAircraftByReg('OY-KBO')).toBeNull();
    expect(mocks.getAircraftFromReg).not.toHaveBeenCalled();
  });
});

describe('flight lookups outside the demo', () => {
  it('looks up a flight number', async () => {
    await caller.lookup({ flightNumber: 'SK1' });
    expect(mocks.getFlightRoute).toHaveBeenCalledOnce();
  });

  it('keeps the timezone of a result with only scheduled times', async () => {
    mocks.getFlightRoute.mockResolvedValue([
      {
        departure: null,
        arrival: null,
        departureScheduled: new TZDate('2026-11-09T09:30:00Z', 'Asia/Bangkok'),
        arrivalScheduled: new TZDate('2026-11-09T10:45:00Z', 'Asia/Tokyo'),
      },
    ]);
    expect(await caller.lookup({ flightNumber: 'PG154' })).toMatchObject([
      { departureTz: 'Asia/Bangkok', arrivalTz: 'Asia/Tokyo' },
    ]);
  });

  it('looks up an aircraft registration', async () => {
    await caller.lookupAircraftByReg('OY-KBO');
    expect(mocks.getAircraftFromReg).toHaveBeenCalledWith('OY-KBO');
  });
});

describe('importing flights', () => {
  const passenger = {
    userId: 'me',
    guestName: null,
    seat: null,
    seatNumber: null,
    seatClass: null,
    flightReason: null,
  };
  const flight = {
    date: '2025-06-15',
    datePrecision: 'day' as const,
    from: { id: 1, name: 'Heathrow', tz: 'Europe/London' },
    to: { id: 2, name: 'JFK', tz: 'America/New_York' },
    departure: '2025-06-15T10:00:00.000Z',
    arrival: '2025-06-15T18:00:00.000Z',
    aircraft: null,
    airline: { id: 3, name: 'British Airways' },
    passengers: [passenger],
  };
  const importFlight = (values: object) =>
    caller.createMany({ flights: [{ ...flight, ...values }] });
  const stored = () => mocks.createManyFlights.mock.calls[0]![0][0];

  it('stores only the columns of a flight', async () => {
    await importFlight({ id: 1, sortKey: 5, toId: 9, somethingElse: true });

    expect(stored()).toMatchObject({
      from: { id: 1, tz: 'Europe/London' },
      airline: { id: 3 },
      departureRunway: null,
      note: null,
    });
    for (const key of ['id', 'sortKey', 'toId', 'somethingElse'])
      expect(stored()).not.toHaveProperty(key);
  });

  it.each([
    ['a date that is not a date', { date: 'yesterday' }],
    ['a time without a timezone', { departure: '2025-06-15 10:00' }],
    ['an airport without an id', { from: { name: 'Heathrow' } }],
    ['a flight without an airport', { to: null }],
    ['no passengers', { passengers: [] }],
    ['an unknown seat', { passengers: [{ ...passenger, seat: 'roof' }] }],
    ['an arrival before the departure', { arrival: '2025-06-15T09:00:00Z' }],
  ])('refuses %s', async (_, values) => {
    await expect(importFlight(values)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(mocks.createManyFlights).not.toHaveBeenCalled();
  });
});
