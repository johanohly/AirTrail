import type { OptionChoices } from '../csv/value-options';

import type {
  CustomFieldDefinition,
  EntityType,
  FieldType,
} from '#lib/utils/custom-fields.ts';
import type { BackupCustomField } from '#lib/zod/custom-field.ts';

/** Names a field by what it belongs to and its key, as both are needed. */
export type FieldId = `${EntityType}:${string}`;
export const fieldIdOf = ({
  entityType,
  key,
}: Pick<CustomFieldDefinition, 'entityType' | 'key'>): FieldId =>
  `${entityType}:${key}`;

/** A field with values in the backup that doesn't exist here. */
export type MissingField = {
  id: FieldId;
  /** As the backup describes it, unless it `isSuggested` by its values. */
  definition: Omit<BackupCustomField, 'defaultValue'> & {
    /** With the id of an airport, airline or aircraft here. */
    defaultValue: unknown;
  };
  isSuggested: boolean;
  /** The types that can hold its values. */
  types: FieldType[];
  samples: string[];
  defaultText: string | null;
  /** The default is an airport, airline or aircraft that isn't here. */
  isDefaultUnknown: boolean;
  /** The places of the flights that use it. */
  flights: number[];
};

/** Values of a select field that aren't among its options here. */
export type MissingOptions = {
  id: FieldId;
  field: CustomFieldDefinition;
  values: string[];
  flights: number[];
};

/** Values that are left out, and why. */
export type FieldProblem = {
  label: string;
  message: string;
  flights: number[];
};

/** How the custom fields of a backup fit the ones that are here. */
export type BackupFields = {
  /** The fields here that values go to. */
  fields: CustomFieldDefinition[];
  /** What the ids in the values stand for, by field type and id. */
  names: Record<string, string>;
  missing: MissingField[];
  missingOptions: MissingOptions[];
  problems: FieldProblem[];
};

/** The options chosen for values that aren't one. */
export type FieldChoices = Partial<Record<FieldId, OptionChoices>>;

export const noBackupFields = (): BackupFields => ({
  fields: [],
  names: {},
  missing: [],
  missingOptions: [],
  problems: [],
});
