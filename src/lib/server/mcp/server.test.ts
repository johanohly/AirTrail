import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it, vi } from 'vitest';

import { API_OPERATIONS } from '#lib/api/v1/operations.ts';
import type { ApiPrincipal } from '#lib/server/api/v1/principal.ts';
import { handleMcpRequest } from './server';

// Listing tools reads no data, so these tests need no database.
vi.mock('#lib/db/index.ts', () => ({ db: {} }));

type JsonSchema = Record<string, unknown>;

const listTools = async (): Promise<
  { name: string; inputSchema: JsonSchema }[]
> => {
  const response = await handleMcpRequest(
    new Request('https://airtrail.example/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    }),
    {} as ApiPrincipal,
  );
  return (await response.json()).result.tools;
};

const tools = await listTools();

/** Every object in the schema, with the path to it. */
const nodes = (value: unknown, path = ''): [string, JsonSchema][] => {
  if (typeof value !== 'object' || value === null) return [];
  const children = Object.entries(value).flatMap(([key, child]) =>
    nodes(child, `${path}/${key}`),
  );
  return Array.isArray(value)
    ? children
    : [[path, value as JsonSchema], ...children];
};

it('lists every MCP operation', () => {
  const expected = Object.values(API_OPERATIONS).flatMap((operation) =>
    'mcpTool' in operation && operation.mcpTool ? [operation.mcpTool] : [],
  );
  expect(tools.map(({ name }) => name).sort()).toEqual(expected.sort());
});

/*
 * A client that rejects one input schema drops the whole tool list, and
 * clients don't agree on which draft they check against.
 */
describe.each(tools)('$name input schema', ({ inputSchema }) => {
  // Each validator only knows its own draft, so the declared one is left out.
  const { $schema: _, ...schema } = inputSchema;

  it.each([
    ['draft-07', Ajv],
    ['2020-12', Ajv2020],
  ])('is valid in %s', (_draft, Validator) => {
    const ajv = new Validator({ strict: false, validateFormats: false });
    ajv.validateSchema(schema);
    expect(ajv.errors ?? []).toEqual([]);
    expect(() => ajv.compile(schema)).not.toThrow();
  });

  it('describes every array with a single item schema', () => {
    const arrays = nodes(schema).filter(([, node]) => node.type === 'array');
    for (const [path, { items }] of arrays) {
      expect(items, path).toBeTypeOf('object');
      expect(Array.isArray(items), path).toBe(false);
    }
    const keys = nodes(schema).flatMap(([, node]) => Object.keys(node));
    expect(keys).not.toContain('prefixItems');
    expect(keys).not.toContain('additionalItems');
  });
});
