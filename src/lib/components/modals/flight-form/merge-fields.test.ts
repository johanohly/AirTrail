import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';

import {
  buildMergePlan,
  buildTrackTimesMergePlan,
  preferTrackTimes,
  isConflict,
  isAdded,
  type FormatTime,
  type LookupResultLike,
  type MergeFieldKey,
  type MergeFieldState,
} from './merge-fields';
import { getFetchedSources } from '#lib/flight/lookup/fetched-times.ts';
import { mergeTimeWithDate } from '#lib/utils/datetime/index.ts';
import type { FlightFormData } from '#lib/zod/flight.ts';

const airport = (id: number, icao: string, iata: string, tz = 'UTC') =>
  ({ id, icao, iata, tz, name: `${icao} Airport` }) as FlightFormData['from'];

const airline = (id: number, name: string) =>
  ({ id, name, icao: null, iata: null }) as FlightFormData['airline'];

const aircraft = (id: number, name: string) =>
  ({ id, name, icao: null }) as FlightFormData['aircraft'];

const baseForm = (overrides: Partial<FlightFormData> = {}): FlightFormData =>
  ({
    from: null,
    to: null,
    airline: null,
    aircraft: null,
    aircraftReg: null,
    departure: null,
    departureTime: null,
    arrival: null,
    arrivalTime: null,
    departureScheduled: null,
    departureScheduledTime: null,
    arrivalScheduled: null,
    arrivalScheduledTime: null,
    departureTerminal: null,
    departureGate: null,
    arrivalTerminal: null,
    arrivalGate: null,
    departureRunway: null,
    arrivalRunway: null,
    ...overrides,
  }) as FlightFormData;

const baseResult = (
  overrides: Partial<LookupResultLike> = {},
): LookupResultLike => ({
  from: airport(2, 'EGLL', 'LHR'),
  to: airport(3, 'KJFK', 'JFK'),
  airline: null,
  aircraftReg: null,
  departure: null,
  arrival: null,
  departureScheduled: null,
  arrivalScheduled: null,
  departureTerminal: null,
  departureGate: null,
  arrivalTerminal: null,
  arrivalGate: null,
  departureRunway: null,
  arrivalRunway: null,
  ...overrides,
});

const formatTime: FormatTime = (date) => format(date, 'HH:mm');

const build = (current: FlightFormData, result: LookupResultLike) =>
  buildMergePlan({
    current,
    result,
    aircraft: null,
    sources: getFetchedSources(result, false),
    formatTime,
  }).states;

const byKey = (states: MergeFieldState[], key: MergeFieldKey) => {
  const state = states.find((s) => s.key === key);
  if (!state) throw new Error(`missing field ${key}`);
  return state;
};

describe('merge field states', () => {
  it('marks a differing both-present field as a conflict', () => {
    const states = build(
      baseForm({ from: airport(1, 'EHAM', 'AMS') }),
      baseResult({ from: airport(2, 'EGLL', 'LHR') }),
    );

    const from = byKey(states, 'from');
    expect(from.currentPresent).toBe(true);
    expect(from.fetchedPresent).toBe(true);
    expect(from.equal).toBe(false);
    expect(isConflict(from)).toBe(true);
    expect(from.currentDisplay).toBe('AMS');
    expect(from.fetchedDisplay).toBe('LHR');
  });

  it('does not flag identical overlapping values as conflicts', () => {
    const same = airport(2, 'EGLL', 'LHR');
    const states = build(baseForm({ from: same }), baseResult({ from: same }));

    const from = byKey(states, 'from');
    expect(from.equal).toBe(true);
    expect(isConflict(from)).toBe(false);
    // Still available to apply (harmless — same value).
    expect(from.fetchedPresent).toBe(true);
  });

  it('never treats an empty fetched value as a conflict or applies it', () => {
    const states = build(
      baseForm({ departureGate: 'A12' }),
      baseResult({ departureGate: null }),
    );

    const gate = byKey(states, 'departureGate');
    expect(gate.currentPresent).toBe(true);
    expect(gate.fetchedPresent).toBe(false);
    expect(isConflict(gate)).toBe(false);
  });

  it('counts only previously empty fields as added', () => {
    const from = airport(1, 'EHAM', 'AMS');
    const states = build(
      baseForm({ from, to: airport(2, 'EGLL', 'LHR') }),
      baseResult({
        from,
        to: airport(3, 'EGKK', 'LGW'),
        aircraftReg: 'PH-BXA',
      }),
    );

    expect(states.filter(isAdded).map((state) => state.key)).toEqual([
      'aircraftReg',
    ]);
  });

  it('applies fetched-only fields without a conflict', () => {
    const states = build(
      baseForm(), // no current departure airport
      baseResult({ from: airport(2, 'EGLL', 'LHR') }),
    );

    const from = byKey(states, 'from');
    expect(from.currentPresent).toBe(false);
    expect(from.fetchedPresent).toBe(true);
    expect(isConflict(from)).toBe(false);
  });

  it('compares datetimes by their date and time parts', () => {
    const dep = new TZDate('2026-01-01T14:30:00Z', 'UTC');
    const arr = new TZDate('2026-01-01T18:00:00Z', 'UTC');

    const current = baseForm({
      departure: '2026-01-01T00:00:00.000Z',
      departureTime: '14:30',
      arrival: '2026-01-01T00:00:00.000Z',
      arrivalTime: '17:00', // differs from fetched 18:00
    });
    const result = baseResult({ departure: dep, arrival: arr });

    const states = buildMergePlan({
      current,
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    }).states;

    expect(isConflict(byKey(states, 'departure'))).toBe(false); // 14:30 == 14:30
    expect(isConflict(byKey(states, 'arrival'))).toBe(true); // 17:00 != 18:00
  });

  it('compares datetime values instead of localized display strings', () => {
    const from = airport(2, 'EGLL', 'LHR', 'Europe/London');
    const to = airport(3, 'KJFK', 'JFK', 'America/New_York');
    const departure = new TZDate('2026-01-01T14:30:00Z', 'Europe/London');
    const arrival = new TZDate('2026-01-01T18:00:00Z', 'America/New_York');
    const states = buildMergePlan({
      current: baseForm({
        from,
        to,
        departure: '2026-01-01T00:00:00.000Z',
        departureTime: '14:30',
        arrival: '2026-01-01T00:00:00.000Z',
        arrivalTime: '13:00',
      }),
      result: baseResult({ from, to, departure, arrival }),
      aircraft: null,
      sources: {
        departure,
        arrival,
        departureScheduled: null,
        arrivalScheduled: null,
        takeoffActual: null,
        landingActual: null,
      },
      formatTime: (date) => format(date, 'h:mm a'),
    }).states;

    const departureState = byKey(states, 'departure');
    expect(departureState.currentDisplay).toBe('2026-01-01 2:30 PM');
    expect(departureState.fetchedDisplay).toBe('2026-01-01 2:30 PM');
    expect(isConflict(departureState)).toBe(false);
    expect(isConflict(byKey(states, 'arrival'))).toBe(false);
  });

  it('compares airline and aircraft by id and name', () => {
    const states = build(
      baseForm({
        airline: airline(1, 'KLM'),
        aircraft: aircraft(1, 'Boeing 737'),
      }),
      baseResult({ airline: airline(2, 'British Airways') }),
    );

    expect(isConflict(byKey(states, 'airline'))).toBe(true);
    // Aircraft only present on the current side -> not a conflict.
    expect(byKey(states, 'aircraft').fetchedPresent).toBe(false);
  });
});

describe('buildMergePlan', () => {
  it('preserves fetched instants when keeping an airport in another timezone', () => {
    const currentFrom = airport(1, 'KJFK', 'JFK', 'America/New_York');
    const fetchedFrom = airport(2, 'EKCH', 'CPH', 'Europe/Copenhagen');
    const to = airport(3, 'KLAX', 'LAX', 'America/Los_Angeles');
    const departure = new TZDate('2026-01-15T15:00:00Z', 'Europe/Copenhagen');
    const arrival = new TZDate('2026-01-15T23:00:00Z', 'America/Los_Angeles');
    const result = baseResult({
      from: fetchedFrom,
      to,
      departure,
      arrival,
    });
    const plan = buildMergePlan({
      current: baseForm({ from: currentFrom, to }),
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    });

    const patch = plan.buildPatch({ from: 'current' });
    expect(patch.departure).toBe('2026-01-15T00:00:00.000Z');
    expect(patch.departureTime).toBe('10:00');
    expect(
      mergeTimeWithDate(
        patch.departure!,
        patch.departureTime!,
        currentFrom!.tz,
      ).getTime(),
    ).toBe(departure.getTime());
  });

  it('preserves current instants when accepting an airport in another timezone', () => {
    const currentFrom = airport(1, 'KJFK', 'JFK', 'America/New_York');
    const fetchedFrom = airport(2, 'EKCH', 'CPH', 'Europe/Copenhagen');
    const to = airport(3, 'KLAX', 'LAX', 'America/Los_Angeles');
    const departure = new TZDate('2026-01-15T16:00:00Z', 'Europe/Copenhagen');
    const arrival = new TZDate('2026-01-15T23:00:00Z', 'America/Los_Angeles');
    const result = baseResult({
      from: fetchedFrom,
      to,
      departure,
      arrival,
    });
    const current = baseForm({
      from: currentFrom,
      to,
      departure: '2026-01-15T00:00:00.000Z',
      departureTime: '10:00',
    });
    const currentInstant = mergeTimeWithDate(
      current.departure!,
      current.departureTime!,
      currentFrom!.tz,
    );
    const plan = buildMergePlan({
      current,
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    });

    const patch = plan.buildPatch({
      from: 'fetched',
      departure: 'current',
    });
    expect(patch.from).toBe(fetchedFrom);
    expect(patch.departure).toBe('2026-01-15T00:00:00.000Z');
    expect(patch.departureTime).toBe('16:00');
    expect(
      mergeTimeWithDate(
        patch.departure!,
        patch.departureTime!,
        fetchedFrom!.tz,
      ).getTime(),
    ).toBe(currentInstant.getTime());
  });

  it('builds patches for every fetched field from the merge descriptors', () => {
    const departure = new TZDate('2026-01-01T14:30:00Z', 'UTC');
    const arrival = new TZDate('2026-01-01T18:00:00Z', 'UTC');
    const departureScheduled = new TZDate('2026-01-01T14:00:00Z', 'UTC');
    const arrivalScheduled = new TZDate('2026-01-01T17:30:00Z', 'UTC');
    const fetchedAircraft = aircraft(4, 'Boeing 737');
    const result = baseResult({
      airline: airline(5, 'British Airways'),
      aircraftReg: 'G-TEST',
      departure,
      arrival,
      departureScheduled,
      arrivalScheduled,
      departureTerminal: '5',
      departureGate: 'A12',
      arrivalTerminal: '8',
      arrivalGate: 'B2',
      departureRunway: '27L',
      arrivalRunway: '09R',
    });
    const plan = buildMergePlan({
      current: baseForm(),
      result,
      aircraft: fetchedAircraft,
      sources: getFetchedSources(result, false),
      formatTime,
    });

    expect(plan.buildPatch({})).toMatchObject({
      from: result.from,
      to: result.to,
      airline: result.airline,
      aircraft: fetchedAircraft,
      aircraftReg: 'G-TEST',
      departure: '2026-01-01T00:00:00.000Z',
      departureTime: '14:30',
      arrival: '2026-01-01T00:00:00.000Z',
      arrivalTime: '18:00',
      departureScheduled: '2026-01-01T00:00:00.000Z',
      departureScheduledTime: '14:00',
      arrivalScheduled: '2026-01-01T00:00:00.000Z',
      arrivalScheduledTime: '17:30',
      departureTerminal: '5',
      departureGate: 'A12',
      arrivalTerminal: '8',
      arrivalGate: 'B2',
      departureRunway: '27L',
      arrivalRunway: '09R',
    });
  });
});

const noTimes = {
  departure: null,
  takeoffActual: null,
  landingActual: null,
  arrival: null,
};

describe('buildTrackTimesMergePlan', () => {
  const hkg = airport(4, 'VHHH', 'HKG', 'Asia/Hong_Kong');
  const lhr = airport(2, 'EGLL', 'LHR', 'Europe/London');
  const takeoff = new TZDate('2026-01-01T14:05:00Z', 'Asia/Hong_Kong');
  const landing = new TZDate('2026-01-02T02:10:00Z', 'Europe/London');
  const plan = (overrides: Partial<FlightFormData> = {}) =>
    buildTrackTimesMergePlan({
      current: baseForm({ from: hkg, to: lhr, ...overrides }),
      detected: { ...noTimes, takeoffActual: takeoff, landingActual: landing },
      formatTime,
    });
  const present = (states: MergeFieldState[]) =>
    states.filter((state) => state.fetchedPresent).map((state) => state.key);

  it('does not offer a landing before the stored takeoff', () => {
    const { states, buildPatch } = plan({
      takeoffActual: '2026-01-02T00:00:00.000Z',
      takeoffActualTime: '12:00',
    });
    // Stored takeoff 04:00Z the next day is after the detected landing.
    expect(present(states)).toEqual(['takeoffActual']);
    expect(buildPatch({ takeoffActual: 'current' })).not.toHaveProperty(
      'landingActual',
    );
    // Taking the track's takeoff as well puts them back in order.
    expect(buildPatch({ takeoffActual: 'fetched' })).toMatchObject({
      takeoffActualTime: '22:05',
      landingActualTime: '02:10',
    });
  });

  it('treats a detected time with seconds as the same minute', () => {
    const { states } = buildTrackTimesMergePlan({
      current: baseForm({
        from: hkg,
        to: lhr,
        takeoffActual: '2026-01-01T00:00:00.000Z',
        takeoffActualTime: '22:05',
      }),
      detected: {
        ...noTimes,
        takeoffActual: new TZDate('2026-01-01T14:05:42Z', 'Asia/Hong_Kong'),
        landingActual: null,
      },
      formatTime,
    });
    expect(states.find((s) => s.key === 'takeoffActual')?.equal).toBe(true);
  });

  it('only offers takeoff and landing', () => {
    const { states } = plan({ airline: airline(1, 'Cathay') });
    expect(present(states)).toEqual(['takeoffActual', 'landingActual']);
    expect(states.some(isConflict)).toBe(false);
  });

  it('fills empty fields in each airport timezone', () => {
    expect(plan().buildPatch({})).toEqual({
      takeoffActual: '2026-01-01T00:00:00.000Z',
      takeoffActualTime: '22:05',
      landingActual: '2026-01-02T00:00:00.000Z',
      landingActualTime: '02:10',
    });
  });

  it('treats an equal typed time as no conflict', () => {
    const { states } = plan({
      takeoffActual: '2026-01-01T00:00:00.000Z',
      takeoffActualTime: '22:05',
    });
    const state = byKey(states, 'takeoffActual');
    expect(state.equal).toBe(true);
    expect(isConflict(state)).toBe(false);
  });

  it('flags a differing time and applies the chosen side', () => {
    const current = {
      takeoffActual: '2026-01-01T00:00:00.000Z',
      takeoffActualTime: '22:30',
    };
    const result = plan(current);
    const state = byKey(result.states, 'takeoffActual');
    expect(isConflict(state)).toBe(true);
    expect(state.currentDisplay).toBe('2026-01-01 22:30');
    expect(state.fetchedDisplay).toBe('2026-01-01 22:05');

    expect(result.buildPatch({ takeoffActual: 'fetched' })).toMatchObject({
      takeoffActualTime: '22:05',
      landingActualTime: '02:10',
    });
    const kept = result.buildPatch({ takeoffActual: 'current' });
    expect(kept.takeoffActualTime).toBeUndefined();
    expect(kept.landingActualTime).toBe('02:10');
  });

  it('leaves a side alone when nothing was detected for it', () => {
    const { states, buildPatch } = buildTrackTimesMergePlan({
      current: baseForm({
        from: hkg,
        to: lhr,
        landingActual: '2026-01-02T00:00:00.000Z',
        landingActualTime: '03:00',
      }),
      detected: { ...noTimes, takeoffActual: takeoff, landingActual: null },
      formatTime,
    });
    expect(present(states)).toEqual(['takeoffActual']);
    expect(buildPatch({})).toEqual({
      takeoffActual: '2026-01-01T00:00:00.000Z',
      takeoffActualTime: '22:05',
    });
  });
});

describe('gate times from a track', () => {
  const from = airport(4, 'VHHH', 'HKG', 'Asia/Hong_Kong');
  const to = airport(2, 'EGLL', 'LHR', 'Europe/London');
  const detected = {
    ...noTimes,
    departure: new TZDate('2026-01-01T13:50:00Z', 'Asia/Hong_Kong'),
    arrival: new TZDate('2026-01-02T02:18:00Z', 'Europe/London'),
  };
  const day = '2026-01-01T00:00:00.000Z';
  const merge = (overrides: Partial<FlightFormData>) =>
    buildTrackTimesMergePlan({
      current: baseForm({ from, to, ...overrides }),
      detected,
      formatTime,
    });

  it('fills the time of a flight that only has its date', () => {
    const plan = merge({ departure: day });
    expect(plan.states.some(isConflict)).toBe(false);
    expect(plan.buildPatch({})).toMatchObject({
      departure: day,
      departureTime: '21:50',
      arrivalTime: '02:18',
    });
  });

  it('asks before replacing a typed time or another day', () => {
    const typed = merge({ departure: day, departureTime: '21:40' });
    expect(typed.states.filter(isConflict).map((s) => s.key)).toEqual([
      'departure',
    ]);
    const dayBefore = merge({ departure: '2025-12-31T00:00:00.000Z' });
    expect(dayBefore.states.filter(isConflict)).toHaveLength(1);
  });

  it('asks before replacing a gate time typed without its date', () => {
    const { states, buildPatch } = merge({
      departureTime: '09:00',
      arrivalTime: '22:00',
    });
    expect(
      states.filter(isConflict).map((s) => [s.key, s.currentDisplay]),
    ).toEqual([
      ['departure', '09:00'],
      ['arrival', '22:00'],
    ]);
    expect(buildPatch({})).toEqual({});
  });

  it('keeps the track times over a lookup, but not over a typed time', () => {
    const lookup = {
      departure: new TZDate('2026-01-01T14:05:00Z', 'Asia/Hong_Kong'),
      arrival: new TZDate('2026-01-02T02:10:00Z', 'Europe/London'),
      departureScheduled: null,
      arrivalScheduled: null,
      takeoffActual: new TZDate('2026-01-01T14:05:00Z', 'Asia/Hong_Kong'),
      landingActual: null,
    };
    const prefer = (overrides: Partial<FlightFormData>) =>
      preferTrackTimes({
        current: baseForm({ from, to, ...overrides }),
        sources: lookup,
        detected,
      });

    const fromTrack = { departure: day, departureTime: '21:50' };
    expect(prefer(fromTrack)).toEqual({
      ...lookup,
      departure: detected.departure,
      arrival: detected.arrival,
    });
    const typed = { departure: day, departureTime: '21:40' };
    expect(prefer(typed).departure).toBe(lookup.departure);
  });
});

describe('track times and the flight lookup', () => {
  const hkg = airport(4, 'VHHH', 'HKG', 'Asia/Hong_Kong');
  const lhr = airport(2, 'EGLL', 'LHR', 'Europe/London');
  const cdg = airport(3, 'LFPG', 'CDG', 'Europe/Paris');

  it('asks before replacing a time typed without its date', () => {
    const { states, buildPatch } = buildTrackTimesMergePlan({
      current: baseForm({ from: hkg, to: lhr, takeoffActualTime: '09:00' }),
      detected: {
        ...noTimes,
        takeoffActual: new TZDate('2026-01-01T14:05:00Z', 'Asia/Hong_Kong'),
        landingActual: null,
      },
      formatTime,
    });
    const state = byKey(states, 'takeoffActual');
    expect(isConflict(state)).toBe(true);
    expect(state.currentDisplay).toBe('09:00');
    expect(buildPatch({ takeoffActual: 'current' })).toEqual({});
  });

  it('fills empty takeoff and landing from the lookup', () => {
    const takeoff = new TZDate('2026-12-12T13:17:00Z', 'Europe/London');
    const landing = new TZDate('2026-12-12T21:48:00Z', 'Asia/Hong_Kong');
    const current = baseForm({ from: lhr, to: hkg });
    const result = baseResult({
      from: lhr,
      to: hkg,
      takeoffActual: takeoff,
      landingActual: landing,
    });
    const plan = buildMergePlan({
      current,
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    });
    expect(plan.states.filter(isConflict)).toEqual([]);
    expect(plan.buildPatch({})).toMatchObject({
      takeoffActual: '2026-12-12T00:00:00.000Z',
      takeoffActualTime: '13:17',
      landingActual: '2026-12-13T00:00:00.000Z',
      landingActualTime: '05:48',
    });
  });

  it('asks before replacing a typed takeoff with the lookup', () => {
    const result = baseResult({
      from: hkg,
      to: lhr,
      takeoffActual: new TZDate('2026-01-01T14:05:00Z', 'Asia/Hong_Kong'),
    });
    const { states, buildPatch } = buildMergePlan({
      current: baseForm({ from: hkg, to: lhr, takeoffActualTime: '09:00' }),
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    });
    expect(isConflict(byKey(states, 'takeoffActual'))).toBe(true);
    expect(buildPatch({ takeoffActual: 'current' }).takeoffActualTime).toBe(
      undefined,
    );
  });

  it('keeps the takeoff instant when a lookup changes the airport', () => {
    const current = baseForm({
      from: lhr,
      to: hkg,
      takeoffActual: '2026-01-01T00:00:00.000Z',
      takeoffActualTime: '14:05',
    });
    const result = baseResult({ from: cdg, to: hkg });
    const plan = buildMergePlan({
      current,
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    });
    expect(plan.states.filter(isConflict).map((state) => state.key)).toEqual([
      'from',
    ]);
    const patch = plan.buildPatch({ from: 'fetched' });
    expect(patch.from).toEqual(cdg);
    expect(patch.takeoffActualTime).toBe('15:05');
  });
});

describe('the date of a flight without an actual departure', () => {
  const scheduled = baseResult({
    departureScheduled: new TZDate('2026-12-11T20:30:00Z', 'UTC'),
  });
  const patch = (current: Partial<FlightFormData>, result = scheduled) =>
    buildMergePlan({
      current: baseForm({ datePrecision: 'day', ...current }),
      result,
      aircraft: null,
      sources: getFetchedSources(result, false),
      formatTime,
    }).buildPatch({});

  it('moves the date that was searched for to the scheduled day', () => {
    expect(patch({ departure: '2026-12-12T00:00:00.000Z' }).departure).toBe(
      '2026-12-11T00:00:00.000Z',
    );
  });

  it('leaves a departure with a time, and an empty one, alone', () => {
    expect(
      patch({ departure: '2026-12-12T00:00:00.000Z', departureTime: '00:10' }),
    ).not.toHaveProperty('departure');
    expect(patch({})).not.toHaveProperty('departure');
  });
});
