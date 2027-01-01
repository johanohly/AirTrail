import {
  readDate,
  readDuration,
  readNumber,
  readYesNo,
  type DateOrder,
  type DurationStyle,
  type NumberMarks,
} from './read-values';
import { findOption, type ValueOption } from './value-options';

import {
  isEntityType,
  normalizeOptions,
  validateCustomFieldValue,
  type CustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';
import { parseDuration } from '#lib/utils/duration-text.ts';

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

/** The option chosen for a text, or null to leave the field empty. */
export type OptionChoices = Record<string, string | null>;

/** How the values of one column are written. */
export type ColumnStyle = {
  order: DateOrder | null;
  marks: NumberMarks;
  durations: DurationStyle;
};

type CustomValueContext = {
  style: ColumnStyle;
  /** What a number field stores for a duration. */
  durationUnit: 'hours' | 'minutes';
  choices?: OptionChoices;
  findEntity: (fieldType: string, text: string) => { id: number } | null;
};

/** A value, and what couldn't be read, as text that follows the column name. */
export type CustomReading = { value: unknown; problems: string[] };

const MAX_QUOTED = 60;
export const quoted = (text: string) =>
  `“${text.length > MAX_QUOTED ? `${text.slice(0, MAX_QUOTED)}…` : text}”`;

const nothing = (...problems: string[]): CustomReading => ({
  value: null,
  problems,
});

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

const readOptions = (
  texts: string[],
  options: readonly ValueOption[],
  choices: OptionChoices = {},
) => {
  const values = new Set<string>();
  const problems: string[] = [];
  for (const text of texts) {
    const found = findOption(text, options)?.value;
    const chosen =
      found ?? (Object.hasOwn(choices, text) ? choices[text] : undefined);
    if (chosen && options.some(({ value }) => value === chosen))
      values.add(chosen);
    // Left empty on purpose isn't a problem.
    else if (chosen !== null) problems.push(`${quoted(text)} isn't an option`);
  }
  return { values: [...values], problems };
};

/** The value of a flight field that only takes certain values. */
export const readOptionValue = (
  text: string,
  options: readonly ValueOption[],
  choices?: OptionChoices,
): { value: string | null; problem?: string } => {
  const { values, problems } = readOptions([text], options, choices);
  return { value: values[0] ?? null, problem: problems[0] };
};

export const numberProblem = (text: string) =>
  `${quoted(text)} can be read in two ways. Write it without a separator for thousands`;
export const durationProblem = (text: string, reading: 'unclear' | null) =>
  reading === 'unclear'
    ? `${quoted(text)} doesn't say whether it's hours or minutes. Write it like 1:33`
    : `${quoted(text)} isn't a duration`;

const readByType = (
  field: CustomField,
  text: string,
  { style, durationUnit, choices, findEntity }: CustomValueContext,
): CustomReading => {
  const { fieldType } = field;
  if (fieldType === 'number') {
    const minutes = text.includes(':') ? parseDuration(text) : null;
    if (minutes !== null)
      return {
        value:
          durationUnit === 'minutes'
            ? minutes
            : Math.round((minutes / 60) * 100) / 100,
        problems: [],
      };
    const value = readNumber(text, style.marks);
    if (value === null) return nothing(`${quoted(text)} isn't a number`);
    if (value === 'unclear') return nothing(numberProblem(text));
    return { value, problems: [] };
  }
  if (fieldType === 'duration') {
    const value = readDuration(text, style.durations);
    return typeof value === 'number'
      ? { value, problems: [] }
      : nothing(durationProblem(text, value));
  }
  if (fieldType === 'boolean') {
    const value = readYesNo(text);
    return value === null
      ? nothing(`${quoted(text)} isn't yes or no`)
      : { value, problems: [] };
  }
  if (fieldType === 'date') {
    const value = readDate(text, style.order)?.date;
    return value
      ? { value, problems: [] }
      : nothing(`${quoted(text)} isn't a date`);
  }
  if (fieldType === 'select') {
    const { value, problem } = readOptionValue(
      text,
      fieldOptions(field),
      choices,
    );
    return { value, problems: problem ? [problem] : [] };
  }
  if (fieldType === 'multi-select') {
    const options = fieldOptions(field);
    const { values, problems } = readOptions(
      splitOptions(text, options),
      options,
      choices,
    );
    return { value: values.length ? values : null, problems };
  }
  if (isEntityType(fieldType)) {
    const entity = findEntity(fieldType, text);
    return entity
      ? { value: entity.id, problems: [] }
      : nothing(`AirTrail doesn't know the ${fieldType} ${quoted(text)}`);
  }
  return { value: text, problems: [] };
};

/*
 * The value of a custom field for the text of a cell. The rules are those of
 * the form, except that a required field may stay empty: a file can't be asked
 * to fill it in.
 */
export const readCustomValue = (
  field: CustomField,
  text: string,
  context: CustomValueContext,
): CustomReading => {
  const reading = readByType(field, text, context);
  if (reading.value === null) return reading;
  const error = validateCustomFieldValue(
    { ...field, required: false },
    reading.value,
  );
  if (!error) return reading;
  return nothing(
    ...reading.problems,
    `${quoted(text)} ${error.charAt(0).toLowerCase()}${error.slice(1)}`,
  );
};
