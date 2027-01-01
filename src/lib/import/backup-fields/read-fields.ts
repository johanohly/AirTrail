import { quoted } from '../csv/read-values';
import { fieldOptions } from '../csv/read-custom-values';
import {
  findOption,
  readOptions,
  type OptionChoices,
} from '../csv/value-options';
import type { ImportMappings } from '../model';

import {
  canHold,
  describeValue,
  referenceOf,
  suggestDefinition,
  typesThatFit,
} from './field-types';
import { findEntities } from './find-entities';
import { loadAllFields } from './load-fields';
import {
  fieldIdOf,
  noBackupFields,
  type BackupFields,
  type FieldChoices,
  type FieldId,
  type FieldProblem,
} from './model';

import {
  FIELD_TYPE_LABELS,
  hasOptions,
  isCustomFieldValueEmpty,
  isEntityType,
  validateCustomFieldValue,
  type CustomFieldDefinition,
  type EntityType,
  type FieldType,
} from '#lib/utils/custom-fields.ts';
import {
  backupCustomFieldSchema,
  type BackupCustomField,
} from '#lib/zod/custom-field.ts';

type Values = Record<string, unknown>;
type Owner = { customFields: Values };
type FlightWithFields = Owner & { passengers: Owner[] };

/** A field as the flights of a backup use it. */
type UsedField = {
  id: FieldId;
  entityType: EntityType;
  key: string;
  values: { value: unknown; flight: number }[];
  /** Missing in backups from before AirTrail wrote it down. */
  definition: BackupCustomField | undefined;
};
type FindEntity = Awaited<ReturnType<typeof findEntities>>;

const filledEntries = ({ customFields }: Owner) =>
  Object.entries(customFields).filter(
    ([, value]) => !isCustomFieldValueEmpty(value),
  );

const usedFields = (
  flights: readonly FlightWithFields[],
  sent: readonly unknown[],
): UsedField[] => {
  const definitions = new Map(
    sent.flatMap((one) => {
      const { data } = backupCustomFieldSchema.safeParse(one);
      return data ? [[fieldIdOf(data), data] as const] : [];
    }),
  );
  const used = new Map<FieldId, UsedField>();
  const use = (entityType: EntityType, owner: Owner, flight: number) => {
    for (const [key, value] of filledEntries(owner)) {
      const id = fieldIdOf({ entityType, key });
      let field = used.get(id);
      if (!field) {
        const definition = definitions.get(id);
        field = { id, entityType, key, values: [], definition };
        used.set(id, field);
      }
      field.values.push({ value, flight });
    }
  };
  for (const [index, flight] of flights.entries()) {
    use('flight', flight, index);
    for (const passenger of flight.passengers)
      use('flight_passenger', passenger, index);
  }
  return [...used.values()];
};

const flightsOf = (values: UsedField['values']) => [
  ...new Set(values.map(({ flight }) => flight)),
];

const SAMPLES = 3;

/** A field that isn't here, ready to be created. */
const missingField = (field: UsedField, findEntity: FindEntity) => {
  const values = field.values.map(({ value }) => value);
  const { definition, types } = field.definition
    ? {
        definition: field.definition,
        types: typesThatFit(field.definition.fieldType),
      }
    : suggestDefinition(field.entityType, field.key, values);
  const { fieldType, defaultValue = null } = definition;
  const isUnknownDefault =
    isEntityType(fieldType) &&
    defaultValue !== null &&
    !findEntity(fieldType, defaultValue);
  return {
    id: field.id,
    definition: {
      ...definition,
      defaultValue: isEntityType(fieldType)
        ? (findEntity(fieldType, defaultValue)?.id ?? null)
        : defaultValue,
    },
    types,
    samples: [
      ...new Set(values.map((value) => describeValue(fieldType, value))),
    ].slice(0, SAMPLES),
    unknownDefault: isUnknownDefault
      ? describeValue(fieldType, defaultValue)
      : null,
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

/** A value to save, or why it is left out. */
type Reading = { value: unknown; problem?: string };
const leftOut = (problem: string): Reading => ({ value: null, problem });

const readEntity = (
  type: FieldType,
  value: unknown,
  findEntity: FindEntity,
): Reading => {
  const entity = findEntity(type, value);
  if (entity) return { value: entity.id };
  const name = describeValue(type, value);
  const code = referenceOf(value)?.code;
  const suffix = code && code !== name ? ` (${code})` : '';
  return leftOut(`AirTrail doesn't know the ${type} ${quoted(name)}${suffix}`);
};

/** What isn't an option is asked about, rather than named as a problem. */
const readChosenOptions = (
  field: CustomFieldDefinition,
  value: unknown,
  choices: OptionChoices | undefined,
) => {
  const texts = [value].flat() as string[];
  const { values } = readOptions(texts, fieldOptions(field), choices);
  return field.fieldType === 'select' ? values[0] : values;
};

/** A value for a field here. */
const readValue = (
  field: CustomFieldDefinition,
  value: unknown,
  findEntity: FindEntity,
  choices: OptionChoices | undefined,
): Reading => {
  const { fieldType } = field;
  const isEntity = isEntityType(fieldType);
  // An export has only the id of an airport that was deleted.
  if (isEntity && typeof value === 'number')
    return leftOut(
      `The backup doesn't say which ${fieldType} this was, as it was deleted before`,
    );
  const text = quoted(describeValue(fieldType, value));
  if (!canHold(fieldType, value))
    return leftOut(
      `${text} doesn't fit the type of this field here, ${FIELD_TYPE_LABELS[fieldType]}`,
    );
  if (isEntity) return readEntity(fieldType, value, findEntity);

  const read = hasOptions(fieldType)
    ? readChosenOptions(field, value, choices)
    : value;
  const error = validateCustomFieldValue({ ...field, required: false }, read);
  return error
    ? leftOut(`${text} ${error.charAt(0).toLowerCase()}${error.slice(1)}`)
    : { value: read };
};

const missingOptions = (field: CustomFieldDefinition, used: UsedField) => {
  const options = fieldOptions(field);
  if (!hasOptions(field.fieldType)) return [];
  const unknown = used.values.flatMap(({ value, flight }) =>
    [value]
      .flat()
      .flatMap((text) =>
        typeof text === 'string' && !findOption(text, options)
          ? [{ value: text, flight }]
          : [],
      ),
  );
  return unknown.length
    ? [
        {
          id: used.id,
          field,
          values: [...new Set(unknown.map(({ value }) => value))],
          flights: flightsOf(unknown),
        },
      ]
    : [];
};

/** Names each problem of a field once, with all the flights that have it. */
const problemList = () => {
  const problems = new Map<string, FieldProblem>();
  const addProblem = (
    { id }: UsedField,
    label: string,
    message: string,
    flights: number[],
  ) => {
    const key = JSON.stringify([id, message]);
    const problem = problems.get(key);
    if (!problem) problems.set(key, { label, message, flights });
    // Two passengers of one flight can have the same problem.
    else if (problem.flights.at(-1) !== flights[0])
      problem.flights.push(...flights);
  };
  return { problems, addProblem };
};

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

  const all = new Map(
    (await loadAllFields()).map((field) => [fieldIdOf(field), field]),
  );
  const findEntity = await findEntities(
    used.flatMap(({ id, values, definition }) => {
      const type = all.get(id)?.fieldType ?? definition?.fieldType;
      if (!type || !isEntityType(type)) return [];
      return [
        ...values.map(({ value }) => ({ type, value })),
        { type, value: definition?.defaultValue },
      ];
    }),
    mappings,
  );

  const { problems, addProblem } = problemList();
  const open = new Map<FieldId, UsedField>();
  for (const field of used) {
    const here = all.get(field.id);
    if (!here) {
      backupFields.missing.push(missingField(field, findEntity));
      continue;
    }
    const problem = mismatch(field, here);
    if (problem) {
      addProblem(field, here.label, problem, flightsOf(field.values));
      continue;
    }
    backupFields.fields.push(here);
    backupFields.missingOptions.push(...missingOptions(here, field));
    open.set(field.id, field);
  }

  const readOwner = (entityType: EntityType, owner: Owner, flight: number) => ({
    ...owner,
    customFields: Object.fromEntries(
      filledEntries(owner).flatMap(([key, sentValue]) => {
        const id = fieldIdOf({ entityType, key });
        const field = open.get(id);
        if (!field) return [];
        const here = all.get(id)!;
        const { value, problem } = readValue(
          here,
          sentValue,
          findEntity,
          choices[id],
        );
        if (problem) addProblem(field, here.label, problem, [flight]);
        if (isCustomFieldValueEmpty(value)) return [];
        if (isEntityType(here.fieldType))
          backupFields.names[`${here.fieldType}:${value}`] = findEntity(
            here.fieldType,
            sentValue,
          )!.name;
        return [[key, value]];
      }),
    ),
  });
  const read = flights.map((flight, index) => ({
    ...readOwner('flight', flight, index),
    passengers: flight.passengers.map((passenger) =>
      readOwner('flight_passenger', passenger, index),
    ),
  })) as Flight[];

  const byOrder = (entityType: EntityType) =>
    backupFields.missing
      .filter(({ definition }) => definition.entityType === entityType)
      .sort((a, b) => a.definition.order - b.definition.order);
  backupFields.missing = [...byOrder('flight'), ...byOrder('flight_passenger')];
  backupFields.fields.sort((a, b) => a.order - b.order);
  backupFields.problems = [...problems.values()].sort(
    (a, b) => b.flights.length - a.flights.length,
  );
  return { flights: read, backupFields };
};
