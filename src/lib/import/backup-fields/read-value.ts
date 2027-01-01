import { fieldOptions, ruleProblem } from '../csv/read-custom-values';
import { quoted } from '../csv/read-values';
import { readOptions, type OptionChoices } from '../csv/value-options';

import { canHold, describeValue, referenceOf } from './field-types';
import type { FindEntity } from './find-entities';

import {
  FIELD_TYPE_LABELS,
  hasOptions,
  isEntityType,
  type CustomFieldDefinition,
  type EntityFieldType,
} from '#lib/utils/custom-fields.ts';

/** A value to save, or why it is left out. */
type Reading = {
  value: unknown;
  /** What the id of an airport, airline or aircraft stands for. */
  name?: string;
  problem?: string;
};
const leftOut = (problem: string): Reading => ({ value: null, problem });

const readEntity = (
  type: EntityFieldType,
  value: unknown,
  findEntity: FindEntity,
): Reading => {
  const entity = findEntity(type, value);
  if (entity) return { value: entity.id, name: entity.name };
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

/** What a value of a backup is for a field here. */
export const readValue = (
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
  const text = describeValue(fieldType, value);
  if (!canHold(fieldType, value))
    return leftOut(
      `${quoted(text)} doesn't fit the type of this field here, ${FIELD_TYPE_LABELS[fieldType]}`,
    );
  if (isEntity) return readEntity(fieldType, value, findEntity);

  const read = hasOptions(fieldType)
    ? readChosenOptions(field, value, choices)
    : value;
  const problem = ruleProblem(field, text, read);
  return problem ? leftOut(problem) : { value: read };
};
