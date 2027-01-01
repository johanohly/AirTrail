import type { MissingField } from './model';

import { hasOptions, type FieldType } from '#lib/utils/custom-fields.ts';
import type { NewCustomField } from '#lib/zod/custom-field.ts';

/*
 * What to create for a field of a backup, with the name and type the user
 * chose. Limits and a default only make sense for the type they were made for.
 */
export const newFieldFrom = (
  { definition }: Pick<MissingField, 'definition'>,
  { label, type }: { label: string; type: FieldType },
): NewCustomField => {
  const { entityType, key, description, required, order, options } = definition;
  const isSameType = type === definition.fieldType;
  return {
    entityType,
    key,
    label,
    fieldType: type,
    description,
    required,
    order,
    ...(hasOptions(type) && options ? { options } : {}),
    ...(isSameType && {
      defaultValue: definition.defaultValue ?? undefined,
      validationJson: definition.validation,
    }),
  };
};
