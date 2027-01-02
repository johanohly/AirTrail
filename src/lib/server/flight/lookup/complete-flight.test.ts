import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildMergePlan,
  FORM_DATE_FORMAT,
  isConflict,
} from '#lib/components/modals/flight-form/merge-fields.ts';
import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';
import { getFetchedSources } from '#lib/flight/lookup/fetched-times.ts';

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
    departureRunway: null,
    arrivalRunway: null,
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
  departureRunway: '22R',
  arrivalRunway: '4L',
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
      departureRunway: '22R',
      arrivalRunway: '4L',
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
      'departureRunway',
      'arrivalRunway',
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
        aircraft: {
          id: 21,
          name: 'Airbus A330-200',
          icao: 'A332',
          sourceId: null,
        },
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
    const again = planFlightCompletion(filled, result(), NOW);
    expect(again).toMatchObject({ values: {}, changed: [] });
    for (const entry of Object.values(again.report))
      expect(entry?.action).toBe('unchanged');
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

  it('files a flight without an actual departure under the scheduled one', () => {
    const scheduleOnly = result({ departure: null, arrival: null });
    const plan = (overrides: Partial<LookupTarget>) =>
      planFlightCompletion(stored(overrides), scheduleOnly, NOW).values;
    expect(plan({ date: '2026-06-02' }).date).toBe('2026-06-01');
    expect(plan({ date: '2026-06-01' }).date).toBeUndefined();
    expect(
      plan({ date: '2026-06-02', departure: '2026-06-01T23:10:00.000Z' }).date,
    ).toBeUndefined();
  });

  it('keeps the duration when the lookup only has one actual time', () => {
    const { values } = planFlightCompletion(
      stored(),
      result({ departure: null }),
      NOW,
    );
    expect(values.arrival).toBe('2026-06-01T19:52:00.000Z');
    expect(values.departure).toBeUndefined();
    expect(values.duration).toBeUndefined();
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

describe('planFlightCompletion report', () => {
  it('reports filled fields with the value written', () => {
    const { report } = planFlightCompletion(stored(), result(), NOW);
    expect(report.departureGate).toEqual({
      current: null,
      proposed: 'C33',
      action: 'filled',
    });
    expect(report.aircraft).toEqual({
      current: null,
      proposed: 'Airbus A330-300',
      action: 'filled',
    });
    expect(report.takeoffActual).toEqual({
      current: null,
      proposed: '2026-06-01T11:35:00.000Z',
      action: 'filled',
    });
  });

  it('keeps and reports a stored value that differs', () => {
    const { values, changed, report } = planFlightCompletion(
      stored({
        departureGate: 'C35',
        landingActual: '2026-06-01T19:30:00.000Z',
      }),
      result(),
      NOW,
    );
    expect(values).not.toHaveProperty('departureGate');
    expect(values).not.toHaveProperty('landingActual');
    expect(changed).not.toContain('departureGate');
    expect(report.departureGate).toEqual({
      current: 'C35',
      proposed: 'C33',
      action: 'kept',
    });
    expect(report.landingActual).toEqual({
      current: '2026-06-01T19:30:00.000Z',
      proposed: '2026-06-01T19:44:00.000Z',
      action: 'kept',
    });
  });

  it('treats the same minute and surrounding spaces as unchanged', () => {
    const { report } = planFlightCompletion(
      stored({
        takeoffActual: '2026-06-01T11:35:30.000Z',
        departureGate: ' C33 ',
      }),
      result(),
      NOW,
    );
    expect(report.takeoffActual?.action).toBe('unchanged');
    expect(report.departureGate?.action).toBe('unchanged');
  });

  it('keeps a stored runway the lookup disagrees with', () => {
    const { values, report } = planFlightCompletion(
      stored({ departureRunway: '22L' }),
      result(),
      NOW,
    );
    expect(values).not.toHaveProperty('departureRunway');
    expect(values.arrivalRunway).toBe('4L');
    expect(report.departureRunway?.action).toBe('kept');
    expect(report.arrivalRunway?.action).toBe('filled');
  });

  it('overwrites only the listed fields that differ', () => {
    const { values, changed, report } = planFlightCompletion(
      stored({
        departureGate: 'C35',
        arrivalGate: '9',
        aircraft: { ...a330, id: 21, name: 'Airbus A330-200' },
      }),
      result(),
      NOW,
      ['departureGate', 'aircraft', 'arrivalTerminal'],
    );
    expect(values.departureGate).toBe('C33');
    expect(values.aircraftId).toBe(a330.id);
    expect(values).not.toHaveProperty('arrivalGate');
    expect(changed).toEqual(
      expect.arrayContaining(['departureGate', 'aircraft']),
    );
    expect(report.departureGate?.action).toBe('overwritten');
    expect(report.aircraft).toEqual({
      current: 'Airbus A330-200',
      proposed: 'Airbus A330-300',
      action: 'overwritten',
    });
    expect(report.arrivalGate?.action).toBe('kept');
    // Listed but empty: filled, as without `overwrite`.
    expect(report.arrivalTerminal?.action).toBe('filled');
  });

  it('moves the date and recomputes the duration for an overwritten departure', () => {
    const { values, changed } = planFlightCompletion(
      stored({
        date: '2026-05-31',
        departure: '2026-05-31T11:21:00.000Z',
        arrival: '2026-06-01T19:52:00.000Z',
      }),
      result(),
      NOW,
      ['departure'],
    );
    expect(values.departure).toBe('2026-06-01T11:21:00.000Z');
    expect(values.date).toBe('2026-06-01');
    expect(values.duration).toBe(8 * 3600 + 31 * 60);
    expect(changed).toEqual(
      expect.arrayContaining(['departure', 'date', 'duration']),
    );
  });

  it('skips a time that would come before the stored departure', () => {
    const { report } = planFlightCompletion(
      stored({ departure: '2026-06-01T21:00:00.000Z' }),
      result(),
      NOW,
    );
    expect(report.departure?.action).toBe('kept');
    expect(report.arrival).toMatchObject({
      action: 'skipped',
      reason: 'order',
      proposed: '2026-06-01T19:52:00.000Z',
    });
  });

  it('reports a different stored airline as kept, and never replaces it', () => {
    const { values, report } = planFlightCompletion(
      stored({ airline: norse }),
      result(),
      NOW,
    );
    expect(values).not.toHaveProperty('airlineId');
    expect(report.airline).toEqual({
      current: 'Norse',
      proposed: 'SAS',
      action: 'kept',
    });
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

describe('planFlightCompletion and the flight form', () => {
  const TIME_KEYS = [
    'departure',
    'arrival',
    'departureScheduled',
    'arrivalScheduled',
    'takeoffActual',
    'landingActual',
  ] as const;

  // The stored flight as the edit form shows it: local dates and times.
  const toForm = (flight: LookupTarget) => {
    const form: Record<string, unknown> = { ...flight };
    for (const key of TIME_KEYS) {
      const tz = (
        key.startsWith('dep') || key === 'takeoffActual'
          ? flight.from
          : flight.to
      ).tz;
      const value = flight[key];
      const local = value ? new TZDate(value, tz) : null;
      form[key] = local && format(local, FORM_DATE_FORMAT);
      form[`${key}Time`] = local && format(local, 'HH:mm');
    }
    return form as unknown as Parameters<typeof buildMergePlan>[0]['current'];
  };

  it('finds the same conflicts, matches and out-of-order times', () => {
    const flight = stored({
      airline: norse,
      aircraft: { ...a330, id: 21, name: 'Airbus A330-200' },
      departureGate: 'C30',
      arrivalGate: ' 7 ',
      departure: '2026-06-01T21:00:00.000Z',
      takeoffActual: '2026-06-01T11:35:00.000Z',
    });
    const lookup = result({
      takeoffActual: new TZDate('2026-06-01T11:35:40Z', cph.tz),
    });

    const { report } = planFlightCompletion(flight, lookup, NOW);
    const { states } = buildMergePlan({
      current: toForm(flight),
      result: lookup as never,
      aircraft: lookup.aircraft as never,
      sources: getFetchedSources(lookup, false),
      formatTime: (date) => format(date, 'HH:mm'),
    });

    const formAction = (key: string) => {
      const state = states.find((s) => s.key === key)!;
      if (!state.fetchedPresent) return 'none';
      if (isConflict(state)) return 'kept';
      return state.equal ? 'unchanged' : 'filled';
    };
    const serverAction = (key: string) => {
      const action = report[key as keyof typeof report]?.action;
      return !action || action === 'skipped' ? 'none' : action;
    };
    const keys = Object.keys(report);
    expect(keys.map(formAction)).toEqual(keys.map(serverAction));
    // The cases above are all covered.
    expect(report.departure?.action).toBe('kept');
    expect(report.arrival).toMatchObject({
      action: 'skipped',
      reason: 'order',
    });
    expect(report.takeoffActual?.action).toBe('unchanged');
    expect(report.arrivalGate?.action).toBe('unchanged');
    expect(report.airline?.action).toBe('kept');
    expect(report.aircraft?.action).toBe('kept');
    expect(report.departureTerminal?.action).toBe('filled');
  });
});
