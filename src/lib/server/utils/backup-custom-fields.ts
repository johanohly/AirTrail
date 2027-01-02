import { sql, type Selectable } from 'kysely';

import { db } from '#lib/db/index.ts';
import type { custom_field_definition } from '#lib/db/schema.d.ts';
import {
  hasOptions,
  isEntityType,
  normalizeOptions,
  type CustomFieldValidation,
  type EntityType,
} from '#lib/utils/custom-fields.ts';
import { omit } from '#lib/utils/other.ts';
import type { BackupCustomField } from '#lib/zod/custom-field.ts';

type Definition = Omit<
  Selectable<custom_field_definition>,
  'createdAt' | 'updatedAt'
>;
type ValueRow = {
  fieldId: number;
  entityType: EntityType;
  entityId: string;
  value: unknown;
};
/** The airport, airline or aircraft with an id, if it still exists. */
type FindEntity = (fieldType: string, id: number) => object | undefined;

/*
 * The custom fields of a backup: what the fields are, and the values of each
 * flight and passenger by field key. Airports, airlines and aircraft are
 * written out, as their ids mean nothing on another instance.
 */
export const describeCustomFields = (
  definitions: readonly Definition[],
  rows: readonly ValueRow[],
  findEntity: FindEntity,
  { withInactive }: { withInactive: boolean },
) => {
  const byId = new Map(definitions.map((field) => [field.id, field]));
  const writeOut = ({ fieldType }: Definition, value: unknown) =>
    isEntityType(fieldType) && typeof value === 'number'
      ? (findEntity(fieldType, value) ?? value)
      : value;

  const values = new Map<string, Record<string, unknown>>();
  for (const { fieldId, entityType, entityId, value } of rows) {
    const field = byId.get(fieldId);
    if (!field) continue;
    const owner = `${entityType}:${entityId}`;
    // Without a prototype, as `__proto__` is a valid key.
    const own = values.get(owner) ?? Object.create(null);
    own[field.key] = writeOut(field, value);
    values.set(owner, own);
  }

  return {
    definitions: definitions
      .filter(({ active }) => active || withInactive)
      .map((field): BackupCustomField => ({
        entityType: field.entityType,
        key: field.key,
        label: field.label,
        description: field.description,
        fieldType: field.fieldType,
        required: field.required,
        active: field.active,
        order: field.order,
        options: hasOptions(field.fieldType)
          ? normalizeOptions(field.options)
          : null,
        defaultValue: writeOut(field, field.defaultValue),
        validation: field.validationJson as CustomFieldValidation | null,
      })),
    /** For spreading into a flight or passenger, which may have no values. */
    valuesOf: (entityType: EntityType, id: number) => {
      const customFields = values.get(`${entityType}:${id}`);
      return customFields ? { customFields } : {};
    },
  };
};

const loadEntities = async (
  table: 'airport' | 'airline' | 'aircraft',
  ids: number[],
) => {
  if (!ids.length) return new Map<number, object>();
  const found = await db
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', ids)
    .execute();
  return new Map<number, object>(
    found.map((entity) => [entity.id, omit(entity, ['id'])]),
  );
};

export const loadBackupCustomFields = async (
  owners: Record<EntityType, number[]>,
  options: { withInactive: boolean },
) => {
  // One array parameter, as a parameter for each id has a limit in Postgres.
  const loadValues = (entityType: EntityType) =>
    db
      .selectFrom('customFieldValue')
      .select(['fieldId', 'entityType', 'entityId', 'value'])
      .where('entityType', '=', entityType)
      .where(
        'entityId',
        '=',
        sql<string>`any(${owners[entityType].map(String)}::text[])`,
      )
      .execute();
  const rows = (
    await Promise.all([loadValues('flight'), loadValues('flight_passenger')])
  ).flat();
  const used = [...new Set(rows.map(({ fieldId }) => fieldId))];
  const definitions = used.length
    ? await db
        .selectFrom('customFieldDefinition')
        .select([
          'id',
          'entityType',
          'key',
          'label',
          'description',
          'fieldType',
          'required',
          'active',
          'order',
          'defaultValue',
          'options',
          'validationJson',
        ])
        .where('id', 'in', used)
        .orderBy('entityType')
        .orderBy('order')
        .orderBy('label')
        .execute()
    : [];

  const typeOf = new Map(
    definitions.map(({ id, fieldType }) => [id, fieldType]),
  );
  const idsOf = (type: string) => [
    ...new Set(
      [
        ...rows.map(({ fieldId, value }) => ({
          fieldType: typeOf.get(fieldId),
          value,
        })),
        ...definitions.map(({ fieldType, defaultValue }) => ({
          fieldType,
          value: defaultValue,
        })),
      ].flatMap(({ fieldType, value }) =>
        fieldType === type && typeof value === 'number' ? [value] : [],
      ),
    ),
  ];
  const [airports, airlines, aircraft] = await Promise.all([
    loadEntities('airport', idsOf('airport')),
    loadEntities('airline', idsOf('airline')),
    loadEntities('aircraft', idsOf('aircraft')),
  ]);
  const entities = new Map<string, Map<number, object>>([
    ['airport', airports],
    ['airline', airlines],
    ['aircraft', aircraft],
  ]);
  return describeCustomFields(
    definitions,
    rows,
    (type, id) => entities.get(type)?.get(id),
    options,
  );
};
