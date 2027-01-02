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

import {
  createFlightPrimitive,
  createManyFlightsPrimitive,
  resolveFlightPassengerChanges,
  updateFlightPrimitive,
} from './queries';
import type { DB } from './schema';
import type { CreateFlight, CreateFlightPassenger } from './types';

const passenger = (
  userId: string | null,
  guestName: string | null = null,
): CreateFlightPassenger => ({
  userId,
  guestName,
  seat: null,
  seatNumber: null,
  seatClass: null,
  flightReason: null,
});

describe('resolveFlightPassengerChanges', () => {
  const existing = [
    { id: 1, userId: 'user-one', guestName: null },
    { id: 2, userId: null, guestName: 'Guest' },
  ];

  it('preserves IDs supplied by the flight form', () => {
    const incoming = { ...passenger('user-one'), id: 1 };
    const result = resolveFlightPassengerChanges(existing, [incoming]);

    expect(result.resolved[0]?.existing?.id).toBe(1);
    expect(result.removedIds).toEqual([2]);
  });

  it('preserves IDs for legacy payloads by passenger identity', () => {
    const result = resolveFlightPassengerChanges(existing, [
      passenger(null, 'Guest'),
    ]);

    expect(result.resolved[0]?.existing?.id).toBe(2);
    expect(result.removedIds).toEqual([1]);
  });

  it('rejects IDs from another flight', () => {
    expect(() =>
      resolveFlightPassengerChanges(existing, [
        { ...passenger('user-one'), id: 99 },
      ]),
    ).toThrow('Passenger does not belong to this flight');
  });
});

describe('flight writes', () => {
  const recordingDb = () => {
    const queries: { sql: string; parameters: readonly unknown[] }[] = [];
    const connection = {
      // The caller names the row type, so any rows a fake returns are asserted.
      executeQuery: async <R>(
        query: CompiledQuery,
      ): Promise<QueryResult<R>> => {
        queries.push(query);
        return { rows: [{ id: 1 }] as R[], numAffectedRows: 1n };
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
    const flightWrite = () =>
      queries.find(({ sql }) => /^(insert into|update) "flight"/.test(sql))!;
    return { db, flightWrite };
  };

  const clientFlight = {
    id: 999999,
    sortKey: 424242,
    date: '2026-01-01',
    datePrecision: 'day',
    from: { id: 1 },
    to: { id: 2 },
    aircraft: null,
    airline: null,
    passengers: [passenger('user-one')],
  } as unknown as CreateFlight;

  it('ignores a client id when creating a flight', async () => {
    const { db, flightWrite } = recordingDb();
    await createFlightPrimitive(db, clientFlight);

    expect(flightWrite().sql.split(' values ')[0]).not.toMatch(/"id"/);
    expect(flightWrite().parameters).not.toContain(999999);
    expect(flightWrite().parameters).not.toContain(424242);
  });

  it('ignores client ids when importing flights', async () => {
    const { db, flightWrite } = recordingDb();
    await createManyFlightsPrimitive(db, [clientFlight]);

    expect(flightWrite().sql.split(' values ')[0]).not.toMatch(/"id"/);
    expect(flightWrite().parameters).not.toContain(999999);
    expect(flightWrite().parameters).not.toContain(424242);
  });

  it('does not write custom fields into the flight row', async () => {
    const { db, flightWrite } = recordingDb();
    const withFields = { ...clientFlight, customFields: { night: 93 } };
    await createManyFlightsPrimitive(db, [withFields]);

    expect(flightWrite().sql).not.toMatch(/custom_?fields/i);
  });

  it('keeps the flight id when updating a flight', async () => {
    const { db, flightWrite } = recordingDb();
    await updateFlightPrimitive(db, 7, clientFlight);

    expect(flightWrite().sql.split(' where ')[0]).not.toMatch(/"id"/);
    expect(flightWrite().parameters).not.toContain(999999);
    expect(flightWrite().parameters).not.toContain(424242);
  });
});
