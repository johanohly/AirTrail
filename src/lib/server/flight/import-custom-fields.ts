import type { Transaction } from 'kysely';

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
 * The values for flights that were there already. The passengers are read again
 * and locked: a personal import fills a flight only while the importing user is
 * on it, and only that user's own passenger fields.
 */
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

  return matches.flatMap(({ flightId, flight }) => {
    const fillable = (byFlight.get(flightId) ?? []).filter(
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
        entityType: 'flight' as const,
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
  });
};

/*
 * Fills the custom fields that are still empty, and returns the flights that
 * got a value. Each value is checked by the rules of the form, but required
 * fields can stay empty and defaults aren't filled in, as the file says nothing
 * about either. An unknown field is an error rather than dropped, because the
 * user has seen its value in the preview.
 */
export const saveImportedCustomFields = async (
  trx: Transaction<DB>,
  imported: readonly ImportedValues[],
): Promise<Set<number>> => {
  const entities = imported.filter(({ values }) => hasValues(values));
  if (!entities.length) return new Set();

  const definitions = {
    flight: await listActiveDefinitions(trx, 'flight'),
    flight_passenger: await listActiveDefinitions(trx, 'flight_passenger'),
  };
  const rows = entities.flatMap(({ entityType, entityId, values = {} }) =>
    Object.entries(values).flatMap(([key, value]) => {
      if (isCustomFieldValueEmpty(value)) return [];
      const field = definitions[entityType].find((field) => field.key === key);
      if (!field)
        throw new CustomFieldValidationError(
          `There is no custom field "${key}" any more`,
        );
      assertCustomFieldValue(field, value);
      return [
        {
          entityType,
          entityId: String(entityId),
          fieldId: field.id,
          value: toJsonb(value),
          updatedAt: new Date(),
        },
      ];
    }),
  );
  // The database decides what is empty, so a value saved a moment ago is safe.
  const filled = await trx
    .insertInto('customFieldValue')
    .values(rows)
    .onConflict((oc) =>
      oc.columns(['fieldId', 'entityType', 'entityId']).doNothing(),
    )
    .returning(['entityType', 'entityId'])
    .execute();
  return new Set(
    filled.map(
      (row) =>
        entities.find(
          ({ entityType, entityId }) =>
            entityType === row.entityType && String(entityId) === row.entityId,
        )!.flightId,
    ),
  );
};
