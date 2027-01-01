import { describe, expect, it } from 'vitest';

import type { Airport, Flight } from '#lib/db/types.ts';
import { prepareFlightData } from '#lib/utils/data/data.ts';

import { mapData } from './map-data';
import { buildYear, completedLog, yearOrLatest, yearsIn } from './recap-year';
import { shareData } from './share-data';
import { totals } from './totals';

const airport = (id: number, code: string, lon: number, country = 'NZ') =>
  ({
    id,
    icao: code,
    iata: null,
    lat: -35,
    lon,
    country,
    tz: 'Pacific/Auckland',
    name: code,
  }) as Airport;
const a = airport(1, 'NZAA', 174);
const b = airport(2, 'NFNA', -178, 'FJ');
const c = airport(3, 'YSSY', 151, 'AU');
const flight = (id: number, fields: Partial<Flight> = {}) =>
  ({
    id,
    from: a,
    to: b,
    date: '2025-03-15',
    datePrecision: 'day',
    duration: null,
    passengers: [{ userId: 'me' }],
    ...fields,
  }) as Flight;
const log = (flights: Flight[], now = '2026-02-01') =>
  completedLog(prepareFlightData(flights), 'me', new Date(now));
const year = (flights: Flight[]) => buildYear(log(flights), 2025)!;

describe('yearly recap', () => {
  it('uses the local departure year and waits for landing even across New Year', () => {
    const f = flight(1, {
      departure: '2024-12-31T12:30:00Z',
      arrival: '2025-01-01T01:00:00Z',
      date: '2025-01-01',
    });
    expect(log([f], '2024-12-31T23:59:00Z')).toHaveLength(0);
    expect(yearsIn(log([f]))).toEqual([2025]);
    expect(buildYear(log([f]), 2024)).toBeNull();
    expect(log([flight(2, { passengers: [] })])).toEqual([]);
  });

  it('opens the latest year for someone who did not fly in the one asked for', () => {
    expect(yearOrLatest([2026, 2024], 2024)).toBe(2024);
    expect(yearOrLatest([2026, 2024], 2025)).toBe(2026);
    expect(yearOrLatest([], 2025)).toBe(2025);
  });

  it('keeps duplicates, incomplete flights and partial dates without guessing a day or duration', () => {
    const y = year([
      flight(1),
      flight(2),
      flight(3, { datePrecision: 'month' }),
      flight(4, { datePrecision: 'year', to: null }),
    ]);
    expect(y.legs).toHaveLength(4);
    expect(y.legs.filter((l) => l.dayOfYear === null)).toHaveLength(2);
    expect(y.legs.find((l) => l.id === 4)?.month).toBeNull();
    expect(y.groups.flatMap((t) => t.legs)).toEqual(y.legs);
    expect(totals(y, { distanceUnit: 'km' })).toEqual([
      { value: 4, label: 'flights' },
      { value: 2, label: 'airports' },
    ]);
    expect(y.newCountries).toBe(0);
  });

  it('identifies an airport by id even when its code changed or was reassigned', () => {
    const y = year([
      flight(1, { date: '2024-01-01', to: null }),
      flight(2, { from: { ...a, icao: 'NEW' }, to: { ...b, icao: a.icao } }),
    ]);
    expect(y.fresh.map((s) => s.id)).toEqual([2]);
  });

  it('requires a timed stop at the same airport and excludes connections', () => {
    const y = year([
      flight(1, {
        departure: '2025-03-14T20:00:00Z',
        arrival: '2025-03-14T23:00:00Z',
      }),
      flight(2, {
        from: b,
        to: c,
        departure: '2025-03-15T01:00:00Z',
        arrival: '2025-03-15T06:00:00Z',
      }),
      flight(3, {
        from: c,
        to: a,
        departure: '2025-03-18T06:00:00Z',
        date: '2025-03-18',
      }),
    ]);
    expect(y.newCountries).toBe(1);
    expect(y.legs.map((l) => l.nights)).toEqual([null, 3, null]);
    expect(y.trips[0]?.dest?.id).toBe(c.id);
  });

  it('times a stop on the schedule when an actual time is missing', () => {
    const y = year([
      flight(1, {
        departureScheduled: '2025-03-14T20:00:00Z',
        arrivalScheduled: '2025-03-14T23:00:00Z',
      }),
      flight(2, {
        from: b,
        to: c,
        departureScheduled: '2025-03-15T01:00:00Z',
        arrival: '2025-03-15T06:00:00Z',
      }),
      flight(3, {
        from: c,
        to: a,
        departureScheduled: '2025-03-18T06:00:00Z',
        date: '2025-03-18',
      }),
    ]);
    expect(y.legs.map((l) => l.connection)).toEqual([true, false, false]);
    expect(y.legs.map((l) => l.nights)).toEqual([null, 3, null]);
  });

  it('keeps a connection that landed after the next scheduled departure', () => {
    const y = year([
      flight(1, {
        departure: '2025-03-15T00:00:00Z',
        arrival: '2025-03-15T03:10:00Z',
      }),
      flight(2, {
        from: b,
        to: c,
        departureScheduled: '2025-03-15T03:00:00Z',
        arrivalScheduled: '2025-03-15T06:00:00Z',
      }),
    ]);
    expect(y.legs[0]?.connection).toBe(true);
  });

  it('does not choose a destination for an untimed multi-stop route', () => {
    const y = year([
      flight(1),
      flight(2, { from: b, to: c }),
      flight(3, { from: c, to: a }),
    ]);
    expect(y.trips[0]).toMatchObject({ dest: null, nights: null });
    expect(y.newCountries).toBe(0);
  });

  it('keeps the replay in order when the local month goes backwards', () => {
    const west = { ...b, tz: 'Pacific/Honolulu' };
    const y = year([
      flight(1, { departure: '2025-02-28T04:00:00Z' }),
      flight(2, { departure: '2025-02-28T14:00:00Z', to: west }),
      flight(3, { from: west, to: c, departure: '2025-03-01T04:00:00Z' }),
    ]);
    expect(y.legs.map((l) => l.month)).toEqual([1, 2, 1]);
    expect(y.groups.flatMap((t) => t.legs)).toEqual(y.legs);
  });

  it.each([1, 2, 14, 55, 300])('keeps all %i flights in replay order', (n) => {
    const y = year(
      Array.from({ length: n }, (_, i) =>
        flight(i + 1, i % 2 ? { from: b, to: a } : {}),
      ),
    );
    expect(y.groups.flatMap((t) => t.legs.map((l) => l.i))).toEqual(
      Array.from({ length: n }, (_, i) => i),
    );
    expect(y.groups.length).toBeLessThanOrEqual(12);
  });

  it('exports only endpoint geometry and aggregate statistics in the chosen unit', () => {
    const secret = 'private-marker';
    const y = year([
      flight(731, {
        departure: '2025-03-15T02:05:00Z',
        duration: 3600,
        note: secret,
        aircraftReg: secret,
        flightNumber: secret,
        manualDistance: 1852,
        passengers: [
          {
            ...flight(731).passengers[0]!,
            user: {
              id: 'me',
              username: secret,
              displayName: secret,
              avatarHash: null,
            },
          },
        ],
      }),
    ]);
    const image = shareData(
      y,
      mapData(y),
      { distanceUnit: 'nm' },
      () => undefined,
    );
    expect(image.stats).toEqual([
      { value: 1, label: 'flight' },
      { value: 1000, label: 'nm' },
      { value: 1, label: 'hour in the air' },
    ]);
    expect(Object.keys(image).sort()).toEqual([
      'geometry',
      'label',
      'paths',
      'stats',
    ]);
    expect(image.paths).toEqual([undefined]);
    expect(image.geometry.routes).toEqual([
      { from: image.geometry.stops[0], to: image.geometry.stops[1] },
    ]);
    expect(Object.keys(image.geometry.stops[0]!).sort()).toEqual([
      'city',
      'code',
      'countryName',
      'first',
      'id',
      'lat',
      'lon',
      'uses',
    ]);
    expect(JSON.stringify(image)).not.toMatch(
      /private-marker|731|2025-|02:05|track|coordinates|passengers|departure|arrival/,
    );
  });

  it('exports only the line of a recorded track', () => {
    const y = year([flight(731)]);
    const image = shareData(y, mapData(y), { distanceUnit: 'km' }, (id) =>
      id === 731
        ? [
            [174.0004, -37, 11000],
            [-178, -18, 0],
          ]
        : undefined,
    );
    expect(image.paths).toEqual([
      [
        [174, -37],
        [-178, -18],
      ],
    ]);
    expect(JSON.stringify(image)).not.toMatch(/731|11000/);
  });
});
