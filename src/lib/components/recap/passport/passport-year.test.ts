import { describe, expect, it } from 'vitest';

import {
  COLS,
  passportCode,
} from '#lib/components/recap/passport/pages/passport-code.ts';
import type { Airport, Flight } from '#lib/db/types.ts';
import { buildYear } from '#lib/recap/recap-year.ts';
import { prepareFlightData } from '#lib/utils/data/data.ts';

import { hasSky, layoutPassport } from './passport-layout';
import { passportYear } from './passport-year';

const place = (id: number, icao: string, lon: number) =>
  ({
    id,
    icao,
    iata: null,
    lat: -35,
    lon,
    country: 'NZ',
    name: 'A very long airport name '.repeat(8),
    tz: 'Pacific/Auckland',
  }) as Airport;
const from = place(1, 'NZAA', 174);
const to = place(2, 'NFNA', -178);
const flight = (id: number, fields: Partial<Flight> = {}) =>
  ({
    id,
    from,
    to,
    date: '2025-03-15',
    datePrecision: 'day',
    departure: '2025-03-15T09:18:00Z',
    arrival: '2025-03-15T12:53:00Z',
    flightNumber: 'PRIVATE-42',
    aircraftReg: 'PRIVATE-REG',
    note: 'PRIVATE-NOTE',
    passengers: [{ guestName: 'PRIVATE-NAME' }],
    ...fields,
  }) as Flight;
const project = (flights: Flight[]) =>
  passportYear(buildYear(prepareFlightData(flights), 2025)!);

describe('passport artwork', () => {
  it('passes only airport details, month, distance and sampled sunlight to every page', () => {
    const year = project([flight(90000), flight(90001)]);
    expect(hasSky(year)).toBe(true);
    const payload = JSON.stringify([
      year,
      layoutPassport(year, false),
      layoutPassport(year, true),
    ]);
    expect(payload).not.toMatch(
      /PRIVATE|9000[01]|2025-03-15|09:18|12:53|departure|arrival|raw|dayOfYear|track|passenger|aircraft|datePrecision|note/,
    );
    expect(Object.keys(year.legs[0]!).sort()).toEqual([
      'from',
      'i',
      'km',
      'month',
      'sky',
      'to',
    ]);
    expect(year.legs[0]!.sky?.elevations).toHaveLength(21);
    expect(year.stops.map((s) => s.code)).toEqual(['NZAA', 'NFNA']);
  });
  it('shows only supported changes of planes and leaves uncertain home blank', () => {
    const next = flight(2, {
      from: to,
      to: place(3, 'NZCH', 172),
      departure: '2025-03-15T13:45:00Z',
    });
    const year = project([flight(1), next]);
    expect(year.stops.map((s) => s.transit)).toEqual([false, true, false]);
    expect(year.base).toBeNull();
    expect(project([flight(1), { ...next, to: from }]).stops[1]?.transit).toBe(
      false,
    );
  });
  it('leaves out missing endpoints and incomplete dates from Sky', () => {
    const year = project([
      flight(1, { to: null }),
      flight(2, { datePrecision: 'month' }),
      flight(3, { arrival: null }),
      flight(4, { departure: null }),
    ]);
    expect(year.legs.every((l) => l.sky === null)).toBe(true);
    expect(layoutPassport(year, true).starts.sky).toBeUndefined();
    const code = passportCode(year, { distanceUnit: 'km' });
    expect(code.lines.flat().some((r) => r.text === '???')).toBe(true);
  });
  it('draws the Sky from the schedule without an actual departure', () => {
    const scheduled = {
      departure: null,
      departureScheduled: '2025-03-15T09:18:00Z',
      duration: 12_900,
    };
    const year = project([flight(1, scheduled), flight(2, scheduled)]);
    expect(hasSky(year)).toBe(true);
  });
  it('keeps new airports distinct by id and marks an unflown gap', () => {
    const year = project([
      flight(1),
      flight(2, { from: place(3, 'NZAA', 162) }),
    ]);
    const runs = passportCode(year, { distanceUnit: 'km' }).lines.flat();
    expect(runs.filter((r) => r.text === 'NZAA').map((r) => r.kind)).toEqual([
      'code',
      'new',
    ]);
    expect(runs.some((r) => r.text === '/')).toBe(true);
  });
  it.each([
    ['km', 20],
    ['mi', 12],
    ['nm', 11],
  ] as const)('uses the chosen %s scale for arrows', (distanceUnit, n) => {
    const year = project([flight(1)]);
    year.legs[0]!.km = 1000;
    const code = passportCode(year, { distanceUnit });
    expect(code.step).toBe(50);
    expect(
      code.lines.flat().find((run) => run.kind === 'fly')!.text,
    ).toHaveLength(n);
  });
  it.each([1, 2, 14, 55, 300])(
    'keeps whole codes within the photo page for %i flights',
    (n) => {
      const year = project(
        Array.from({ length: n }, (_, i) =>
          flight(i + 1, i % 2 ? { to: from, from: to } : {}),
        ),
      );
      const code = passportCode(year, { distanceUnit: 'nm' });
      expect(code.lines.length).toBeLessThanOrEqual(6);
      expect(code.count).toBeGreaterThan(0);
      if (n <= 14) expect(code.count).toBe(n);
      if (n === 300) expect(code.count).toBeLessThan(n);
      for (const line of code.lines)
        expect(line.map((r) => r.text).join('')).toHaveLength(COLS);
      expect(code.lines.flat().filter((r) => r.kind === 'new')).toHaveLength(1);
    },
  );
  it('gives a full year up to six lines before it is cut short', () => {
    const home = { ...from, iata: 'AKL' } as Airport;
    const away = { ...to, iata: 'NAN' } as Airport;
    const code = (n: number) =>
      passportCode(
        project(
          Array.from({ length: n }, (_, i) =>
            i % 2
              ? flight(i + 1, { from: away, to: home })
              : flight(i + 1, { from: home, to: away }),
          ),
        ),
        { distanceUnit: 'km' },
      );
    expect(code(14)).toMatchObject({ count: 14, step: 250 });
    expect(code(14).lines.length).toBeLessThanOrEqual(3);
    // Single arrows say nothing about distance, so no scale is given.
    expect(code(55)).toMatchObject({ count: 55, step: null });
    expect(code(55).lines).toHaveLength(6);
    expect(code(300).lines).toHaveLength(6);
    expect(code(300).count).toBeLessThan(300);
  });
});
