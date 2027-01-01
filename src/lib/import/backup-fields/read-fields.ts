import { fieldOptions } from '../csv/read-custom-values';
import { findOption } from '../csv/value-options';
import { loadCustomFields } from '../load-custom-fields';
import type { ImportMappings } from '../model';

import { describeValue, suggestDefinition, typesThatFit } from './field-types';
import { findEntities, type FindEntity } from './find-entities';
import {
  fieldIdOf,
  noBackupFields,
  type BackupFields,
  type FieldChoices,
  type FieldId,
  type FieldProblem,
  type MissingField,
  type MissingOptions,
} from './model';
import { readValue } from './read-value';
import {
  filledEntries,
  flightsOf,
  usedFields,
  type FlightWithFields,
  type Owner,
  type UsedField,
} from './used-fields';

import {
  FIELD_TYPE_LABELS,
  hasOptions,
  isCustomFieldValueEmpty,
  isEntityType,
  type CustomFieldDefinition,
  type EntityType,
} from '#lib/utils/custom-fields.ts';
import { customFieldInputSchema } from '#lib/zod/custom-field.ts';

const SAMPLES = 3;

/** A field that isn't here, ready to be created. */
const missingField = (
  field: UsedField,
  findEntity: FindEntity,
): MissingField => {
  const values = field.values.map(({ value }) => value);
  const { definition, types } = field.definition
    ? {
        definition: field.definition,
        types: typesThatFit(field.definition.fieldType),
      }
    : suggestDefinition(field.entityType, field.key, values);
  const { fieldType, defaultValue = null } = definition;
  const entity =
    isEntityType(fieldType) && defaultValue !== null
      ? { id: findEntity(fieldType, defaultValue)?.id ?? null }
      : null;
  const samples = values.map((value) => describeValue(fieldType, value));
  return {
    id: field.id,
    definition: {
      ...definition,
      defaultValue: entity ? entity.id : defaultValue,
    },
    isSuggested: !field.definition,
    types,
    samples: [...new Set(samples)].slice(0, SAMPLES),
    defaultText:
      defaultValue === null ? null : describeValue(fieldType, defaultValue),
    isDefaultUnknown: entity?.id === null,
    flights: flightsOf(field.values),
  };
};

/** Why no value of a field can go to the field with the same key here. */
const mismatch = (
  { definition }: UsedField,
  here: CustomFieldDefinition,
): string | null => {
  if (!here.active)
    return 'This field is turned off here. Turn it on and import the backup again to restore its values';
  if (
    !definition ||
    typesThatFit(definition.fieldType).includes(here.fieldType)
  )
    return null;
  const [there, now] = [definition.fieldType, here.fieldType].map(
    (type) => FIELD_TYPE_LABELS[type],
  );
  return `The type of this field is ${now} here, but ${there} in the backup`;
};

/** The values of a select field that aren't an option here, if it has any. */
const missingOptions = (
  field: CustomFieldDefinition,
  { id, values }: UsedField,
): MissingOptions[] => {
  if (!hasOptions(field.fieldType)) return [];
  const options = fieldOptions(field);
  const unknown = values.flatMap(({ value, flight }) =>
    [value]
      .flat()
      .filter((text) => typeof text === 'string' && !findOption(text, options))
      .map((text) => ({ text: text as string, flight })),
  );
  if (!unknown.length) return [];
  return [
    {
      id,
      field,
      values: [...new Set(unknown.map(({ text }) => text))],
      flights: flightsOf(unknown),
    },
  ];
};

/** Something left out of one flight. */
type Loss = { id: FieldId; label: string; message: string; flight: number };

/** Names the same problem of a field once, the most common one first. */
const groupLosses = (losses: readonly Loss[]): FieldProblem[] =>
  [
    ...Map.groupBy(losses, ({ id, message }) =>
      JSON.stringify([id, message]),
    ).values(),
  ]
    .map((same) => ({
      label: same[0]!.label,
      message: same[0]!.message,
      flights: flightsOf(same),
    }))
    .sort((a, b) => b.flights.length - a.flights.length);

/** Every airport, airline and aircraft in the values and defaults of fields. */
const entityValues = (
  used: readonly UsedField[],
  here: ReadonlyMap<FieldId, CustomFieldDefinition>,
) =>
  used.flatMap(({ id, values, definition }) => {
    const type = here.get(id)?.fieldType ?? definition?.fieldType;
    if (!type || !isEntityType(type)) return [];
    return [...values.map(({ value }) => value), definition?.defaultValue].map(
      (value) => ({ type, value }),
    );
  });

/*
 * Turns the custom field values of a backup into values for the fields here
 * that have the same key. Whatever can't be used is left out of the flights
 * and named in `backupFields`, for the user to answer or to know.
 */
export const readBackupFields = async <Flight extends FlightWithFields>(
  flights: Flight[],
  sent: readonly unknown[],
  {
    mappings = {},
    choices = {},
  }: { mappings?: Partial<ImportMappings>; choices?: FieldChoices } = {},
): Promise<{ flights: Flight[]; backupFields: BackupFields }> => {
  const used = usedFields(flights, sent);
  const backupFields = noBackupFields();
  if (!used.length) return { flights, backupFields };

  const here = new Map(
    (await loadCustomFields({ includeInactive: true })).map((field) => [
      fieldIdOf(field),
      field,
    ]),
  );
  const findEntity = await findEntities(entityValues(used, here), mappings);

  const losses: Loss[] = [];
  const loseAll = (
    { id, values }: UsedField,
    label: string,
    message: string,
  ) => {
    for (const flight of flightsOf(values))
      losses.push({ id, label, message, flight });
  };
  const open = new Map<FieldId, CustomFieldDefinition>();
  for (const field of used) {
    const own = here.get(field.id);
    if (own) {
      const problem = mismatch(field, own);
      if (problem) {
        loseAll(field, own.label, problem);
        continue;
      }
      open.set(field.id, own);
      backupFields.missingOptions.push(...missingOptions(own, field));
    } else if (customFieldInputSchema.shape.key.safeParse(field.key).success)
      backupFields.missing.push(missingField(field, findEntity));
    else loseAll(field, field.key, "A custom field can't have this key");
  }

  const readOwner = (entityType: EntityType, owner: Owner, flight: number) => {
    const entries = filledEntries(owner).flatMap(([key, sentValue]) => {
      const id = fieldIdOf({ entityType, key });
      const field = open.get(id);
      if (!field) return [];
      const reading = readValue(field, sentValue, findEntity, choices[id]);
      const { value, name, problem } = reading;
      if (problem)
        losses.push({ id, label: field.label, message: problem, flight });
      if (name) backupFields.names[`${field.fieldType}:${value}`] = name;
      return isCustomFieldValueEmpty(value) ? [] : [[key, value] as const];
    });
    return { ...owner, customFields: Object.fromEntries(entries) };
  };
  const read = flights.map((flight, index) => ({
    ...readOwner('flight', flight, index),
    passengers: flight.passengers.map((passenger) =>
      readOwner('flight_passenger', passenger, index),
    ),
  })) as Flight[];

  return {
    flights: read,
    backupFields: {
      ...backupFields,
      fields: [...here.values()].filter((field) => open.has(fieldIdOf(field))),
      problems: groupLosses(losses),
    },
  };
};
