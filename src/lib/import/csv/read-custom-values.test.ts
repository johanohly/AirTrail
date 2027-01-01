import { describe, expect, it } from 'vitest';

import { readCustomValue, type CustomField } from './read-custom-values';
import { durationStyle, numberMarks } from './read-values';

const read = (
  field: Partial<CustomField>,
  text: string,
  {
    column = [text],
    ...context
  }: Partial<Parameters<typeof readCustomValue>[2]> & {
    column?: string[];
  } = {},
) =>
  readCustomValue(
    {
      id: 1,
      key: 'field',
      label: 'Field',
      entityType: 'flight',
      fieldType: 'text',
      options: null,
      validationJson: null,
      ...field,
    },
    text,
    {
      style: {
        order: 'dmy',
        marks: numberMarks(column, ';'),
        durations: durationStyle(column, ';'),
      },
      durationUnit: 'hours',
      findEntity: (type, text) =>
        type === 'airport' && text === 'ZRH' ? { id: 42 } : null,
      ...context,
    },
  );
const select = { fieldType: 'select', options: ['Day', 'Night'] } as const;
const multi = {
  fieldType: 'multi-select',
  options: ['Wifi', 'Tea, coffee'],
} as const;

describe('readCustomValue', () => {
  it.each([
    [{ fieldType: 'text' }, 'Self', 'Self'],
    [{ fieldType: 'number' }, '1,5', 1.5],
    [{ fieldType: 'number' }, '1:33', 1.55],
    [{ fieldType: 'duration' }, '1:33', 93],
    [{ fieldType: 'duration' }, '1,5', 90],
    [{ fieldType: 'duration' }, '0', 0],
    [{ fieldType: 'boolean' }, 'Nein', false],
    [{ fieldType: 'boolean' }, 'x', true],
    [{ fieldType: 'date' }, '17.2.2010', '2010-02-17'],
    [{ fieldType: 'airport' }, 'ZRH', 42],
    [select, 'night', 'Night'],
    [multi, 'wifi; Tea, coffee', ['Wifi']],
    [multi, 'Tea, coffee', ['Tea, coffee']],
  ] as const)('reads %o from "%s"', (field, text, value) => {
    expect(read(field as Partial<CustomField>, text).value).toEqual(value);
  });

  it('saves minutes in a number field when asked to', () => {
    expect(
      read({ fieldType: 'number' }, '1:33', { durationUnit: 'minutes' }).value,
    ).toBe(93);
  });

  it.each([
    [{ fieldType: 'number' }, 'n/a', "“n/a” isn't a number"],
    [{ fieldType: 'duration' }, 'n/a', "“n/a” isn't a duration"],
    [
      { fieldType: 'duration' },
      '93',
      "“93” doesn't say whether it's hours or minutes. Write it like 1:33",
    ],
    [{ fieldType: 'boolean' }, 'maybe', "“maybe” isn't yes or no"],
    [{ fieldType: 'date' }, '30.2.2010', "“30.2.2010” isn't a date"],
    [
      { fieldType: 'airport' },
      'XXX',
      "AirTrail doesn't know the airport “XXX”",
    ],
    [select, 'Dusk', "“Dusk” isn't an option"],
    [
      { fieldType: 'number', validationJson: { max: 10 } },
      '15',
      '“15” must be at most 10',
    ],
    [
      { fieldType: 'text', validationJson: { regex: '^[A-Z]+$' } },
      'abc',
      '“abc” does not match the required pattern',
    ],
  ] as const)('says why %o cannot hold "%s"', (field, text, problem) => {
    expect(read(field as Partial<CustomField>, text)).toEqual({
      value: null,
      problems: [problem],
    });
  });

  it('reads whole hours in a column of decimal hours', () => {
    expect(
      read({ fieldType: 'duration' }, '2', { column: ['2', '1.5'] }).value,
    ).toBe(120);
  });

  it('uses the options chosen for other values', () => {
    const choices = { Dusk: 'Night', Dawn: null, Noon: 'Gone' };
    expect(read(select, 'Dusk', { choices })).toEqual({
      value: 'Night',
      problems: [],
    });
    // Left empty on purpose.
    expect(read(select, 'Dawn', { choices })).toEqual({
      value: null,
      problems: [],
    });
    expect(read(select, 'Noon', { choices }).problems).toHaveLength(1);
    expect(read(select, 'constructor', { choices }).problems).toHaveLength(1);
  });

  it('keeps the options it knows and names the others', () => {
    expect(read(multi, 'Wifi; Lounge')).toEqual({
      value: ['Wifi'],
      problems: ["“Lounge” isn't an option"],
    });
  });

  it('leaves a required field empty', () => {
    expect(
      read({ fieldType: 'select', options: ['A'] }, 'B', {
        choices: { B: null },
      }),
    ).toEqual({ value: null, problems: [] });
  });
});
