import { expect, it } from 'vitest';

import type { Airport, Flight } from '#lib/db/types.ts';
import { completedLog } from '#lib/recap/recap-year.ts';
import { prepareFlightData } from '#lib/utils/data/data.ts';

import { buildStampNotice } from './new-stamp-card';

const airport = (id: number) =>
  ({
    id,
    icao: 'TEST' + id,
    iata: null,
    lat: 50,
    lon: 12,
    country: 'DK',
    tz: 'UTC',
    name: 'Airport ' + id,
    municipality: 'City ' + id,
  }) as Airport;

const log = completedLog(
  prepareFlightData(
    [1, 2, 3, 4, 5, 6, 7, 8].map(
      (id) =>
        ({
          id,
          from: id === 1 ? null : airport(id - 1),
          to: airport(id),
          date: id === 1 ? '2023-02-01' : `2025-01-0${id}`,
          datePrecision: 'day',
          duration: null,
          passengers: [{ userId: 'me' }],
        }) as Flight,
    ),
  ),
  'me',
  new Date(2026, 0, 1),
);

it('links to the first appearance of the airport, including an old year', () => {
  expect(buildStampNotice(log, [1])).toMatchObject({
    title: 'Stamp 1: City 1',
    note: 'In your 2023 passport',
    id: 1,
  });
  expect(buildStampNotice(log, [99])).toBeNull();
});

it('uses the positions and page numbers from the book, even over a page break', () => {
  const moment = buildStampNotice(log, [7, 6])!;
  expect(moment.title).toBe('Stamps 6 and 7: City 6 and City 7');
  expect(moment.pages.map(({ no, fresh }) => [no, fresh])).toEqual([
    [2, [6]],
    [3, [7]],
  ]);
});

it('counts distinct airports across passports and gives one summary for an import', () => {
  expect(buildStampNotice(log, [1, 7, 8, 7])).toMatchObject({
    title: '3 new stamps',
    note: 'In your passports from 2023 to 2025',
    id: 7,
  });
  expect(buildStampNotice(log, [6, 7], true)).toMatchObject({
    title: '2 new stamps',
    kind: 'count',
  });
});
