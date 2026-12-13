import { TZDate } from '@date-fns/tz';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';

const mocks = vi.hoisted(() => ({
  getFlightRoute: vi.fn(),
  getAircraftFromReg: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/demo/mode.ts', () => ({ isPublicDemo: () => false }));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: async () => ({ integrations: { aeroDataBoxKey: 'key' } }) },
}));
vi.mock('./aerodatabox', () => ({
  getFlightRoute: mocks.getFlightRoute,
  getAircraftFromReg: mocks.getAircraftFromReg,
}));

const { findStoredFlightMatch, planFlightCompletion } =
  await import('./complete-flight');
const { FlightLookupError } = await import('./errors');
type LookupTarget = import('./complete-flight').LookupTarget;
type FlightLookupResultItem = import('./flight-lookup').FlightLookupResultItem;

const airport = (id: number, icao: string, iata: string, tz: string) =>
  ({
    id,
    icao,
    iata,
    tz,
    lat: id,
    lon: id,
    name: icao,
    municipality: null,
    type: 'large_airport',
    continent: 'EU',
    country: 'DK',
    custom: false,
  }) as Airport;

const cph = airport(1, 'EKCH', 'CPH', 'Europe/Copenhagen');
const jfk = airport(2, 'KJFK', 'JFK', 'America/New_York');
const lhr = airport(3, 'EGLL', 'LHR', 'Europe/London');
const sas = { id: 10, name: 'SAS', icao: 'SAS', iata: 'SK' } as Airline;
const norse = { id: 11, name: 'Norse', icao: 'NBT', iata: 'N0' } as Airline;
const a330 = { id: 20, name: 'Airbus A330-300', icao: 'A333' } as Aircraft;

// SK909 CPH 13:15 CEST -> JFK 15:45 EDT on 2026-06-01, which is in the past.
const NOW = Date.parse('2026-06-10T00:00:00Z');
const departureAt = new TZDate('2026-06-01T11:21:00Z', cph.tz);
const arrivalAt = new TZDate('2026-06-01T19:52:00Z', jfk.tz);

const stored = (overrides: Partial<LookupTarget> = {}): LookupTarget =>
  ({
    id: 1,
    date: '2026-06-01',
    datePrecision: 'day',
    departure: null,
    arrival: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
    duration: 30000,
    manualDistance: null,
    sortKey: null,
    departureTerminal: null,
    departureGate: null,
    arrivalTerminal: null,
    arrivalGate: null,
    flightNumber: 'SK909',
    aircraftReg: null,
    note: null,
    from: cph,
    to: jfk,
    aircraft: null,
    airline: null,
    passengers: [],
    trackDistance: null,
    ...overrides,
  }) as LookupTarget;

const result = (
  overrides: Partial<FlightLookupResultItem> = {},
): FlightLookupResultItem => ({
  from: cph,
  to: jfk,
  departure: departureAt,
  arrival: arrivalAt,
  departureScheduled: new TZDate('2026-06-01T11:15:00Z', cph.tz),
  arrivalScheduled: new TZDate('2026-06-01T19:45:00Z', jfk.tz),
  airline: sas,
  aircraft: a330,
  aircraftReg: 'LN-RKH',
  departureTerminal: '3',
  departureGate: 'C33',
  arrivalTerminal: '1',
  arrivalGate: '7',
  takeoffActual: new TZDate('2026-06-01T11:35:00Z', cph.tz),
  landingActual: new TZDate('2026-06-01T19:44:00Z', jfk.tz),
  ...overrides,
});

describe('planFlightCompletion', () => {
  it('fills every empty field the lookup provides, in UTC', () => {
    const { values, changed } = planFlightCompletion(stored(), result(), NOW);
    expect(values).toEqual({
      airlineId: sas.id,
      aircraftId: a330.id,
      aircraftReg: 'LN-RKH',
      departureTerminal: '3',
      departureGate: 'C33',
      arrivalTerminal: '1',
      arrivalGate: '7',
      departure: '2026-06-01T11:21:00.000Z',
      arrival: '2026-06-01T19:52:00.000Z',
      departureScheduled: '2026-06-01T11:15:00.000Z',
      arrivalScheduled: '2026-06-01T19:45:00.000Z',
      takeoffActual: '2026-06-01T11:35:00.000Z',
      landingActual: '2026-06-01T19:44:00.000Z',
      duration: 8 * 3600 + 31 * 60,
    });
    expect(changed).toEqual([
      'airline',
      'aircraft',
      'aircraftReg',
      'departureTerminal',
      'departureGate',
      'arrivalTerminal',
      'arrivalGate',
      'departure',
      'arrival',
      'departureScheduled',
      'arrivalScheduled',
      'takeoffActual',
      'landingActual',
      'duration',
    ]);
  });

  it('keeps fields that already have a value', () => {
    const { values, changed } = planFlightCompletion(
      stored({
        aircraft: { id: 21, name: 'Airbus A330-200', icao: 'A332' },
        aircraftReg: 'LN-RKG',
        departureGate: 'C30',
        departure: '2026-06-01T11:30:00.000Z',
        landingActual: '2026-06-01T19:40:00.000Z',
      }),
      result(),
      NOW,
    );
    expect(values).not.toHaveProperty('aircraftId');
    expect(values).not.toHaveProperty('aircraftReg');
    expect(values).not.toHaveProperty('departureGate');
    expect(values).not.toHaveProperty('departure');
    expect(values).not.toHaveProperty('landingActual');
    expect(values.arrival).toBe('2026-06-01T19:52:00.000Z');
    expect(changed).toContain('departureTerminal');
    expect(changed).not.toContain('departureGate');
  });

  it('treats a blank text field as empty', () => {
    const { values } = planFlightCompletion(
      stored({ departureGate: '  ' }),
      result(),
      NOW,
    );
    expect(values.departureGate).toBe('C33');
  });

  it('never touches the route, flight number or an existing airline', () => {
    const { values, changed } = planFlightCompletion(
      stored({ airline: norse }),
      result({ from: lhr, to: cph }),
      NOW,
    );
    for (const key of [
      'from',
      'to',
      'fromId',
      'toId',
      'flightNumber',
      'airlineId',
    ])
      expect(values).not.toHaveProperty(key);
    expect(changed).not.toContain('airline');
  });

  it('returns an empty list when there is nothing to add', () => {
    const complete = planFlightCompletion(stored(), result(), NOW);
    const filled = stored({
      ...complete.values,
      airline: sas,
      aircraft: a330,
    });
    expect(planFlightCompletion(filled, result(), NOW)).toEqual({
      values: {},
      changed: [],
    });
  });

  it('gives a future flight scheduled times but no actual times', () => {
    const { values } = planFlightCompletion(
      stored(),
      result({
        departureScheduled: null,
        arrivalScheduled: null,
        takeoffActual: null,
        landingActual: null,
      }),
      Date.parse('2026-05-01T00:00:00Z'),
    );
    expect(values).not.toHaveProperty('departure');
    expect(values).not.toHaveProperty('arrival');
    expect(values.departureScheduled).toBe('2026-06-01T11:21:00.000Z');
    expect(values.arrivalScheduled).toBe('2026-06-01T19:52:00.000Z');
    expect(values).not.toHaveProperty('duration');
  });

  it('stores times to the minute, as the form does', () => {
    const { values } = planFlightCompletion(
      stored(),
      result({ takeoffActual: new TZDate('2026-06-01T11:35:42Z', cph.tz) }),
      NOW,
    );
    expect(values.takeoffActual).toBe('2026-06-01T11:35:00.000Z');
  });

  it('files the flight under the local day of a departure delayed past midnight', () => {
    // CI22 from Taipei: scheduled 23:35 on Nov 14, left at 00:22 on Nov 15.
    const tpe = airport(4, 'RCTP', 'TPE', 'Asia/Taipei');
    const { values, changed } = planFlightCompletion(
      stored({ from: tpe, to: jfk, date: '2026-11-14' }),
      result({
        from: tpe,
        departure: new TZDate('2026-11-14T16:22:00Z', tpe.tz),
        arrival: new TZDate('2026-11-15T07:10:00Z', jfk.tz),
        departureScheduled: new TZDate('2026-11-14T15:35:00Z', tpe.tz),
        arrivalScheduled: null,
      }),
      Date.parse('2026-11-20T00:00:00Z'),
    );
    expect(values.date).toBe('2026-11-15');
    expect(changed).toContain('date');
  });

  it('leaves out an arrival that would come before the stored departure', () => {
    const { values } = planFlightCompletion(
      stored({ departure: '2026-06-01T21:00:00.000Z' }),
      result(),
      NOW,
    );
    expect(values).not.toHaveProperty('arrival');
    expect(values).not.toHaveProperty('duration');
  });
});

describe('findStoredFlightMatch', () => {
  beforeEach(() => {
    mocks.getFlightRoute.mockReset();
    mocks.getAircraftFromReg.mockReset().mockResolvedValue(null);
  });

  it('looks the flight up by its number and scheduled date', async () => {
    mocks.getFlightRoute.mockResolvedValue([result()]);
    // Scheduled 23:50 on June 1 in Copenhagen, left at 00:30 on June 2.
    await findStoredFlightMatch(
      stored({
        date: '2026-06-02',
        departure: '2026-06-01T22:30:00.000Z',
        departureScheduled: '2026-06-01T21:50:00.000Z',
      }),
    );
    const [flightNumber, options] = mocks.getFlightRoute.mock.calls[0]!;
    expect(flightNumber).toBe('SK909');
    expect(options.date.getDate()).toBe(1);
  });

  it('only counts results on the flight route', async () => {
    const onRoute = result();
    mocks.getFlightRoute.mockResolvedValue([
      result({ from: lhr, to: cph }),
      onRoute,
    ]);
    expect(await findStoredFlightMatch(stored())).toEqual({
      kind: 'match',
      result: onRoute,
    });
  });

  it('finds nothing when no result is on the route', async () => {
    mocks.getFlightRoute.mockResolvedValue([result({ from: lhr, to: cph })]);
    expect(await findStoredFlightMatch(stored())).toEqual({ kind: 'none' });
  });

  it('finds nothing when the provider has no flight', async () => {
    mocks.getFlightRoute.mockRejectedValue(
      new FlightLookupError('not_found', 'No matching flights found'),
    );
    expect(await findStoredFlightMatch(stored())).toEqual({ kind: 'none' });
  });

  it('reports several results on the route as ambiguous', async () => {
    mocks.getFlightRoute.mockResolvedValue([result(), result()]);
    expect(await findStoredFlightMatch(stored())).toEqual({
      kind: 'ambiguous',
      count: 2,
    });
  });

  it('resolves the aircraft from the registration', async () => {
    mocks.getFlightRoute.mockResolvedValue([
      result({ aircraft: null }),
      result({ from: lhr, to: cph, aircraft: null }),
    ]);
    mocks.getAircraftFromReg.mockResolvedValue(a330);
    const match = await findStoredFlightMatch(stored());
    expect(match.kind === 'match' && match.result.aircraft).toBe(a330);
    expect(mocks.getAircraftFromReg).toHaveBeenCalledWith('LN-RKH');
  });

  it('asks for the aircraft of a registration once', async () => {
    mocks.getFlightRoute.mockResolvedValue([result({ aircraft: null })]);
    await findStoredFlightMatch(stored());
    expect(mocks.getAircraftFromReg).toHaveBeenCalledTimes(1);
  });
});
