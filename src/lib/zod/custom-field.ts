import { z } from 'zod';

import {
  CUSTOM_FIELD_ENTITY_TYPES,
  CUSTOM_FIELD_KEY_PATTERN,
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELD_KEY_LENGTH,
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MIN_CUSTOM_FIELD_KEY_LENGTH,
} from '#lib/utils/custom-fields.ts';

const validationSchema = z
  .object({
    regex: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    minLength: z.number().int().optional(),
    maxLength: z.number().int().optional(),
  })
  .partial();

export const customFieldInputSchema = z.object({
  entityType: z.enum(CUSTOM_FIELD_ENTITY_TYPES),
  key: z
    .string()
    .min(MIN_CUSTOM_FIELD_KEY_LENGTH)
    .max(MAX_CUSTOM_FIELD_KEY_LENGTH)
    .regex(CUSTOM_FIELD_KEY_PATTERN),
  label: z.string().min(1).max(MAX_CUSTOM_FIELD_LABEL_LENGTH),
  description: z.string().max(200).nullable().optional(),
  fieldType: z.enum(CUSTOM_FIELD_TYPES),
  required: z.boolean().default(false),
  active: z.boolean().default(true),
  order: z.number().int().default(0),
  options: z.array(z.string().min(1)).optional(),
  defaultValue: z.any().optional(),
  validationJson: validationSchema.nullable().optional(),
});
export type CustomFieldInput = z.infer<typeof customFieldInputSchema>;

/** Leaves room behind the fields there are, in an integer column. */
const MAX_NEW_ORDER = 1_000_000;

/** One of several new fields. Without a key it gets one from its label. */
export const newCustomFieldSchema = customFieldInputSchema
  .omit({ active: true })
  .extend({
    key: customFieldInputSchema.shape.key.optional(),
    /** Its place among the new fields, or else the one it was sent in. */
    order: z.number().int().min(0).max(MAX_NEW_ORDER).optional(),
  });
export type NewCustomField = z.input<typeof newCustomFieldSchema>;

/*
 * A custom field as a backup describes it. An airport, airline or aircraft in
 * `defaultValue` is a whole object, like in the values of the flights.
 */
export const backupCustomFieldSchema = customFieldInputSchema
  .omit({ validationJson: true })
  .extend({
    options: z.array(z.string().min(1)).nullable().optional(),
    validation: validationSchema.nullable().optional(),
  });
export type BackupCustomField = z.infer<typeof backupCustomFieldSchema>;
