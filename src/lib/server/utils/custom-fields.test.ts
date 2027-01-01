import {
  CamelCasePlugin,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type CompiledQuery,
  type QueryResult,
} from 'kysely';
import { describe, expect, it } from 'vitest';

import { fillCustomFieldValues } from './custom-field-values';
import {
  getCustomFieldEntriesToPersist,
  persistEntityCustomFieldPlan,
  type EntityCustomFieldPlan,
} from './custom-fields';

import type { DB } from '#lib/db/schema.d.ts';

describe('custom-field persistence planning', () => {
  it('keeps defaults in the write plan', () => {
    expect(
      getCustomFieldEntriesToPersist(
        new Map(),
        new Map([[1, 'default value']]),
        new Map(),
      ),
    ).toEqual(new Map([[1, 'default value']]));
  });

  it('drops no-op writes and keeps real updates', () => {
    expect(
      getCustomFieldEntriesToPersist(
        new Map<number, unknown>([
          [1, 'same'],
          [2, 'remove me'],
        ]),
        new Map(),
        new Map<number, unknown | null>([
          [1, 'same'],
          [2, null],
          [3, 'new'],
        ]),
      ),
    ).toEqual(
      new Map<number, unknown | null>([
        [2, null],
        [3, 'new'],
      ]),
    );
  });
});

describe('writing custom field values', () => {
  const recordingDb = () => {
    const queries: CompiledQuery[] = [];
    const connection = {
      executeQuery: async <R>(
        query: CompiledQuery,
      ): Promise<QueryResult<R>> => {
        queries.push(query);
        return { rows: [] };
      },
      streamQuery: () => {
        throw new Error('Not supported');
      },
    };
    const db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createIntrospector: (db) => new PostgresIntrospector(db),
        createQueryCompiler: () => new PostgresQueryCompiler(),
        createDriver: () => ({
          init: async () => {},
          acquireConnection: async () => connection,
          beginTransaction: async () => {},
          commitTransaction: async () => {},
          rollbackTransaction: async () => {},
          releaseConnection: async () => {},
          destroy: async () => {},
        }),
      },
      plugins: [new CamelCasePlugin()],
    });
    return { db, queries };
  };
  const rows = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      entityType: 'flight' as const,
      entityId: String(index),
      fieldId: 1,
      value: index,
    }));

  it('saves and clears the values of every entity with one query each', async () => {
    const { db, queries } = recordingDb();
    const entity = (entries: [number, unknown][]) => ({
      changed: true,
      mergedValues: new Map<number, unknown>(),
      entriesToPersist: new Map(entries),
    });
    const plan: EntityCustomFieldPlan = {
      entityType: 'flight_passenger',
      definitions: [],
      entities: [
        entity([
          [1, 'a'],
          [2, null],
        ]),
        entity([
          [1, ['b']],
          [3, ''],
        ]),
      ],
    };
    await persistEntityCustomFieldPlan(db, plan, ['10', '11']);

    expect(queries.map(({ sql }) => sql.split(' ')[0])).toEqual([
      'delete',
      'insert',
    ]);
    expect(queries[0]!.parameters).toEqual([
      ...[2, 'flight_passenger', '10'],
      ...[3, 'flight_passenger', '11'],
    ]);
    expect(queries[1]!.parameters).toEqual(
      expect.arrayContaining(['"a"', '["b"]', '10', '11']),
    );
    expect(queries[1]!.sql).toContain('"value" = "excluded"."value"');
  });

  it('never changes a value when it only fills empty fields', async () => {
    const { db, queries } = recordingDb();
    await fillCustomFieldValues(db, rows(600));
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toMatch(/on conflict \([^)]+\) do nothing/);
  });

  it('stays below the parameters a query can take', async () => {
    const { db, queries } = recordingDb();
    await fillCustomFieldValues(db, rows(30_000));
    for (const { parameters } of queries)
      expect(parameters.length).toBeLessThan(65_535);
  });
});
