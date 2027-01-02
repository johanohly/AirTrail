import { fieldIdOf, type FieldId } from './model';

import {
  CUSTOM_FIELD_ENTITY_TYPES,
  isCustomFieldValueEmpty,
  type EntityType,
} from '#lib/utils/custom-fields.ts';
import {
  backupCustomFieldSchema,
  type BackupCustomField,
} from '#lib/zod/custom-field.ts';

/** A flight or passenger of a backup. */
export type Owner = { customFields: Record<string, unknown> };
export type FlightWithFields = Owner & { passengers: Owner[] };

/** A field as the flights of a backup use it. */
export type UsedField = {
  id: FieldId;
  entityType: EntityType;
  key: string;
  values: { value: unknown; flight: number }[];
  /** Missing in backups from before AirTrail wrote it down. */
  definition: BackupCustomField | undefined;
};

export const filledEntries = ({ customFields }: Owner) =>
  Object.entries(customFields).filter(
    ([, value]) => !isCustomFieldValueEmpty(value),
  );

export const flightsOf = (values: readonly { flight: number }[]) => [
  ...new Set(values.map(({ flight }) => flight)),
];

const readDefinitions = (sent: readonly unknown[]) =>
  new Map(
    sent.flatMap((one) => {
      const { data } = backupCustomFieldSchema.safeParse(one);
      return data ? [[fieldIdOf(data), data] as const] : [];
    }),
  );

/** The fields with values, in the order of the backup, those of flights first. */
export const usedFields = (
  flights: readonly FlightWithFields[],
  sent: readonly unknown[],
): UsedField[] => {
  const definitions = readDefinitions(sent);
  const used = new Map<FieldId, UsedField>();
  const use = (entityType: EntityType, owner: Owner, flight: number) => {
    for (const [key, value] of filledEntries(owner)) {
      const id = fieldIdOf({ entityType, key });
      const definition = definitions.get(id);
      const field = used.get(id) ?? {
        id,
        entityType,
        key,
        values: [],
        definition,
      };
      field.values.push({ value, flight });
      used.set(id, field);
    }
  };
  for (const [index, flight] of flights.entries()) {
    use('flight', flight, index);
    for (const passenger of flight.passengers)
      use('flight_passenger', passenger, index);
  }

  const place = ({ entityType }: UsedField) =>
    CUSTOM_FIELD_ENTITY_TYPES.indexOf(entityType);
  return [...used.values()].sort(
    (a, b) =>
      place(a) - place(b) ||
      (a.definition?.order ?? 0) - (b.definition?.order ?? 0),
  );
};
