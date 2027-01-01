import type { Transaction } from 'kysely';

import { passengerKey, type FlightImportMode } from './import-matching';

import type { CreatedFlightIds } from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import {
  assertCustomFieldValue,
  CustomFieldValidationError,
  fillCustomFieldValues,
  listActiveDefinitions,
} from '#lib/server/utils/custom-fields.ts';
import {
  CUSTOM_FIELD_ENTITY_TYPES,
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
  const filling = matches.filter(({ flight }) => hasCustomFields(flight));
  if (!filling.length) return [];

  const passengers = await trx
    .selectFrom('flightPassenger')
    .select(['id', 'flightId', 'userId', 'guestName'])
    .where(
      'flightId',
      'in',
      filling.map(({ flightId }) => flightId),
    )
    .orderBy('id')
    .forUpdate()
    .execute();
  const byFlight = Map.groupBy(passengers, ({ flightId }) => flightId);

  return filling.flatMap(({ flightId, flight }) => {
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
 * Saves the custom fields of an import by the rules of the form, and returns
 * the flights that got a value. A field that has a value keeps it. Required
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

  const definitions = new Map(
    await Promise.all(
      CUSTOM_FIELD_ENTITY_TYPES.map(async (entityType) => {
        const active = await listActiveDefinitions(trx, entityType);
        return [
          entityType,
          new Map(active.map((definition) => [definition.key, definition])),
        ] as const;
      }),
    ),
  );

  const rows = entities.flatMap(({ entityType, entityId, values }) =>
    Object.entries(values!).flatMap(([key, value]) => {
      if (isCustomFieldValueEmpty(value)) return [];
      const definition = definitions.get(entityType)!.get(key);
      if (!definition)
        throw new CustomFieldValidationError(
          `There is no custom field "${key}" any more`,
        );
      assertCustomFieldValue(definition, value);
      return [
        {
          entityType,
          entityId: String(entityId),
          fieldId: definition.id,
          value,
        },
      ];
    }),
  );

  const flightOf = new Map(
    entities.map(({ entityType, entityId, flightId }) => [
      `${entityType}:${entityId}`,
      flightId,
    ]),
  );
  const filled = await fillCustomFieldValues(trx, rows);
  return new Set(
    filled.map(({ entityType, entityId }) =>
      flightOf.get(`${entityType}:${entityId}`)!,
    ),
  );
};
