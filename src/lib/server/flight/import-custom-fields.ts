import type { Kysely, Transaction } from 'kysely';

import { passengerKey, type FlightImportMode } from './import-matching';

import type { CreatedFlightIds } from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import {
  assertCustomFieldValue,
  CustomFieldValidationError,
  listActiveDefinitions,
  toJsonb,
} from '#lib/server/utils/custom-fields.ts';
import {
  isCustomFieldValueEmpty,
  type EntityType,
} from '#lib/utils/custom-fields.ts';

type Values = Record<string, unknown>;

/** The values a file has for one flight or passenger, by field key. */
type ImportedValues = {
  flightId: number;
  entityType: EntityType;
  entityId: number;
  values: Values | undefined;
};

const hasValues = (values: Values | undefined): values is Values =>
  values !== undefined &&
  Object.values(values).some((value) => !isCustomFieldValueEmpty(value));

/** Whether an import has custom fields at all. Most don't. */
export const hasCustomFields = (flight: CreateFlight) =>
  hasValues(flight.customFields) ||
  flight.passengers.some(({ customFields }) => hasValues(customFields));

/** The values for flights that were just created, with all their passengers. */
export const valuesOfNewFlights = (
  flights: readonly CreateFlight[],
  created: readonly CreatedFlightIds[],
): ImportedValues[] =>
  flights.flatMap((flight, index) => {
    const { id: flightId, passengerIds } = created[index]!;
    return [
      {
        flightId,
        entityType: 'flight' as const,
        entityId: flightId,
        values: flight.customFields,
      },
      ...flight.passengers.map((passenger, position) => ({
        flightId,
        entityType: 'flight_passenger' as const,
        entityId: passengerIds[position]!,
        values: passenger.customFields,
      })),
    ];
  });

/*
 * The values for a flight that was there already. A personal import fills a
 * flight only while the importing user is on it, and only that user's own
 * passenger fields.
 */
export const valuesOfStoredFlight = (
  flightId: number,
  flight: CreateFlight,
  passengers: readonly {
    id: number;
    userId: string | null;
    guestName: string | null;
  }[],
  { userId, mode }: { userId: string; mode: FlightImportMode },
): ImportedValues[] => {
  const fillable = passengers.filter(
    (passenger) => mode === 'restore' || passenger.userId === userId,
  );
  if (!fillable.length) return [];
  const imported = new Map(
    flight.passengers.map((passenger) => [
      passengerKey(passenger),
      passenger.customFields,
    ]),
  );
  return [
    {
      flightId,
      entityType: 'flight',
      entityId: flightId,
      values: flight.customFields,
    },
    ...fillable.map((passenger) => ({
      flightId,
      entityType: 'flight_passenger' as const,
      entityId: passenger.id,
      values: imported.get(passengerKey(passenger)),
    })),
  ];
};

/** The same for flights that are being saved, with their passengers locked. */
export const valuesOfStoredFlights = async (
  trx: Transaction<DB>,
  matches: readonly { flightId: number; flight: CreateFlight }[],
  { userId, mode }: { userId: string; mode: FlightImportMode },
): Promise<ImportedValues[]> => {
  const passengers = await trx
    .selectFrom('flightPassenger')
    .select(['id', 'flightId', 'userId', 'guestName'])
    .where(
      'flightId',
      'in',
      matches.map(({ flightId }) => flightId),
    )
    .orderBy('id')
    .forUpdate()
    .execute();
  const byFlight = Map.groupBy(passengers, ({ flightId }) => flightId);

  return matches.flatMap(({ flightId, flight }) =>
    valuesOfStoredFlight(flightId, flight, byFlight.get(flightId) ?? [], {
      userId,
      mode,
    }),
  );
};

const valueKey = (
  entityType: EntityType,
  entityId: number | string,
  key: string,
) => `${entityType}:${entityId}:${key}`;

/** Names every value, to compare with those in `listStoredValues`. */
export const valueKeys = ({ entityType, entityId, values }: ImportedValues) =>
  Object.entries(values ?? {}).flatMap(([key, value]) =>
    isCustomFieldValueEmpty(value) ? [] : [valueKey(entityType, entityId, key)],
  );

/** The custom fields that have a value already, for the same owners. */
export const listStoredValues = async (
  db: Kysely<DB>,
  imported: readonly ImportedValues[],
): Promise<Set<string>> => {
  const rows = await db
    .selectFrom('customFieldValue as v')
    .innerJoin('customFieldDefinition as d', 'd.id', 'v.fieldId')
    .select(['v.entityType', 'v.entityId', 'd.key'])
    .where('d.active', '=', true)
    .where('v.entityId', 'in', [
      ...new Set(imported.map(({ entityId }) => String(entityId))),
    ])
    .execute();
  return new Set(
    rows.map(({ entityType, entityId, key }) =>
      valueKey(entityType, entityId, key),
    ),
  );
};

export const listFieldDefinitions = async (db: Kysely<DB>) => ({
  flight: await listActiveDefinitions(db, 'flight'),
  flight_passenger: await listActiveDefinitions(db, 'flight_passenger'),
});
export type FieldDefinitions = Awaited<ReturnType<typeof listFieldDefinitions>>;

/** The field of a value, or an error when an import can't save it. */
const fieldOf = (
  definitions: FieldDefinitions[EntityType],
  key: string,
  value: unknown,
) => {
  const field = definitions.find((field) => field.key === key);
  if (!field)
    throw new CustomFieldValidationError(
      `There is no custom field "${key}" any more`,
    );
  assertCustomFieldValue(field, value);
  return field;
};

/** Why saving would refuse these values, or null when it takes them. */
export const customFieldProblem = (
  imported: readonly Pick<ImportedValues, 'entityType' | 'values'>[],
  definitions: FieldDefinitions,
): string | null => {
  try {
    for (const { entityType, values = {} } of imported)
      for (const [key, value] of Object.entries(values))
        if (!isCustomFieldValueEmpty(value))
          fieldOf(definitions[entityType], key, value);
    return null;
  } catch (error) {
    if (error instanceof CustomFieldValidationError) return error.message;
    throw error;
  }
};

/*
 * Fills the custom fields that are still empty. Each value is checked by the
 * rules of the form, but required fields can stay empty and defaults aren't
 * filled in, as the file says nothing about either. An unknown field is an
 * error rather than dropped, because the user has seen its value in the
 * preview.
 */
export const saveImportedCustomFields = async (
  trx: Transaction<DB>,
  imported: readonly ImportedValues[],
): Promise<void> => {
  const entities = imported.filter(({ values }) => hasValues(values));
  if (!entities.length) return;

  const definitions = await listFieldDefinitions(trx);
  const rows = entities.flatMap(({ entityType, entityId, values = {} }) =>
    Object.entries(values).flatMap(([key, value]) =>
      isCustomFieldValueEmpty(value)
        ? []
        : [
            {
              entityType,
              entityId: String(entityId),
              fieldId: fieldOf(definitions[entityType], key, value).id,
              value: toJsonb(value),
              updatedAt: new Date(),
            },
          ],
    ),
  );
  // The database decides what is empty, so a value saved a moment ago is safe.
  await trx
    .insertInto('customFieldValue')
    .values(rows)
    .onConflict((oc) =>
      oc.columns(['fieldId', 'entityType', 'entityId']).doNothing(),
    )
    .execute();
};
