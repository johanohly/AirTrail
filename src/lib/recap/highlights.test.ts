import { describe, expect, it } from 'vitest';

import type { Airport, Flight } from '#lib/db/types.ts';
import { prepareFlightData } from '#lib/utils/data/data.ts';

import { summary, tripCaption } from './captions';
import { highlights } from './highlights';
import { buildYear, completedLog } from './recap-year';

const AIRPORTS = Object.fromEntries(
  (
    [
      ['CPH', 'Copenhagen', 'DK', 55.6, 12.6],
      ['AAL', 'Aalborg', 'DK', 57.1, 9.8],
      ['LHR', 'London', 'GB', 51.5, -0.5],
      ['LGW', 'London', 'GB', 51.1, -0.2],
      ['FCO', 'Rome', 'IT', 41.8, 12.2],
      ['MXP', 'Milan', 'IT', 45.6, 8.7],
      ['ZRH', 'Zurich', 'CH', 47.5, 8.5],
      ['OSL', 'Oslo', 'NO', 60.2, 11.1],
      ['BKK', 'Bangkok', 'TH', 13.7, 100.7],
      ['HAM', 'Hamburg', 'DE', 53.6, 10],
      ['PMI', 'Palma', 'ES', 39.6, 2.7],
    ] as const
  ).map(([code, municipality, country, lat, lon], id) => [
    code,
    { id, icao: code, iata: code, municipality, country, lat, lon, tz: 'UTC' },
  ]),
) as unknown as Record<string, Airport>;

/** Each entry is `date FROM-TO` with an optional `hh:mm-hh:mm`. */
const recap = (entries: string[], label = 2025) => {
  const flights = entries.map((entry, i) => {
    const [date, route, times] = entry.split(' ');
    const [from, to] = route!.split('-');
    const [departure, arrival] = times?.split('-') ?? [];
    return {
      id: i + 1,
      date,
      datePrecision: date!.length === 7 ? 'month' : 'day',
      from: AIRPORTS[from!] ?? null,
      to: AIRPORTS[to!] ?? null,
      departure: departure ? `${date}T${departure}:00Z` : null,
      arrival: arrival ? `${date}T${arrival}:00Z` : null,
      duration: null,
      passengers: [{ userId: 'me' }],
    } as unknown as Flight;
  });
  const year = buildYear(
    completedLog(prepareFlightData(flights), 'me', new Date('2027-01-01')),
    label,
  )!;
  return {
    year,
    text: summary(year),
    theirs: summary(year, 'Robin'),
    trips: year.trips.map(tripCaption),
    nights: year.trips.map((t) => t.nights),
    rows: Object.fromEntries(
      highlights(year, (km) => `${Math.round(km)} km`).map((r) => [
        r.id,
        `${r.label}: ${r.value}, ${r.metric}`,
      ]),
    ),
  };
};
const T = '08:00-10:00';
const trip = (to: string, out: string, back: string, home = 'CPH') => [
  `${out} ${home}-${to} ${T}`,
  `${back} ${to}-${home} ${T}`,
];

describe('trips on awkward logs', () => {
  it("names whose year it is when it is someone else's", () => {
    const log = trip('OSL', '2024-05-01', '2024-05-04');
    const known = [
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      ...trip('OSL', '2025-05-01', '2025-05-04'),
    ];
    expect(recap([...log, ...known]).theirs).toBe(
      'Two trips from Copenhagen, all to airports Robin knew.',
    );
    expect(
      recap([...log, ...trip('LHR', '2025-05-01', '2025-05-05')]).theirs,
    ).toBe(
      "One trip from Copenhagen, to London. It was Robin's first time landing there.",
    );
  });

  it('knows home when the year begins and ends away for Christmas', () => {
    const log = [
      ...trip('OSL', '2024-05-01', '2024-05-04'),
      `2024-12-20 CPH-ZRH ${T}`,
      `2025-01-03 ZRH-CPH ${T}`,
      ...trip('LHR', '2025-05-01', '2025-05-05'),
      `2025-12-20 CPH-ZRH ${T}`,
      `2026-01-04 ZRH-CPH ${T}`,
    ];
    const y = recap(log);
    expect(y.text).toBe(
      'Two trips from Copenhagen, with one new airport and one new country.',
    );
    expect(y.trips).toEqual(['January', 'May, London', 'December, Zurich']);
    expect(y.nights).toEqual([null, 4, 15]);
    expect(y.rows.stay).toBe('Longest stay: Zurich, 15 nights');
    // Without the year before, the time spent in each place still tells.
    expect(recap(log.slice(3)).text).toContain('trips from Copenhagen');
  });

  it('never calls a half-year at home a stay', () => {
    const y = recap([`2025-01-05 BKK-CPH ${T}`, `2025-12-20 CPH-BKK ${T}`]);
    expect(y.text).toBe('2 airports, 1 of them new to you.');
    expect(y.theirs).toBe('2 airports, 1 of them new to Robin.');
    expect(y.rows.stay).toBeUndefined();
    expect(y.year.newCountries).toBe(0);
  });

  it('does not take a hub for home', () => {
    const hub = (times: string[]) =>
      ['2025-03-01', '2025-06-01'].flatMap((d, i) => [
        `${d} AAL-CPH ${times[0]}`,
        `${d} CPH-${i ? 'BKK' : 'FCO'} ${times[1]}`,
        `${d.slice(0, 8)}09 ${i ? 'BKK' : 'FCO'}-CPH ${times[0]}`,
        `${d.slice(0, 8)}09 CPH-AAL ${times[1]}`,
      ]);
    for (const times of [
      ['06:00-07:00', '09:00-12:00'],
      ['', ''],
    ]) {
      const y = recap(hub(times));
      expect(y.text).toContain('Two trips from Aalborg');
      expect(y.trips).toEqual([
        'March, Rome via Copenhagen',
        'June, Bangkok via Copenhagen',
      ]);
      expect(y.year.newCountries).toBe(2);
      expect(y.nights).toEqual(times[0] ? [8, 8] : [null, null]);
    }
  });

  it('keeps the other trips when one is an open jaw', () => {
    const y = recap([
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      `2025-04-01 CPH-FCO ${T}`,
      `2025-04-09 MXP-CPH ${T}`,
      ...trip('LHR', '2025-07-01', '2025-07-05'),
    ]);
    expect(y.trips).toEqual(['February, Oslo', 'April, Rome', 'July, London']);
    expect(y.nights).toEqual([2, null, 4]);
    expect(y.year.newCountries).toBe(3);
    // Eight days in Italy, though not all of them in Rome.
    expect(y.rows.stay).toBeUndefined();
  });

  it('ends a trip at another airport near home', () => {
    const y = recap([
      `2025-02-01 LHR-CPH ${T}`,
      `2025-02-04 CPH-LGW ${T}`,
      ...trip('OSL', '2025-05-01', '2025-05-03', 'LGW'),
    ]);
    expect(y.text).toContain('Two trips from London');
    expect(y.trips).toEqual(['February, Copenhagen', 'May, Oslo']);
  });

  it('says nothing about home in a year of moving', () => {
    const y = recap([
      ...trip('OSL', '2024-02-01', '2024-02-03'),
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      `2025-06-01 CPH-LHR ${T}`,
      ...trip('FCO', '2025-08-01', '2025-08-04', 'LHR'),
    ]);
    expect(y.text).toBe('4 airports, 2 of them new to you.');
    expect(y.year).toMatchObject({ groupedByMonth: true, newCountries: 0 });
  });

  it('counts one-way flights with the way back made by other means', () => {
    const y = recap([`2025-02-01 CPH-OSL ${T}`, `2025-05-01 CPH-HAM ${T}`]);
    expect(y.text).toContain('Two trips from Copenhagen');
    // The same way twice could as well be someone from Oslo.
    expect(
      recap([`2025-02-01 CPH-OSL ${T}`, `2025-05-01 CPH-OSL ${T}`]).year.base,
    ).toBeNull();
    expect(recap([`2025-02-01 CPH-OSL ${T}`]).text).toBe(
      '2 airports, 1 of them new to you.',
    );
    expect(
      recap([
        `2025-02-01 CPH-OSL ${T}`,
        `2025-03-01 OSL-FCO ${T}`,
        `2025-04-01 FCO-BKK ${T}`,
      ]).year.base,
    ).toBeNull();
  });

  it('does not say a trip from elsewhere began at home', () => {
    const y = recap([
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      ...trip('PMI', '2025-07-01', '2025-07-09', 'HAM'),
      ...trip('LHR', '2025-09-01', '2025-09-03'),
    ]);
    expect(y.text).toMatch(/^Three trips, with/);
    expect(y.trips[1]).toBe('July, Palma');
  });

  it('keeps two trips on one day and a day there and back apart', () => {
    const y = recap([
      '2025-02-01 CPH-OSL 06:00-07:00',
      '2025-02-01 OSL-CPH 10:00-11:00',
      '2025-02-01 CPH-HAM 13:00-14:00',
      '2025-02-01 HAM-CPH 20:00-21:00',
    ]);
    expect(y.trips).toEqual(['February, Oslo', 'February, Hamburg']);
    expect(y.nights).toEqual([null, null]);
    expect(y.rows.stay).toBeUndefined();
    expect(y.year.newCountries).toBe(2);
  });

  it('leaves the longest stay out when a longer one has no times', () => {
    const y = recap([
      '2025-04-01 CPH-FCO',
      '2025-04-29 FCO-CPH',
      ...trip('OSL', '2025-06-01', '2025-06-05'),
    ]);
    expect(y.rows.stay).toBeUndefined();
    expect(y.nights).toEqual([null, 4]);
    expect(y.year.newCountries).toBe(2);
  });

  it('goes where the log leaves off, not where it changed planes', () => {
    const y = recap([
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      '2025-12-20 CPH-HAM 06:00-07:00',
      '2025-12-20 HAM-BKK 09:00-20:00',
    ]);
    expect(y.trips[1]).toBe('December, Bangkok via Hamburg');
    expect(y.nights[1]).toBeNull();
    expect(y.rows.stay).toBeUndefined();
  });

  it('adds up the nights of a trip with several stays', () => {
    const y = recap([
      `2025-04-01 CPH-FCO ${T}`,
      `2025-04-06 FCO-LHR ${T}`,
      `2025-04-10 LHR-CPH ${T}`,
    ]);
    expect(y.trips).toEqual(['April, Rome via London']);
    expect(y.nights).toEqual([9]);
  });

  it('survives a missing airport and gives up on days it does not have', () => {
    const y = recap([
      ...trip('OSL', '2025-02-01', '2025-02-03'),
      `2025-04-01 CPH-? ${T}`,
      `2025-04-04 ?-CPH ${T}`,
    ]);
    expect(y.trips).toEqual(['February, Oslo', 'April']);
    expect(
      recap([...trip('OSL', '2025-02-01', '2025-02-03'), '2025-05 FCO-CPH'])
        .year.trips,
    ).toEqual([]);
  });

  it('still knows the trips of a year too full to show them one by one', () => {
    const y = recap(
      Array.from({ length: 26 }, (_, i) => {
        const day = new Date(Date.UTC(2025, 0, 3 + i * 13));
        const on = (d: number) =>
          new Date(+day + d * 864e5).toISOString().slice(0, 10);
        return trip('OSL', on(0), on(2));
      }).flat(),
    );
    expect(y.text).toBe(
      '26 trips from Copenhagen, with one new airport and one new country.',
    );
    expect(y.year.groupedByMonth).toBe(true);
    expect(y.year.groups.length).toBeLessThanOrEqual(12);
  });
});
