import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  existing: [] as object[],
  field: undefined as object | undefined,
  updated: null as object | null,
  inserted: [] as { key: string; order: number }[],
}));

vi.mock('#lib/db/index.ts', () => {
  const select = {
    select: () => select,
    execute: async () => mocks.existing,
  };
  const insert = {
    values: (rows: { key: string; order: number }[]) => {
      mocks.inserted = rows;
      return insert;
    },
    returningAll: () => insert,
    execute: async () => mocks.inserted,
  };
  const one = {
    where: () => one,
    forUpdate: () => one,
    executeTakeFirst: async () => mocks.field,
  };
  const update = {
    set: (values: object) => {
      mocks.updated = values;
      return update;
    },
    where: () => update,
    returningAll: () => update,
    executeTakeFirstOrThrow: async () => mocks.field,
  };
  const trx = {
    selectFrom: () => ({ ...select, selectAll: () => one }),
    insertInto: () => insert,
    updateTable: () => update,
  };
  return {
    db: {
      transaction: () => ({
        execute: (run: (connection: object) => unknown) => run(trx),
      }),
    },
  };
});

const { customFieldRouter } = await import('./custom-field');

const caller = (...permissions: string[]) =>
  customFieldRouter.createCaller({
    session: {},
    user: { id: 'me' },
    authorization: {
      userId: 'me',
      isOwner: false,
      permissions: new Set(permissions),
    },
  } as never);
const field = (key: string, values: object = {}) => ({
  entityType: 'flight' as const,
  key,
  label: key,
  fieldType: 'duration' as const,
  ...values,
});

beforeEach(() => {
  mocks.existing = [];
  mocks.inserted = [];
  mocks.field = undefined;
  mocks.updated = null;
});

describe('creating several custom fields', () => {
  it('puts them behind the fields there are', async () => {
    mocks.existing = [{ entityType: 'flight', key: 'booking', order: 4 }];
    await caller('custom_fields.manage').createDefinitions([
      field('night'),
      field('ifr'),
    ]);
    expect(mocks.inserted).toMatchObject([
      { key: 'night', order: 5 },
      { key: 'ifr', order: 6 },
    ]);
  });

  it.each([
    ['a key that exists', [field('night'), field('booking')]],
    ['the same key twice', [field('night'), field('night')]],
    [
      'a field without its options',
      [field('night'), field('rules', { fieldType: 'select' })],
    ],
  ])('creates none of them with %s', async (_, fields) => {
    mocks.existing = [{ entityType: 'flight', key: 'booking', order: 0 }];
    await expect(
      caller('custom_fields.manage').createDefinitions(fields),
    ).rejects.toThrow();
    expect(mocks.inserted).toEqual([]);
  });

  it('allows the same key for flights and passengers', async () => {
    await caller('custom_fields.manage').createDefinitions([
      field('night'),
      field('night', { entityType: 'flight_passenger' }),
    ]);
    expect(mocks.inserted).toHaveLength(2);
  });

  it('is only for those who manage custom fields', async () => {
    await expect(
      caller('flight.import.own').createDefinitions([field('night')]),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('adding an option', () => {
  const manager = caller('custom_fields.manage');

  it('adds it to a select field once', async () => {
    mocks.field = { id: 1, fieldType: 'select', options: ['VFR'] };
    await manager.addOption({ id: 1, option: 'IFR' });
    expect(mocks.updated).not.toBeNull();

    mocks.updated = null;
    await manager.addOption({ id: 1, option: 'VFR' });
    expect(mocks.updated).toBeNull();
  });

  it('refuses fields without options and fields that are gone', async () => {
    mocks.field = { id: 1, fieldType: 'text', options: null };
    await expect(
      manager.addOption({ id: 1, option: 'IFR' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    mocks.field = undefined;
    await expect(
      manager.addOption({ id: 1, option: 'IFR' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('is only for those who manage custom fields', async () => {
    await expect(
      caller('flight.import.own').addOption({ id: 1, option: 'IFR' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
