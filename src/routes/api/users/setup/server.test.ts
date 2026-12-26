import type { CompiledQuery, QueryResult } from 'kysely';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  queries: [] as string[],
  users: [] as { id: string }[],
  createSession: vi.fn(),
}));

vi.mock('#lib/db/index.ts', async () => {
  const {
    CamelCasePlugin,
    Kysely,
    PostgresAdapter,
    PostgresIntrospector,
    PostgresQueryCompiler,
  } = await import('kysely');
  const connection = {
    // The caller names the row type, so any rows a fake returns are asserted.
    executeQuery: async <R>({
      sql,
    }: CompiledQuery): Promise<QueryResult<R>> => {
      mocks.queries.push(sql);
      if (sql.startsWith('select') && sql.includes('from "user"')) {
        // The existing users are legacy accounts: none is the owner and none
        // has the username being set up, so only an unfiltered lookup finds
        // them.
        if (sql.includes(' where ')) return { rows: [] };
        return { rows: mocks.users.slice(0, 1) as R[] };
      }
      if (sql.startsWith('insert into "user"')) {
        return { rows: [], numAffectedRows: 1n };
      }
      return { rows: [] };
    },
    streamQuery: () => {
      throw new Error('Not supported');
    },
  };
  const db = new Kysely({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
      createDriver: () => ({
        init: async () => {},
        acquireConnection: async () => connection,
        beginTransaction: async () => {
          mocks.queries.push('begin');
        },
        commitTransaction: async () => {
          mocks.queries.push('commit');
        },
        rollbackTransaction: async () => {
          mocks.queries.push('rollback');
        },
        releaseConnection: async () => {},
        destroy: async () => {},
      }),
    },
    plugins: [new CamelCasePlugin()],
  });
  return { db };
});
vi.mock('#lib/server/auth.ts', () => ({ lucia: {} }));
vi.mock('#lib/server/utils/auth.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/utils/auth.ts')>()),
  createSession: mocks.createSession,
}));
vi.mock('#lib/server/utils/hash.ts', () => ({
  hashArgon2: async () => 'hash',
}));

const { POST } = await import('./+server');

const setup = () =>
  (POST as (event: object) => Promise<Response>)({
    cookies: {},
    request: new Request('http://airtrail.example/api/users/setup', {
      method: 'POST',
      body: new URLSearchParams({
        username: 'mallory',
        password: 'password123',
        displayName: 'Mallory',
      }),
    }),
  });

beforeEach(() => {
  mocks.queries.length = 0;
  mocks.users = [];
  mocks.createSession.mockReset();
});

describe('setup', () => {
  it('refuses once any user exists, owner or not', async () => {
    mocks.users = [{ id: 'legacy-admin' }];
    await setup();
    expect(mocks.queries.some((q) => q.startsWith('insert'))).toBe(false);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('creates the owner under a table lock on an empty instance', async () => {
    await setup();
    const lock = mocks.queries.findIndex((q) => q.startsWith('LOCK TABLE'));
    const check = mocks.queries.findIndex((q) => q.startsWith('select'));
    const insert = mocks.queries.findIndex((q) => q.startsWith('insert'));
    expect(mocks.queries[0]).toBe('begin');
    expect(lock).toBeGreaterThan(0);
    expect(check).toBeGreaterThan(lock);
    expect(insert).toBeGreaterThan(check);
    expect(mocks.queries.at(-1)).toBe('commit');
    expect(mocks.createSession).toHaveBeenCalledOnce();
  });
});
