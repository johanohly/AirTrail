import type { Kysely } from 'kysely';
import { sql } from 'kysely';

import type { DB } from '#lib/db/schema.d.ts';
import type { EntityType } from '#lib/utils/custom-fields.ts';

export type CustomFieldValueRow = {
  entityType: EntityType;
  entityId: string;
  fieldId: number;
  value: unknown;
};

/** Keeps a query below the 65,535 parameters Postgres takes. */
const ROWS_PER_QUERY = 5000;

const inChunks = <Row>(rows: readonly Row[]) =>
  Array.from({ length: Math.ceil(rows.length / ROWS_PER_QUERY) }, (_, index) =>
    rows.slice(index * ROWS_PER_QUERY, (index + 1) * ROWS_PER_QUERY),
  );

const insertValues = (db: Kysely<DB>, rows: readonly CustomFieldValueRow[]) =>
  db.insertInto('customFieldValue').values(
    rows.map(({ value, ...row }) => ({
      ...row,
      value: sql`${JSON.stringify(value)}::jsonb`,
      updatedAt: new Date(),
    })),
  );

/** Saves values, each for a field and entity that occurs once in `rows`. */
export const writeCustomFieldValues = async (
  db: Kysely<DB>,
  rows: readonly CustomFieldValueRow[],
) => {
  for (const chunk of inChunks(rows)) {
    await insertValues(db, chunk)
      .onConflict((oc) =>
        oc.columns(['fieldId', 'entityType', 'entityId']).doUpdateSet((eb) => ({
          value: eb.ref('excluded.value'),
          updatedAt: eb.ref('excluded.updatedAt'),
        })),
      )
      .execute();
  }
};

/**
 * Saves only the values of fields that are still empty, and returns whose they
 * are. The database decides, so a value saved a moment ago is safe too.
 */
export const fillCustomFieldValues = async (
  db: Kysely<DB>,
  rows: readonly CustomFieldValueRow[],
) => {
  const filled: Pick<CustomFieldValueRow, 'entityType' | 'entityId'>[] = [];
  for (const chunk of inChunks(rows)) {
    const inserted = await insertValues(db, chunk)
      .onConflict((oc) =>
        oc.columns(['fieldId', 'entityType', 'entityId']).doNothing(),
      )
      .returning(['entityType', 'entityId'])
      .execute();
    filled.push(...inserted);
  }
  return filled;
};

export const deleteCustomFieldValues = async (
  db: Kysely<DB>,
  rows: readonly Omit<CustomFieldValueRow, 'value'>[],
) => {
  for (const chunk of inChunks(rows)) {
    await db
      .deleteFrom('customFieldValue')
      .where(({ eb, refTuple, tuple }) =>
        eb(
          refTuple('fieldId', 'entityType', 'entityId'),
          'in',
          chunk.map(({ fieldId, entityType, entityId }) =>
            tuple(fieldId, entityType, entityId),
          ),
        ),
      )
      .execute();
  }
};
