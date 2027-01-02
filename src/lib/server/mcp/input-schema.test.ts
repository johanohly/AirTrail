import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { expect, it } from 'vitest';
import { z } from 'zod';

import { withPortableJsonSchema } from './input-schema';

const advertised = (schema: z.ZodType) =>
  toJsonSchemaCompat(withPortableJsonSchema({ value: schema })).properties;

it('advertises a tuple as an array of the same length', () => {
  expect(advertised(z.tuple([z.number(), z.number()]))).toEqual({
    value: {
      type: 'array',
      items: { type: 'number' },
      minItems: 2,
      maxItems: 2,
    },
  });
});

it('allows each of the types in a mixed tuple, including its rest', () => {
  expect(
    advertised(z.tuple([z.string(), z.number()]).rest(z.boolean())),
  ).toMatchObject({
    value: {
      items: {
        anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
      },
    },
  });
});

it('still enforces the exact tuple', () => {
  const schema = withPortableJsonSchema({
    value: z.tuple([z.string(), z.number()]),
  });
  expect(schema.safeParse({ value: ['a', 1] }).success).toBe(true);
  expect(schema.safeParse({ value: [1, 'a'] }).success).toBe(false);
});
