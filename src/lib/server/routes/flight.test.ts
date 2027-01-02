import { TZDate } from '@date-fns/tz';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ImportBusyError } from '#lib/server/flight/import-lock.ts';
import { FlightLookupError } from '#lib/server/flight/lookup/errors.ts';
import { CustomFieldValidationError } from '#lib/server/utils/custom-fields.ts';

const mocks = vi.hoisted(() => ({
  isPublicDemo: vi.fn(() => false),
  getConfig: vi.fn(),
  getFlightRoute: vi.fn(),
  getAircraftFromReg: vi.fn(),
  getFlighteraFlightRoute: vi.fn(),
  getFlighteraAircraftFromReg: vi.fn(),
  getAdsbdbFlightRoute: vi.fn(),
  createManyFlights: vi.fn(),
  planImport: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: mocks.isPublicDemo,
}));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: mocks.getConfig },
}));
vi.mock('#lib/server/flight/lookup/aerodatabox.ts', () => ({
  getFlightRoute: mocks.getFlightRoute,
  getAircraftFromReg: mocks.getAircraftFromReg,
}));
vi.mock('#lib/server/flight/lookup/flightera.ts', () => ({
  getFlightRoute: mocks.getFlighteraFlightRoute,
  getAircraftFromReg: mocks.getFlighteraAircraftFromReg,
}));
vi.mock('#lib/server/flight/lookup/adsbdb.ts', () => ({
  getFlightRoute: mocks.getAdsbdbFlightRoute,
}));

vi.mock('#lib/server/flight/import-flights.ts', async (original) => ({
  ...(await original<object>()),
  createManyFlights: mocks.createManyFlights,
}));

vi.mock('#lib/server/flight/plan-import.ts', () => ({
  planImport: mocks.planImport,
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
  mocks.getConfig.mockReset().mockResolvedValue({
    integrations: { aeroDataBoxKey: 'key' },
  });
  mocks.getFlightRoute.mockReset().mockResolvedValue([]);
  mocks.getAircraftFromReg.mockReset().mockResolvedValue(null);
  mocks.getFlighteraFlightRoute.mockReset().mockResolvedValue([]);
  mocks.getFlighteraAircraftFromReg.mockReset().mockResolvedValue(null);
  mocks.getAdsbdbFlightRoute.mockReset().mockResolvedValue([]);
  mocks.createManyFlights.mockReset().mockResolvedValue([]);
  mocks.planImport
    .mockReset()
    .mockImplementation(async (_: object, flights: object[]) => ({
      created: flights,
      matched: [],
      outcomes: flights.map(() => 'new'),
    }));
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
    expect(mocks.getFlighteraAircraftFromReg).not.toHaveBeenCalled();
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

  it('looks up an aircraft registration with the selected provider', async () => {
    await caller.lookupAircraftByReg('OY-KBO');
    expect(mocks.getAircraftFromReg).toHaveBeenCalledWith('OY-KBO');
    expect(mocks.getFlighteraAircraftFromReg).not.toHaveBeenCalled();
  });

  it('looks up an aircraft registration with Flightera when it is selected', async () => {
    const aircraft = { id: 11, icao: 'A20N' };
    mocks.getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'flightera',
      },
    });
    mocks.getFlighteraAircraftFromReg.mockResolvedValue(aircraft);

    await expect(caller.lookupAircraftByReg('D-AINH')).resolves.toBe(aircraft);
    expect(mocks.getFlighteraAircraftFromReg).toHaveBeenCalledWith('D-AINH');
    expect(mocks.getAircraftFromReg).not.toHaveBeenCalled();
  });
});

describe('flight lookup errors', () => {
  it.each([
    ['not_found', 'NOT_FOUND', 'No matching flights found'],
    [
      'invalid_date',
      'BAD_REQUEST',
      'Flightera has no data for this date on your plan',
    ],
    [
      'provider_error',
      'BAD_REQUEST',
      'The Flightera API credits for this period are used up',
    ],
  ] as const)('maps %s to %s', async (kind, code, message) => {
    mocks.getFlightRoute.mockRejectedValue(
      new FlightLookupError(kind, message),
    );

    await expect(caller.lookup({ flightNumber: 'SK1' })).rejects.toMatchObject({
      code,
      message,
    });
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

  it('passes custom fields on with the flight and the passenger', async () => {
    await importFlight({
      customFields: { night: 93 },
      passengers: [{ ...passenger, customFields: { pic: 'Self' } }],
    });
    expect(stored()).toMatchObject({
      customFields: { night: 93 },
      passengers: [{ customFields: { pic: 'Self' } }],
    });
  });

  it.each([
    ['a guest twice', { code: '23505' }, 'The same person is on it twice'],
    ['an airport that is gone', { code: '23503' }, 'is gone'],
    ['a number too large', { code: '22003' }, "can't be stored"],
  ])(
    'blames the flight when the database refuses %s',
    async (_, error, message) => {
      mocks.createManyFlights.mockRejectedValue(
        Object.assign(new Error('database'), error),
      );
      await expect(importFlight({})).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        message: expect.stringContaining(message),
      });
    },
  );

  it.each([
    ['is down', Object.assign(new Error('gone'), { code: '57P01' })],
    ['cannot be reached', Object.assign(new Error(), { code: 'ECONNREFUSED' })],
    ['has a deadlock', Object.assign(new Error(), { code: '40P01' })],
  ])('blames no flight when the database %s', async (_, error) => {
    mocks.createManyFlights.mockRejectedValue(error);
    await expect(importFlight({})).rejects.toMatchObject({
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  it('asks to wait while another import of the user is running', async () => {
    mocks.createManyFlights.mockRejectedValue(new ImportBusyError());
    await expect(importFlight({})).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('says which custom field was refused', async () => {
    const message = 'Custom field "Night" must be a duration like 1:33';
    mocks.createManyFlights.mockRejectedValue(
      new CustomFieldValidationError(message),
    );
    await expect(importFlight({})).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message,
    });
  });

  it.each([
    ['a date that is not a date', { date: 'yesterday' }],
    ['a time without a timezone', { departure: '2025-06-15 10:00' }],
    ['an airport without an id', { from: { name: 'Heathrow' } }],
    ['a flight without an airport', { to: null }],
    ['no passengers', { passengers: [] }],
    ['an unknown seat', { passengers: [{ ...passenger, seat: 'roof' }] }],
    ['an arrival before the departure', { arrival: '2025-06-15T09:00:00Z' }],
  ])('refuses %s, and so does the check', async (_, values) => {
    await expect(importFlight(values)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(mocks.createManyFlights).not.toHaveBeenCalled();

    const checks = await caller.checkMany({
      flights: [{ ...flight, ...values }, flight],
      dedupe: true,
      mode: 'personal',
    });
    expect(checks).toEqual([
      { outcome: 'refused', problem: expect.any(String) },
      { outcome: 'new' },
    ]);
    expect(mocks.planImport.mock.calls[0]![1]).toHaveLength(1);
  });

  it('refuses flights of other users in the check, one by one', async () => {
    const other = { ...flight, passengers: [{ ...passenger, userId: 'x' }] };
    const check = (mode: 'personal' | 'restore') =>
      caller.checkMany({ flights: [other, flight], dedupe: true, mode });
    expect(await check('personal')).toEqual([
      {
        outcome: 'refused',
        problem: 'It assigns another user as a passenger',
      },
      { outcome: 'new' },
    ]);
    await expect(check('restore')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
