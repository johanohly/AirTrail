import { api } from '#lib/trpc/index.ts';
import {
  CUSTOM_FIELD_ENTITY_TYPES,
  type CustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';

/** Every field here, also those that are turned off. */
export const loadAllFields = async (): Promise<CustomFieldDefinition[]> =>
  (
    await Promise.all(
      CUSTOM_FIELD_ENTITY_TYPES.map((entityType) =>
        api.customField.listDefinitions.query({
          entityType,
          includeInactive: true,
        }),
      ),
    )
  ).flat();
