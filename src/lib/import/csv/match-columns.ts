import {
  FLIGHT_COLUMNS,
  TIME_COLUMNS,
  type ColumnKind,
  type FlightColumnId,
  type TimeColumnId,
} from './flight-columns';
import { columnOptions, findOption } from './value-options';
import type { CsvRow, CsvTable } from './read-table';
import {
  decimalMarks,
  plainText,
  readAnyDate,
  readMonth,
  readNumber,
  readTime,
  readYesNo,
} from './read-values';

import type {
  CustomFieldDefinition,
  FieldType,
} from '#lib/utils/custom-fields.ts';
import { parseDuration } from '#lib/utils/duration-text.ts';

/** What a column is imported as: a flight field or a custom field. */
export type ColumnTarget = FlightColumnId | `custom:${number}`;

export type CsvColumn = {
  index: number;
  name: string;
  /** Every value that occurs, once and in the order of the file. */
  values: string[];
  target: ColumnTarget | null;
};

export const customTarget = (field: Pick<CustomFieldDefinition, 'id'>) =>
  `custom:${field.id}` as const;

export const findCustomField = <
  Field extends Pick<CustomFieldDefinition, 'id'>,
>(
  target: ColumnTarget | null,
  fields: readonly Field[],
) => fields.find((field) => customTarget(field) === target);

/** Enough values to tell what a column holds, also in a long file. */
const SAMPLE = 200;

const share = (values: readonly string[], test: (text: string) => boolean) => {
  const sample = values.slice(0, SAMPLE);
  return sample.length ? sample.filter(test).length / sample.length : 0;
};

const isNumber = (text: string) => /^[+-]?\d+(?:[.,]\d+)?$/.test(text);
const isTime = (text: string) =>
  readTime(text) !== null || Boolean(readAnyDate(text)?.clock);
const isWhole = (text: string, max: number) =>
  /^\d{1,4}$/.test(text) && Number(text) >= 1 && Number(text) <= max;

const SEAT_TYPES = columnOptions('seat');

const KIND_TESTS: Record<ColumnKind, (text: string) => boolean> = {
  date: (text) => readAnyDate(text) !== null,
  day: (text) => isWhole(text, 31),
  month: (text) => readMonth(text) !== null,
  year: (text) => /^(?:\d{2}|\d{4})$/.test(text),
  time: isTime,
  duration: (text) => parseDuration(text) !== null || isNumber(text),
  place: (text) =>
    !isTime(text) && !isNumber(text) && readAnyDate(text) === null,
  seatType: (text) => findOption(text, SEAT_TYPES) !== null,
  text: () => true,
};

const CODE = /^[A-Z]{3,4}(?=$|[\s,(/])/;
const CODE_PAIR = /^[A-Z]{3,4}\s?[-–/>→]\s?[A-Z]{3,4}$/;
const AIRCRAFT_TYPE = /^[A-Z]\d{1,3}[A-Z]{0,2}$/;
const FLIGHT_NUMBER = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d{1,4}$/;
const REGISTRATION = /^(?:[A-Z0-9]{1,2}-[A-Z0-9]{3,5}|N\d{1,5}[A-Z]{0,2})$/;

/** What columns without names hold, in the order files commonly have them. */
const VALUE_MATCHES: readonly [FlightColumnId[], (text: string) => boolean][] =
  [
    [['date'], (text) => readAnyDate(text) !== null],
    [['route'], (text) => CODE_PAIR.test(text)],
    [['from', 'to'], (text) => CODE.test(text) && !CODE_PAIR.test(text)],
    [['departure', 'arrival'], (text) => /^\d{1,2}:\d{2}/.test(text)],
    [['aircraft'], (text) => AIRCRAFT_TYPE.test(text)],
    [['aircraftReg'], (text) => REGISTRATION.test(text)],
    [['flightNumber'], (text) => FLIGHT_NUMBER.test(text)],
  ];

const hasTimesOfDay = (values: readonly string[]) =>
  values.some((text) => {
    const time = readAnyDate(text)?.clock?.time;
    return time !== undefined && time !== '00:00:00';
  });

const TOTALS =
  /^(?:sub ?)?(?:totals?|sum|summe|gesamt|ubertrag|somme|suma|i alt|brought forward|carried forward)\b/;

/** Sums below the flights would make a column look used that isn't. */
const isTotalsRow = ({ cells }: CsvRow) =>
  TOTALS.test(plainText(cells.find(Boolean) ?? ''));

/** The different values of each column, in the order of the file. */
const columnValues = ({ names, rows }: CsvTable): string[][] => {
  const values = names.map(() => new Set<string>());
  for (const row of rows) {
    if (isTotalsRow(row)) continue;
    for (const [index, seen] of values.entries())
      if (row.cells[index]) seen.add(row.cells[index]);
  }
  return values.map((seen) => [...seen]);
};

const isTaken = (columns: readonly CsvColumn[], target: ColumnTarget) =>
  columns.some((column) => column.target === target);

const matchByValues = (columns: readonly CsvColumn[]) => {
  for (const [targets, test] of VALUE_MATCHES) {
    const open = columns.filter(
      (column) => !column.target && share(column.values, test) >= 0.8,
    );
    for (const [position, target] of targets.entries())
      if (open[position]) open[position].target = target;
  }
};

/** Custom fields come first, since their names are the user's own. */
const matchByName = (
  columns: readonly CsvColumn[],
  fields: readonly Pick<CustomFieldDefinition, 'id' | 'key' | 'label'>[],
) => {
  for (const column of columns) {
    const name = plainText(column.name);
    const field = fields.find(
      (field) =>
        !isTaken(columns, customTarget(field)) &&
        [field.label, field.key].some((text) => plainText(text) === name),
    );
    if (name && field) column.target = customTarget(field);
  }
  for (const column of columns) {
    if (column.target) continue;
    const name = plainText(column.name);
    const match = FLIGHT_COLUMNS.find(
      ({ id, label, names, kind }) =>
        !isTaken(columns, id) &&
        (names.includes(name) || plainText(label) === name) &&
        share(column.values, KIND_TESTS[kind]) >= 0.5,
    );
    if (match) column.target = match.id;
  }
};

/** Every column of a file, matched to what its name and values say it is. */
export const matchColumns = (
  table: CsvTable,
  fields: readonly Pick<CustomFieldDefinition, 'id' | 'key' | 'label'>[],
): CsvColumn[] => {
  const values = columnValues(table);
  const columns = table.names.map((name, index): CsvColumn => ({
    index,
    name,
    values: values[index]!,
    target: null,
  }));
  // A column without values has nothing to import.
  const filled = columns.filter((column) => column.values.length);
  if (!table.hasHeader) {
    matchByValues(filled);
    return columns;
  }
  matchByName(filled, fields);

  const retarget = (from: FlightColumnId, to: FlightColumnId) => {
    const column = columns.find(({ target }) => target === from);
    if (column && !isTaken(columns, to)) column.target = to;
  };
  // A file with only scheduled times has nothing better to show.
  retarget('departureScheduled', 'departure');
  retarget('arrivalScheduled', 'arrival');
  const date = columns.find(({ target }) => target === 'date');
  if (date && hasTimesOfDay(date.values)) retarget('date', 'departure');
  return columns;
};

/** A field takes one column. Only the note adds several up. */
export const takesSeveral = (target: ColumnTarget | null) => target === 'note';

/** Gives a field to a column, which takes it from any other. */
export const assignTarget = (
  columns: readonly CsvColumn[],
  index: number,
  target: ColumnTarget | null,
): CsvColumn[] =>
  columns.map((column) => {
    if (column.index === index) return { ...column, target };
    return target !== null && !takesSeveral(target) && column.target === target
      ? { ...column, target: null }
      : column;
  });

/** Time columns before the flight that also hold its date. */
export const isDatedTime = ({ target, values }: CsvColumn) =>
  target !== null &&
  target in TIME_COLUMNS &&
  TIME_COLUMNS[target as TimeColumnId] === 'departure' &&
  share(values, (text) => readAnyDate(text) !== null) >= 0.5;

/** What every flight needs and no column has yet. */
export const missingColumns = (columns: readonly CsvColumn[]): string[] => {
  const has = (...ids: FlightColumnId[]) =>
    ids.every((id) => columns.some(({ target }) => target === id));
  const missing: string[] = [];
  if (
    !has('date') &&
    !has('day', 'month', 'year') &&
    !columns.some(isDatedTime)
  )
    missing.push('the date');
  if (!has('from') && !has('route')) missing.push('the departure airport');
  if (!has('to') && !has('route')) missing.push('the arrival airport');
  return missing;
};

/** The type for a new custom field that holds these values. */
export const suggestFieldType = (
  values: readonly string[],
  separator: string,
): FieldType => {
  const most = (test: (text: string) => boolean) => share(values, test) >= 0.8;
  const marks = decimalMarks(values, separator);
  if (most((text) => readNumber(text, marks) !== null)) return 'number';
  if (most((text) => parseDuration(text) !== null)) return 'duration';
  if (most((text) => readYesNo(text) !== null)) return 'boolean';
  if (most((text) => readAnyDate(text) !== null)) return 'date';
  return values.some((text) => text.length > 100 || text.includes('\n'))
    ? 'textarea'
    : 'text';
};
