import { z } from 'zod';

/*
 * JSON Schema drafts disagree on tuples: draft-07 writes them as an array in
 * `items`, which 2020-12 forbids. The SDK advertises draft-07, but some clients
 * check against 2020-12 and drop the whole tool list over one such schema. A
 * tuple is therefore advertised as a plain array of the same length, which
 * means the same in both.
 */
const flattenTuple = (jsonSchema: z.core.JSONSchema.BaseSchema) => {
  const { items, additionalItems: rest } = jsonSchema;
  if (!Array.isArray(items)) return;

  const schemas = typeof rest === 'object' ? [...items, rest] : items;
  const distinct = [
    ...new Map(schemas.map((item) => [JSON.stringify(item), item])).values(),
  ];
  jsonSchema.items =
    distinct.length === 1
      ? distinct[0]
      : { anyOf: distinct as z.core.JSONSchema.JSONSchema[] };
  delete jsonSchema.additionalItems;
};

/**
 * Attaches the JSON Schema to advertise as metadata, which the SDK's own
 * conversion prefers over what it generates. What the schema accepts is
 * unchanged, so a tuple's exact positions are still enforced on every call.
 */
export const withPortableJsonSchema = (input: z.ZodObject | z.ZodRawShape) => {
  const schema = input instanceof z.ZodObject ? input : z.object(input);
  return schema.meta(
    z.toJSONSchema(schema, {
      target: 'draft-7',
      io: 'input',
      override: ({ jsonSchema }) => flattenTuple(jsonSchema),
    }),
  );
};
