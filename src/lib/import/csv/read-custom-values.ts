import type { ColumnFormat } from './column-formats';
import {
  quoted,
  readDate,
  readDuration,
  readNumber,
  readYesNo,
} from './read-values';
import {
  findOption,
  readOptions,
  readOptionValue,
  type OptionChoices,
  type ValueOption,
} from './value-options';

import {
  isEntityType,
  normalizeOptions,
  validateCustomFieldValue,
  type CustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';
import { minutesToHours, parseDuration } from '#lib/utils/duration-text.ts';

export type CustomField = Pick<
  CustomFieldDefinition,
  | 'id'
  | 'key'
  | 'label'
  | 'entityType'
  | 'fieldType'
  | 'options'
  | 'validationJson'
>;

type CustomValueContext = {
  format: ColumnFormat;
  /** What a number field stores for a duration. */
  durationUnit: 'hours' | 'minutes';
  choices?: OptionChoices;
  findEntity: (fieldType: string, text: string) => { id: number } | null;
};

/** A value, and what couldn't be read, as text that follows the column name. */
type CustomReading = { value: unknown; problems: string[] };

const readable = (value: unknown): CustomReading => ({ value, problems: [] });
const unreadable = (...problems: string[]): CustomReading => ({
  value: null,
  problems,
});
const valueOr = (value: unknown, problem: string) =>
  value == null ? unreadable(problem) : readable(value);

export const fieldOptions = (
  field: Pick<CustomField, 'options'>,
): ValueOption[] =>
  normalizeOptions(field.options).map((value) => ({ value, label: value }));

/** The options a cell lists. An option can itself contain a comma. */
export const splitOptions = (
  text: string,
  options: readonly ValueOption[],
): string[] =>
  findOption(text, options)
    ? [text]
    : text
        .split(/[;,|\n]/)
        .map((part) => part.trim())
        .filter(Boolean);

const numberProblem = (text: string) =>
  `${quoted(text)} can be read in two ways. Write it without a separator for thousands`;
export const durationProblem = (text: string, reading: 'unclear' | null) =>
  reading === 'unclear'
    ? `${quoted(text)} doesn't say whether it's hours or minutes. Write it like 1:33`
    : `${quoted(text)} isn't a duration`;

const readNumberField = (
  text: string,
  { format, durationUnit }: CustomValueContext,
): CustomReading => {
  const minutes = text.includes(':') ? parseDuration(text) : null;
  if (minutes !== null)
    return readable(
      durationUnit === 'minutes' ? minutes : minutesToHours(minutes),
    );
  const value = readNumber(text, format.marks);
  if (value === null) return unreadable(`${quoted(text)} isn't a number`);
  if (value === 'unclear') return unreadable(numberProblem(text));
  return readable(value);
};

const readByType = (
  field: CustomField,
  text: string,
  context: CustomValueContext,
): CustomReading => {
  const { fieldType } = field;
  const { format, choices, findEntity } = context;
  if (isEntityType(fieldType))
    return valueOr(
      findEntity(fieldType, text)?.id,
      `AirTrail doesn't know the ${fieldType} ${quoted(text)}`,
    );

  switch (fieldType) {
    case 'number':
      return readNumberField(text, context);
    case 'duration': {
      const value = readDuration(text, format);
      return typeof value === 'number'
        ? readable(value)
        : unreadable(durationProblem(text, value));
    }
    case 'boolean':
      return valueOr(readYesNo(text), `${quoted(text)} isn't yes or no`);
    case 'date':
      return valueOr(
        readDate(text, format.order)?.date,
        `${quoted(text)} isn't a date`,
      );
    case 'select': {
      const options = fieldOptions(field);
      const { value, problem } = readOptionValue(text, options, choices);
      return { value, problems: problem ? [problem] : [] };
    }
    case 'multi-select': {
      const options = fieldOptions(field);
      const { values, problems } = readOptions(
        splitOptions(text, options),
        options,
        choices,
      );
      return { value: values.length ? values : null, problems };
    }
    default:
      return readable(text);
  }
};

/**
 * The rule of a field that a value breaks, if any. A required field may stay
 * empty, as a file can't be asked to fill it in.
 */
export const ruleProblem = (
  field: CustomField,
  text: string,
  value: unknown,
): string | null => {
  const error = validateCustomFieldValue({ ...field, required: false }, value);
  return error
    ? `${quoted(text)} ${error.charAt(0).toLowerCase()}${error.slice(1)}`
    : null;
};

/*
 * The value of a custom field for the text of a cell. The rules are those of
 * the form.
 */
export const readCustomValue = (
  field: CustomField,
  text: string,
  context: CustomValueContext,
): CustomReading => {
  const reading = readByType(field, text, context);
  if (reading.value === null) return reading;
  const problem = ruleProblem(field, text, reading.value);
  return problem ? unreadable(...reading.problems, problem) : reading;
};
