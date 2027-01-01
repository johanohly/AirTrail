import { api } from '#lib/trpc/index.ts';
import {
  CUSTOM_FIELD_ENTITY_TYPES,
  type CustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';

/** The fields of flights, and then those of passengers. */
export const loadCustomFields = async ({
  includeInactive = false,
} = {}): Promise<CustomFieldDefinition[]> =>
  (
    await Promise.all(
      CUSTOM_FIELD_ENTITY_TYPES.map((entityType) =>
        api.customField.listDefinitions.query({ entityType, includeInactive }),
      ),
    )
  ).flat();
