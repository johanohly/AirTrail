import { api } from '#lib/trpc/index.ts';
import {
  CUSTOM_FIELD_ENTITY_TYPES,
  type CustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';

/** The fields in use, those of flights before those of passengers. */
export const loadCustomFields = async (): Promise<CustomFieldDefinition[]> =>
  (
    await Promise.all(
      CUSTOM_FIELD_ENTITY_TYPES.map((entityType) =>
        api.customField.listDefinitions.query({ entityType }),
      ),
    )
  ).flat();
