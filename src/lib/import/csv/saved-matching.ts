import { z } from 'zod';

import {
  customTarget,
  findCustomField,
  takesSeveral,
  type ColumnTarget,
  type CsvColumn,
} from './match-columns';
import { isFlightColumnId } from './flight-columns';
import type { CsvAnswers } from './read-flights';
import type { CsvTable } from './read-table';

import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

type Field = Pick<CustomFieldDefinition, 'id' | 'label' | 'key'>;

const storageKey = (userId: string) => `airtrail:csv-matching:${userId}`;
/** Files with other columns than these push out the oldest. */
const MAX_SAVED = 20;

const answersSchema = z.object({
  order: z.enum(['dmy', 'mdy', 'ymd']).nullable(),
  timesIn: z.enum(['local', 'utc']),
  durationUnit: z.enum(['hours', 'minutes']),
  choices: z.record(z.string(), z.record(z.string(), z.string().nullable())),
}) satisfies z.ZodType<CsvAnswers>;

const savedSchema = z.array(
  z.object({
    names: z.array(z.string()),
    targets: z.array(z.string().nullable()),
    /** The custom fields there were, to notice new ones. */
    fields: z.array(z.number()),
    answers: answersSchema,
  }),
);
type Saved = z.infer<typeof savedSchema>[number];

/** Stands for a column that was empty, where nobody chose a target. */
const UNDECIDED = '';

const readAll = (userId: string): Saved[] => {
  try {
    const stored = localStorage.getItem(storageKey(userId));
    const parsed = savedSchema.safeParse(JSON.parse(stored ?? '[]'));
    return parsed.success ? parsed.data : [];
  } catch {
    // Storage can be unavailable, e.g. in private mode.
    return [];
  }
};

const sameNames = (saved: Saved, names: readonly string[]) =>
  saved.names.length === names.length &&
  saved.names.every((name, index) => name === names[index]);

/** Remembers the matching for the next file with the same column names. */
export const saveMatching = (
  userId: string,
  { hasHeader, names }: Pick<CsvTable, 'hasHeader' | 'names'>,
  columns: readonly CsvColumn[],
  fields: readonly Field[],
  answers: CsvAnswers,
): void => {
  // "Column 1" and "Column 2" say nothing about what a file holds.
  if (!hasHeader) return;
  const saved: Saved = {
    names: [...names],
    targets: columns.map(({ target, values }) =>
      target === null && !values.length ? UNDECIDED : target,
    ),
    fields: fields.map(({ id }) => id),
    answers,
  };
  const others = readAll(userId).filter((entry) => !sameNames(entry, names));
  try {
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify([saved, ...others].slice(0, MAX_SAVED)),
    );
  } catch {
    // Storage can be unavailable, e.g. in private mode.
  }
};

const isTarget = (
  target: string,
  fields: readonly Field[],
): target is ColumnTarget =>
  isFlightColumnId(target) ||
  fields.some((field) => customTarget(field) === target);

/*
 * The columns as they were matched the last time, or null for a file with new
 * column names. `columns` are the ones matched automatically, which decide
 * what nobody has chosen yet: columns that were empty, and custom fields that
 * didn't exist. Someone who had to wait for a field gets it by importing the
 * file again.
 */
export const applySavedMatching = (
  userId: string,
  { hasHeader, names }: Pick<CsvTable, 'hasHeader' | 'names'>,
  columns: readonly CsvColumn[],
  fields: readonly Field[],
): { columns: CsvColumn[]; answers: CsvAnswers } | null => {
  if (!hasHeader) return null;
  const saved = readAll(userId).find((entry) => sameNames(entry, names));
  if (!saved) return null;

  const isNewField = (target: ColumnTarget | null) => {
    const field = findCustomField(target, fields);
    return field !== undefined && !saved.fields.includes(field.id);
  };
  const chosen = columns.map((column, index) => {
    const target = saved.targets[index] ?? null;
    const leftOut = target === null || target === 'note';
    if (target === UNDECIDED || (leftOut && isNewField(column.target)))
      return { column, target: column.target, automatic: true };
    return {
      column,
      // A field can have been deleted since.
      target: target !== null && isTarget(target, fields) ? target : null,
      automatic: false,
    };
  });
  const taken = new Set(
    chosen.flatMap(({ target, automatic }) => (automatic ? [] : [target])),
  );
  return {
    columns: chosen.map(({ column, target, automatic }) => ({
      ...column,
      target:
        automatic && !takesSeveral(target) && taken.has(target) ? null : target,
    })),
    answers: saved.answers,
  };
};
