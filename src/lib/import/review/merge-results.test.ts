import { expect, it } from 'vitest';

import { createEmptyImportUnknowns, type ProcessResult } from '../model';

import { codeOf, mergeResults } from './merge-results';

import type { CreateFlight } from '#lib/db/types.ts';

const result = (
  notes: string[],
  rest: Partial<ProcessResult> = {},
): ProcessResult => ({
  flights: notes.map((note) => ({ note }) as CreateFlight),
  flightCodes: notes.map((note) => ({ from: note })),
  unknowns: createEmptyImportUnknowns(),
  exportedUsers: [],
  ...rest,
});

it('keeps every flight with its codes, its file and its row', () => {
  const problem = { row: 3, message: 'No date.', skipped: true };
  const merged = mergeResults([
    result(['a', 'b'], { skippedRows: 2 }),
    result(['c'], { flightRows: [7], rowProblems: [problem] }),
  ]);
  expect(merged.flights.map(({ note }) => note)).toEqual(['a', 'b', 'c']);
  expect(merged.flightCodes).toEqual([
    { from: 'a' },
    { from: 'b' },
    { from: 'c' },
  ]);
  expect(merged.places).toEqual([
    { file: 0, row: null },
    { file: 0, row: null },
    { file: 1, row: 7 },
  ]);
  expect(merged.unread).toEqual([
    { rowProblems: [], skippedRows: 2 },
    { rowProblems: [problem], skippedRows: 0 },
  ]);
});

it('joins a code that several files share, and points at the right flights', () => {
  const unknown = (airports: Record<string, number[]>) => ({
    unknowns: { ...createEmptyImportUnknowns(), airports },
  });
  const first = result(['a', 'b'], unknown({ THF: [1] }));
  const second = result(['c', 'd'], unknown({ THF: [0], SXF: [1] }));
  expect(mergeResults([first, second]).unknowns.airports).toEqual({
    THF: [1, 2],
    SXF: [3],
  });
  // The files can be read again, so their own lists stay as they are.
  expect(first.unknowns.airports).toEqual({ THF: [1] });
});

it('is empty without files', () => {
  expect(mergeResults([])).toMatchObject({ flights: [], places: [] });
});

it('joins codes that are also the names of object properties', () => {
  const unknowns = createEmptyImportUnknowns();
  Object.assign(unknowns.airports, { constructor: [0] });
  const merged = mergeResults([result(['a'], { unknowns })]);
  expect(Object.entries(merged.unknowns.airports)).toEqual([
    ['constructor', [0]],
  ]);
});

it.each([
  [{ iata: 'CPH', icao: 'EKCH' }, 'CPH'],
  [{ iata: null, icao: 'EKYT' }, 'EKYT'],
  [null, 'THF'],
])('calls the airport %j %s', (from, code) => {
  const flights = [{ from } as CreateFlight];
  expect(codeOf({ flights, flightCodes: [{ from: 'THF' }] }, 0, 'from')).toBe(
    code,
  );
  expect(codeOf({ flights, flightCodes: [{}] }, 0, 'to')).toBe('unknown');
});
