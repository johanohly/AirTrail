import { TZDate } from '@date-fns/tz';
import { describe, expect, it } from 'vitest';

import { mergeFlightResults } from './merge';

import type { Airport } from '#lib/db/types.ts';

const airport = (id: number, icao: string): Airport => ({
  id,
  icao,
  iata: icao.slice(1),
  lat: 0,
  lon: 0,
  tz: 'UTC',
  name: icao,
  municipality: null,
  type: 'large_airport',
  continent: 'NA',
  country: 'US',
  custom: false,
});

const aus = airport(1, 'KAUS');
const sfo = airport(2, 'KSFO');
const san = airport(3, 'KSAN');

const at = (iso: string) => new TZDate(new Date(iso), 'UTC');

describe('mergeFlightResults', () => {
  it('fills empty fields from a later provider', () => {
    const merged = mergeFlightResults([
      [
        {
          from: aus,
          to: sfo,
          departure: at('2026-12-18T14:32:00Z'),
          arrival: at('2026-12-18T18:45:00Z'),
          aircraftReg: 'N484UA',
        },
      ],
      [
        {
          from: aus,
          to: sfo,
          departure: at('2026-12-18T14:32:00Z'),
          takeoffActual: at('2026-12-18T14:42:21Z'),
          landingActual: at('2026-12-18T17:54:51Z'),
          departureRunway: '17R',
        },
      ],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]!.aircraftReg).toBe('N484UA');
    expect(merged[0]!.takeoffActual?.getTime()).toBe(
      Date.parse('2026-12-18T14:42:21Z'),
    );
    expect(merged[0]!.landingActual?.getTime()).toBe(
      Date.parse('2026-12-18T17:54:51Z'),
    );
    expect(merged[0]!.departureRunway).toBe('17R');
  });

  it('keeps the earlier provider when both have a value', () => {
    const merged = mergeFlightResults([
      [
        {
          from: aus,
          to: sfo,
          departure: at('2026-12-18T14:32:00Z'),
          landingActual: at('2026-12-18T18:35:54Z'),
        },
      ],
      [
        {
          from: aus,
          to: sfo,
          departure: at('2026-12-18T14:32:00Z'),
          landingActual: at('2026-12-18T18:55:00Z'),
        },
      ],
    ]);

    expect(merged[0]!.landingActual?.getTime()).toBe(
      Date.parse('2026-12-18T18:35:54Z'),
    );
  });

  it('does not merge legs on a different route', () => {
    const merged = mergeFlightResults([
      [{ from: aus, to: sfo, departure: at('2026-12-18T14:32:00Z') }],
      [
        {
          from: sfo,
          to: san,
          departure: at('2026-12-18T22:00:00Z'),
          takeoffActual: at('2026-12-18T22:08:38Z'),
        },
      ],
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]!.takeoffActual).toBeUndefined();
    expect(merged[1]!.takeoffActual?.getTime()).toBe(
      Date.parse('2026-12-18T22:08:38Z'),
    );
  });

  it('does not merge a same-route leg many hours away', () => {
    const merged = mergeFlightResults([
      [{ from: aus, to: sfo, departure: at('2026-12-18T06:00:00Z') }],
      [
        {
          from: aus,
          to: sfo,
          departure: at('2026-12-18T18:00:00Z'),
          takeoffActual: at('2026-12-18T18:10:00Z'),
        },
      ],
    ]);

    expect(merged[0]!.takeoffActual).toBeUndefined();
  });

  it('matches a leg when only the schedule lines up', () => {
    const merged = mergeFlightResults([
      [{ from: aus, to: sfo, departureScheduled: at('2026-12-18T14:40:00Z') }],
      [
        {
          from: aus,
          to: sfo,
          departureScheduled: at('2026-12-18T14:40:00Z'),
          takeoffActual: at('2026-12-18T14:42:21Z'),
        },
      ],
    ]);

    expect(merged[0]!.takeoffActual?.getTime()).toBe(
      Date.parse('2026-12-18T14:42:21Z'),
    );
  });

  it('adds a leg that only one provider knows, when it has a time', () => {
    const merged = mergeFlightResults([
      [{ from: aus, to: sfo, departure: at('2026-12-18T14:32:00Z') }],
      [{ from: sfo, to: san, departure: at('2026-12-18T22:00:00Z') }],
    ]);

    expect(merged.map((leg) => leg.to.icao)).toEqual(['KSFO', 'KSAN']);
  });

  it('ignores a route-only leg from a provider that has no times', () => {
    const merged = mergeFlightResults([
      [{ from: aus, to: sfo, departure: at('2026-12-18T14:32:00Z') }],
      [{ from: aus, to: san }],
    ]);

    expect(merged).toHaveLength(1);
  });

  it('returns the remaining results when one provider is empty', () => {
    const merged = mergeFlightResults([
      [],
      [{ from: aus, to: sfo, departure: at('2026-12-18T14:32:00Z') }],
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]!.from.icao).toBe('KAUS');
  });
});
