import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FLIGHT_TIME_VIEW_KEY,
  matchesTimeView,
  readFlightTimeView,
  writeFlightTimeView,
} from './flight-time-view';

import type { Airport, Flight } from '#lib/db/types.ts';

const airport = (id: number): Airport =>
  ({ id, tz: 'Europe/London', lat: 51.47, lon: -0.45 }) as Airport;

const flight = (date: string, departure: string, arrival: string) => ({
  raw: {
    id: 1,
    from: airport(1),
    to: airport(2),
    date,
    datePrecision: 'day',
    departure,
    arrival,
    duration: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
  } as unknown as Flight,
});

const NOW = new Date('2026-06-01T12:00:00Z');
const landed = flight(
  '2026-06-01',
  '2026-06-01T08:00:00.000+01:00',
  '2026-06-01T10:00:00.000+01:00',
);
const inTheAir = flight(
  '2026-06-01',
  '2026-06-01T12:00:00.000+01:00',
  '2026-06-01T15:00:00.000+01:00',
);
const nextWeek = flight(
  '2026-06-08',
  '2026-06-08T08:00:00.000+01:00',
  '2026-06-08T10:00:00.000+01:00',
);

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
};

const throwingStorage = () => ({
  getItem: () => {
    throw new Error('storage unavailable');
  },
  setItem: () => {
    throw new Error('storage unavailable');
  },
});

describe('matchesTimeView', () => {
  it('keeps a flight upcoming until it lands', () => {
    const upcoming = matchesTimeView('upcoming', NOW);
    const past = matchesTimeView('past', NOW);

    expect(upcoming(inTheAir)).toBe(true);
    expect(past(inTheAir)).toBe(false);
    expect(upcoming(landed)).toBe(false);
    expect(past(landed)).toBe(true);
  });

  it('puts every flight in exactly one of upcoming and past', () => {
    for (const f of [landed, inTheAir, nextWeek]) {
      expect(
        Number(matchesTimeView('upcoming', NOW)(f)) +
          Number(matchesTimeView('past', NOW)(f)),
      ).toBe(1);
    }
  });

  it('shows every flight in all', () => {
    const all = matchesTimeView('all', NOW);

    expect([landed, inTheAir, nextWeek].every(all)).toBe(true);
  });
});

describe('remembered time view', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts on all when nothing is stored', () => {
    vi.stubGlobal('localStorage', memoryStorage());

    expect(readFlightTimeView()).toBe('all');
  });

  it('reads back the last choice', () => {
    vi.stubGlobal('localStorage', memoryStorage());

    writeFlightTimeView('upcoming');

    expect(readFlightTimeView()).toBe('upcoming');
  });

  it('ignores a stored value it does not know', () => {
    const storage = memoryStorage();
    storage.setItem(FLIGHT_TIME_VIEW_KEY, 'tomorrow');
    vi.stubGlobal('localStorage', storage);

    expect(readFlightTimeView()).toBe('all');
  });

  it('falls back to all when storage is unavailable', () => {
    vi.stubGlobal('localStorage', throwingStorage());

    expect(() => writeFlightTimeView('past')).not.toThrow();
    expect(readFlightTimeView()).toBe('all');
  });
});
