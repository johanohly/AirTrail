import {
  isOptionColumn,
  columnOptions,
  findOption,
  type ValueOption,
} from './value-options';
import { isTimeColumn } from './column-formats';
import { findCustomField, type CsvColumn } from './match-columns';
import {
  fieldOptions,
  splitOptions,
  type CustomField,
} from './read-custom-values';
import { readAnyDate, readTime } from './read-values';

import { parseDuration } from '#lib/utils/duration-text.ts';

/*
 * What the values of a file leave open, for the user to answer before it is
 * read. Everything here looks at whole columns.
 */

/** Whether some times don't say themselves which time zone they are in. */
export const hasTimesWithoutZone = (columns: readonly CsvColumn[]) =>
  columns.some(
    (column) =>
      isTimeColumn(column) &&
      column.values.some((text) => {
        const clock = readTime(text) ?? readAnyDate(text)?.clock;
        return clock?.zone === null;
      }),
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
