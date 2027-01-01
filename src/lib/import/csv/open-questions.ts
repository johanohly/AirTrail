import {
  isOptionColumn,
  columnOptions,
  findOption,
  type ValueOption,
} from './value-options';
import { TIME_COLUMNS } from './flight-columns';
import { findCustomField, type CsvColumn } from './match-columns';
import {
  fieldOptions,
  splitOptions,
  type ColumnStyle,
  type CustomField,
} from './read-custom-values';
import {
  durationStyle,
  numberMarks,
  possibleOrders,
  readDate,
  readTime,
  type DateOrder,
} from './read-values';

import { parseDuration } from '#lib/utils/duration-text.ts';

/*
 * What the values of a file leave open, for the user to answer before it is
 * read. Everything here looks at whole columns.
 */

const isTimeColumn = ({ target }: CsvColumn) =>
  target !== null && target in TIME_COLUMNS;

const holdsDates = (column: CsvColumn, fields: readonly CustomField[]) =>
  column.target === 'date' ||
  column.target === 'arrivalDate' ||
  isTimeColumn(column) ||
  findCustomField(column.target, fields)?.fieldType === 'date';

export type DateQuestion = { example: string; orders: DateOrder[] };

/*
 * The order of the dates in each column. A column that leaves it open follows
 * the other columns of the file, and otherwise the user's answer.
 */
export const dateOrders = (
  columns: readonly CsvColumn[],
  fields: readonly CustomField[],
  answer: DateOrder | null,
): {
  orders: Map<number, DateOrder | null>;
  question: DateQuestion | null;
} => {
  const possible = columns
    .filter((column) => holdsDates(column, fields))
    .map((column) => ({
      index: column.index,
      ...possibleOrders(column.values),
    }));
  const settled = new Set(
    possible.flatMap(({ decided, orders }) => (decided ? orders : [])),
  );

  const orders = new Map<number, DateOrder | null>();
  let question: DateQuestion | null = null;
  for (const column of possible) {
    if (!column.example) {
      orders.set(column.index, column.orders[0] ?? null);
      continue;
    }
    const agreeing = column.orders.filter((order) => settled.has(order));
    if (agreeing.length === 1) {
      orders.set(column.index, agreeing[0]!);
      continue;
    }
    question ??= { example: column.example, orders: column.orders };
    orders.set(
      column.index,
      answer && column.orders.includes(answer) ? answer : null,
    );
  }
  return { orders, question };
};

export const columnStyles = (
  columns: readonly CsvColumn[],
  separator: string,
  orders: ReadonlyMap<number, DateOrder | null>,
): Map<number, ColumnStyle> =>
  new Map(
    columns.map(({ index, values }) => [
      index,
      {
        order: orders.get(index) ?? null,
        marks: numberMarks(values, separator),
        durations: durationStyle(values, separator),
      },
    ]),
  );

/** Whether some times don't say themselves which time zone they are in. */
export const hasOpenClock = (columns: readonly CsvColumn[]) =>
  columns.some(
    (column) =>
      isTimeColumn(column) &&
      column.values.some((text) =>
        [
          readTime(text),
          readDate(text, 'dmy')?.clock,
          readDate(text, 'mdy')?.clock,
        ].some((clock) => clock && clock.zone === null),
      ),
  );

/** A duration that goes into a number field, which needs a unit for it. */
export const durationForNumberField = (
  columns: readonly CsvColumn[],
  fields: readonly CustomField[],
): string | null => {
  for (const column of columns) {
    if (findCustomField(column.target, fields)?.fieldType !== 'number')
      continue;
    const example = column.values.find(
      // `0:00` and `1:00` don't show the difference well.
      (text) => text.includes(':') && (parseDuration(text) ?? 0) % 60 > 0,
    );
    const any = column.values.find(
      (text) => text.includes(':') && parseDuration(text) !== null,
    );
    if (any) return example ?? any;
  }
  return null;
};

export type UnmatchedValues = {
  column: CsvColumn;
  /** The select field the values belong to, if it is a custom one. */
  field: CustomField | null;
  options: ValueOption[];
  values: string[];
};

/** Values of fields with options that name none of them. */
export const unmatchedValues = (
  columns: readonly CsvColumn[],
  fields: readonly CustomField[],
  ownReasons: readonly string[],
): UnmatchedValues[] =>
  columns.flatMap((column) => {
    const { target } = column;
    if (!target) return [];
    const field = findCustomField(target, fields) ?? null;
    const multiple = field?.fieldType === 'multi-select';
    if (!isOptionColumn(target) && field?.fieldType !== 'select' && !multiple)
      return [];

    const options = isOptionColumn(target)
      ? columnOptions(target, ownReasons)
      : fieldOptions(field!);
    const texts = multiple
      ? column.values.flatMap((text) => splitOptions(text, options))
      : column.values;
    const values = [...new Set(texts)].filter(
      (text) => !findOption(text, options),
    );
    return values.length ? [{ column, field, options, values }] : [];
  });
