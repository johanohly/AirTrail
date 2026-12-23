import { describe, expect, it } from 'vitest';

import type { Flight } from '#lib/db/types.ts';

import { findDuplicateFlights } from './flight-duplicates';

let nextId = 1;
const flight = (values: Partial<Flight> = {}) =>
  ({
    id: nextId++,
    date: '2024-03-05',
    datePrecision: 'day',
    from: { id: 1 },
    to: { id: 2 },
    departure: null,
    flightNumber: null,
    note: null,
    trackDistance: null,
    passengers: [{ id: nextId++, userId: 'me', guestName: null, seat: null }],
    ...values,
  }) as unknown as Flight;

const duplicatesOf = (...flights: Flight[]) =>
  findDuplicateFlights(flights).map((f) => flights.indexOf(f));

describe('findDuplicateFlights', () => {
  it('finds copies of a flight', () => {
    expect(duplicatesOf(flight(), flight(), flight())).toEqual([1, 2]);
    expect(
      duplicatesOf(
        flight({ flightNumber: 'BA811' }),
        flight({ flightNumber: 'ba 811' }),
      ),
    ).toEqual([1]);
  });

  it('leaves two flights on one day alone', () => {
    const morning = '2024-03-05T07:00:00.000Z';
    const evening = '2024-03-05T18:00:00.000Z';
    expect(
      duplicatesOf(
        flight({ flightNumber: 'BA811' }),
        flight({ flightNumber: 'BA819' }),
      ),
    ).toEqual([]);
    expect(
      duplicatesOf(
        flight({ departure: morning }),
        flight({ departure: evening }),
      ),
    ).toEqual([]);
  });

  it('matches a codeshare by its departure time', () => {
    expect(
      duplicatesOf(
        flight({ flightNumber: 'BA811', departure: '2024-03-05T07:00:00Z' }),
        flight({
          flightNumber: 'AA6143',
          departure: '2024-03-05T07:00:00.000+00:00',
        }),
      ),
    ).toEqual([1]);
  });

  it('matches the same number when one copy has a later departure', () => {
    expect(
      duplicatesOf(
        flight({ flightNumber: 'BA811', departure: '2024-03-05T07:00:00Z' }),
        flight({ flightNumber: 'BA811', departure: '2024-03-05T11:00:00Z' }),
      ),
    ).toEqual([1]);
  });

  it('needs an exact copy when only the month or year is known', () => {
    const trip = (note: string | null) =>
      flight({ date: '1998-01-01', datePrecision: 'year', note });
    expect(duplicatesOf(trip('Spring'), trip('Autumn'))).toEqual([]);
    expect(duplicatesOf(trip('Spring'), trip('Spring'))).toEqual([1]);
  });

  it('keeps the copy with a track, then the one with the most details', () => {
    expect(
      duplicatesOf(flight(), flight({ note: 'Window', aircraftReg: 'G-ABCD' })),
    ).toEqual([0]);
    expect(
      duplicatesOf(
        flight({ note: 'Window', aircraftReg: 'G-ABCD' }),
        flight({ trackDistance: 5540 }),
      ),
    ).toEqual([0]);
  });
});
