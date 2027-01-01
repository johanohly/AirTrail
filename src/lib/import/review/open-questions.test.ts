import { describe, expect, it } from 'vitest';

import { createEmptyImportUnknowns } from '../model';

import { describeFlights, unknownCodes, yearsOf } from './open-questions';

import type { Airport } from '#lib/db/types.ts';

const airport = (iata: string | null, icao = 'EKCH') =>
  ({ iata, icao }) as Airport;
const flight = (
  date: string,
  from: Airport | null = airport('CPH'),
  to: Airport | null = null,
) => ({ date, from, to });

it('lists the most used codes first, and leaves out an empty one', () => {
  const unknowns = {
    ...createEmptyImportUnknowns(),
    airports: { SXF: [1], THF: [0, 2, 3], '': [4] },
  };
  expect(unknownCodes(unknowns, 'airports')).toEqual([
    { kind: 'airports', code: 'THF', flights: [0, 2, 3] },
    { kind: 'airports', code: 'SXF', flights: [1] },
  ]);
  expect(unknownCodes(unknowns, 'airlines')).toEqual([]);
});

it.each([
  [['2012-05-01', '2008-01-01'], '2008 to 2012'],
  [['2008-05-01', '2008-01-01'], '2008'],
  [[], ''],
])('shortens the years of %j', (dates, years) => {
  expect(yearsOf(dates.map((date) => ({ date })))).toBe(years);
});

describe('describeFlights', () => {
  it('names the airports at the other end', () => {
    expect(describeFlights([flight('2008-01-01')])).toBe(
      '1 flight with CPH, 2008',
    );
    expect(
      describeFlights([
        flight('2008-01-01'),
        flight('2009-01-01', null, airport(null, 'EDDF')),
      ]),
    ).toBe('2 flights with CPH and EDDF, 2008 to 2009');
  });

  it('counts them when there are many, and leaves them out when there are none', () => {
    const many = ['CPH', 'LHR', 'JFK'].map((iata) =>
      flight('2008-01-01', airport(iata)),
    );
    expect(describeFlights(many)).toBe('3 flights with 3 airports, 2008');
    expect(describeFlights([flight('2008-01-01', null)])).toBe(
      '1 flight, 2008',
    );
  });
});
