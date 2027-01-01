import { TIME_COLUMNS } from './flight-columns';
import { findCustomField, type CsvColumn } from './match-columns';
import type { CustomField } from './read-custom-values';
import {
  decimalMarks,
  hasDecimalHours,
  possibleOrders,
  type DateOrder,
  type DecimalMarks,
} from './read-values';

/** How the values of one column are written. */
export type ColumnFormat = {
  order: DateOrder | null;
  marks: DecimalMarks;
  /** Its durations are decimal hours. */
  inHours: boolean;
};

export const isTimeColumn = ({ target }: CsvColumn) =>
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

export const columnFormats = (
  columns: readonly CsvColumn[],
  separator: string,
  orders: ReadonlyMap<number, DateOrder | null>,
): Map<number, ColumnFormat> =>
  new Map(
    columns.map(({ index, values }) => {
      const marks = decimalMarks(values, separator);
      const inHours = hasDecimalHours(values, marks);
      return [index, { order: orders.get(index) ?? null, marks, inHours }];
    }),
  );
