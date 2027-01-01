import { expect, it } from 'vitest';

import { mergeBackupFields } from './merge-fields';
import { noBackupFields, type BackupFields } from './model';

const backup = (flights: number[], values: string[]) =>
  ({
    ...noBackupFields(),
    fields: [{ id: 1 }],
    missing: [{ id: 'flight:meal', flights }],
    missingOptions: [{ id: 'flight:rules', values, flights }],
    problems: [{ label: 'Pitch', message: 'No', flights }],
  }) as unknown as BackupFields;

it('asks once about a field that two backups share, for the flights of both', () => {
  const first = backup([0, 2], ['IFR']);
  const merged = mergeBackupFields([
    { backupFields: first, offset: 0 },
    { offset: 3 },
    { backupFields: backup([1], ['IFR', 'VFR']), offset: 5 },
  ]);
  expect(merged.fields).toHaveLength(1);
  expect(merged.missing).toEqual([{ id: 'flight:meal', flights: [0, 2, 6] }]);
  expect(merged.missingOptions).toEqual([
    { id: 'flight:rules', values: ['IFR', 'VFR'], flights: [0, 2, 6] },
  ]);
  expect(merged.problems.map(({ flights }) => flights)).toEqual([[0, 2], [6]]);
  expect(first.missing[0]?.flights).toEqual([0, 2]);
});

it.each([false, true])(
  'takes what a newer backup says over the guess for an older one (newer first: %s)',
  (isNewerFirst) => {
    const missing = (isSuggested: boolean, fieldType: string) =>
      ({
        ...noBackupFields(),
        missing: [
          {
            id: 'flight:night',
            isSuggested,
            definition: { fieldType },
            flights: [0],
          },
        ],
      }) as unknown as BackupFields;
    const files = [
      { backupFields: missing(true, 'number'), offset: 0 },
      { backupFields: missing(false, 'duration'), offset: 1 },
    ];
    const merged = mergeBackupFields(isNewerFirst ? files.toReversed() : files);
    expect(merged.missing).toMatchObject([
      { isSuggested: false, definition: { fieldType: 'duration' } },
    ]);
    expect(merged.missing[0]?.flights.toSorted((a, b) => a - b)).toEqual([
      0, 1,
    ]);
  },
);
