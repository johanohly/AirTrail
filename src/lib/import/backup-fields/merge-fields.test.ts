import { expect, it } from 'vitest';

import { mergeBackupFields } from './merge-fields';
import { noBackupFields, type BackupFields } from './model';

const backup = (flights: number[], values: string[]): BackupFields => ({
  ...noBackupFields(),
  fields: [{ id: 1 }] as BackupFields['fields'],
  missing: [{ id: 'flight:meal', flights }] as BackupFields['missing'],
  missingOptions: [
    { id: 'flight:rules', values, flights },
  ] as BackupFields['missingOptions'],
  problems: [{ label: 'Pitch', message: 'No', flights }],
});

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
