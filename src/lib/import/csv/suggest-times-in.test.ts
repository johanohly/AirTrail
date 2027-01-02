import { expect, it, vi } from 'vitest';

import { matchColumns } from './match-columns';
import { readTable } from './read-table';
import { suggestTimesIn } from './suggest-times-in';

vi.mock('$app/state', () => ({
  page: { data: { user: { id: 'me' } } },
}));
vi.mock('#lib/utils/data/airports/cache.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/airlines.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/aircraft.ts', () => import('./test-references'));

const suggest = (...rows: string[]) => {
  const table = readTable(
    ['Date;From;To;Dep time;Arr time;Total time', ...rows].join('\n'),
  );
  return suggestTimesIn({
    table,
    columns: matchColumns(table, []),
    fields: [],
    answers: {
      order: null,
      timesIn: 'local',
      durationUnit: 'hours',
      choices: {},
    },
    ownReasons: [],
  });
};

it('suggests UTC when the durations only add up that way', async () => {
  expect(
    await suggest(
      '17.2.2010;ZRH;JFK;09:00;17:55;8:55',
      '18.2.2010;LSZB;ZRH;09:00;09:30;0:30',
    ),
  ).toBe('utc');
});

it('suggests local times otherwise', async () => {
  // Zurich 10:00 to New York 12:55 takes 8:55 by the local clocks.
  expect(await suggest('17.2.2010;ZRH;JFK;10:00;12:55;8:55')).toBe('local');
  // Within one time zone both add up.
  expect(await suggest('17.2.2010;LSZB;ZRH;09:00;09:30;0:30')).toBe('local');
  expect(await suggest('17.2.2010;ZRH;JFK;09:00;17:55;')).toBe('local');
});
