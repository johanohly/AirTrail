import { expect, it } from 'vitest';

import { matchColumns } from './match-columns';
import {
  durationForNumberField,
  hasTimesWithoutZone,
  unmatchedValues,
} from './open-questions';
import type { CustomField } from './read-custom-values';
import { readTable } from './read-table';

const field = (
  id: number,
  label: string,
  fieldType: CustomField['fieldType'],
  options: string[] | null = null,
): CustomField => ({
  id,
  key: label.toLowerCase(),
  label,
  entityType: 'flight',
  fieldType,
  options,
  validationJson: null,
});
const match = (content: string, fields: CustomField[] = []) =>
  matchColumns(readTable(content), fields);

it('asks for a time zone only when some times have none', () => {
  expect(hasTimesWithoutZone(match('Departure\n07:10'))).toBe(true);
  expect(hasTimesWithoutZone(match('Departure\n17.2.2010 7:10 PM'))).toBe(true);
  expect(hasTimesWithoutZone(match('Departure\n07:10Z'))).toBe(false);
  expect(hasTimesWithoutZone(match('Departure\n2010-02-17T07:10:00+01:00'))) //
    .toBe(false);
  expect(hasTimesWithoutZone(match('Departure\nZRH'))).toBe(false);
});

it('finds durations that go into a number field', () => {
  const numbers = [field(1, 'Night', 'number')];
  const columns = match('Night\n1:00\n1:33', numbers);
  expect(durationForNumberField(columns, numbers)).toBe('1:33');
  expect(durationForNumberField(match('Night\n1:00', numbers), numbers)) //
    .toBe('1:00');
  const durations = [field(1, 'Night', 'duration')];
  expect(durationForNumberField(columns, durations)).toBeNull();
});

it('lists the values that are not an option', () => {
  const fields = [
    field(1, 'Rules', 'select', ['VFR', 'IFR']),
    field(2, 'Extras', 'multi-select', ['Wifi']),
  ];
  const columns = match(
    'Rules;Extras;Class;Reason\nvfr;Wifi, Meal;Eco;Errand\nY;Meal;Upper;Work',
    fields,
  );
  expect(
    unmatchedValues(columns, fields, []).map(({ column, values }) => [
      column.name,
      values,
    ]),
  ).toEqual([
    ['Rules', ['Y']],
    ['Extras', ['Meal']],
    ['Class', ['Upper']],
    ['Reason', ['Errand']],
  ]);
});
