import { describe, expect, it } from 'vitest';

import { matchColumns } from './match-columns';
import {
  dateOrders,
  durationForNumberField,
  hasOpenClock,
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

describe('dateOrders', () => {
  const booked = [field(1, 'Booked', 'date')];

  it('asks about dates that every row leaves open', () => {
    const columns = match('Date;From\n03/04/2010;ZRH\n05/06/2010;ZRH');
    expect(dateOrders(columns, [], null)).toEqual({
      orders: new Map([[0, null]]),
      question: { example: '03/04/2010', orders: ['dmy', 'mdy'] },
    });
    expect(dateOrders(columns, [], 'mdy').orders.get(0)).toBe('mdy');
  });

  it('lets another column of the file settle it', () => {
    const columns = match('Date;Booked\n03/04/2010;23/03/2010', booked);
    const { orders, question } = dateOrders(columns, booked, null);
    expect(question).toBeNull();
    expect([...orders.values()]).toEqual(['dmy', 'dmy']);
  });

  it('takes no hint from dates that read the same in any order', () => {
    for (const other of ['2010-03-23', '5/5/2010', '23 March 2010']) {
      const columns = match(`Date;Booked\n03/04/2010;${other}`, booked);
      expect(dateOrders(columns, booked, null).question).not.toBeNull();
    }
  });

  it('ignores an answer that does not fit the column', () => {
    const columns = match('Date;From\n03/04/2010;ZRH');
    expect(dateOrders(columns, [], 'ymd').orders.get(0)).toBeNull();
  });
});

it('asks for a time zone only when some times have none', () => {
  expect(hasOpenClock(match('Departure\n07:10'))).toBe(true);
  expect(hasOpenClock(match('Departure\n17.2.2010 7:10 PM'))).toBe(true);
  expect(hasOpenClock(match('Departure\n07:10Z'))).toBe(false);
  expect(hasOpenClock(match('Departure\n2010-02-17T07:10:00+01:00'))) //
    .toBe(false);
  expect(hasOpenClock(match('Departure\nZRH'))).toBe(false);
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
