import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

/** The entered values by field key, as the save route expects them. */
export const customFieldPayload = (
  definitions: readonly Pick<CustomFieldDefinition, 'id' | 'key'>[],
  values: Record<number, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    definitions
      .filter(({ id }) => id in values)
      .map(({ id, key }) => [key, values[id]]),
  );
