import type { MissingField } from './model';

import {
  hasOptions,
  type CustomFieldValidation,
  type FieldType,
} from '#lib/utils/custom-fields.ts';
import type { NewCustomField } from '#lib/zod/custom-field.ts';

/*
 * What to create for a field of a backup, with the name and type the user
 * chose. Limits and a default only make sense for the type they were made for.
 */
export const newFieldFrom = (
  { definition }: Pick<MissingField, 'definition'>,
  { label, type }: { label: string; type: FieldType },
): NewCustomField => {
  const { entityType, key, description, required, options } = definition;
  return {
    entityType,
    key,
    label,
    fieldType: type,
    description,
    required,
    ...(hasOptions(type) && options ? { options } : {}),
    ...(type === definition.fieldType && {
      defaultValue: definition.defaultValue ?? undefined,
      validationJson: definition.validation,
    }),
  };
};

const range = (min: number | undefined, max: number | undefined) => {
  if (min !== undefined && max !== undefined) return `${min} to ${max}`;
  if (min !== undefined) return `at least ${min}`;
  return max === undefined ? '' : `at most ${max}`;
};
const describeLimits = (limits: CustomFieldValidation) => {
  const size = range(limits.min, limits.max);
  const length = range(limits.minLength, limits.maxLength);
  return [
    size && `must be ${size}`,
    length && `must be ${length} characters`,
    limits.regex && `must match ${limits.regex}`,
  ];
};

/** What `newFieldFrom` sets besides the name and type, for the user to see. */
export const describeSettings = (
  { definition, defaultText, isDefaultUnknown }: MissingField,
  type: FieldType,
): string => {
  const isSameType = type === definition.fieldType;
  const text = [
    definition.required && 'required',
    ...(isSameType ? describeLimits(definition.validation ?? {}) : []),
    isSameType && !isDefaultUnknown && defaultText && `default ${defaultText}`,
  ]
    .filter(Boolean)
    .join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
