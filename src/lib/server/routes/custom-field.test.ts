import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NewCustomField } from '#lib/zod/custom-field.ts';

const mocks = vi.hoisted(() => ({
  existing: [] as object[],
  field: undefined as object | undefined,
  updated: null as object | null,
  inserted: [] as { key: string; order: number }[],
}));

vi.mock('#lib/db/index.ts', () => {
  const select = {
    select: () => select,
    where: () => select,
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

const callerWith = (...permissions: string[]) =>
  customFieldRouter.createCaller({
    session: {},
    user: { id: 'me' },
    authorization: {
      userId: 'me',
      isOwner: false,
      permissions: new Set(permissions),
    },
  } as never);
const create = (caller: ReturnType<typeof callerWith>, ...labels: string[]) =>
  caller.createDefinitions(
    labels.map((label) => ({
      entityType: 'flight',
      label,
      fieldType: 'duration',
    })),
  );

beforeEach(() => {
  mocks.existing = [];
  mocks.inserted = [];
  mocks.field = undefined;
  mocks.updated = null;
});

describe('creating several custom fields', () => {
  it('puts them behind the fields there are, each with its own key', async () => {
    mocks.existing = [{ entityType: 'flight', key: 'night', order: 4 }];
    await create(callerWith('custom_fields.manage'), 'Night', 'IFR', 'IFR');
    expect(mocks.inserted).toMatchObject([
      { key: 'night_2', order: 5 },
      { key: 'ifr', order: 6 },
      { key: 'ifr_2', order: 7 },
    ]);
  });

  it('creates none of them when one needs options', async () => {
    await expect(
      callerWith('custom_fields.manage').createDefinitions([
        { entityType: 'flight', label: 'Night', fieldType: 'duration' },
        { entityType: 'flight', label: 'Rules', fieldType: 'select' },
      ]),
    ).rejects.toThrow();
    expect(mocks.inserted).toEqual([]);
  });

  it('keeps what a backup says about them, in both lists at once', async () => {
    mocks.existing = [{ entityType: 'flight', key: 'night', order: 4 }];
    const manager = callerWith('custom_fields.manage');
    const meal = {
      entityType: 'flight_passenger',
      key: 'meal__type',
      label: 'Meal',
      fieldType: 'select',
      options: ['Vegan', 'Standard'],
      defaultValue: 'Standard',
      required: true,
      order: 3,
    } satisfies NewCustomField;
    const rules = {
      entityType: 'flight',
      key: 'rules',
      label: 'Rules',
      fieldType: 'text',
      order: 2,
    } as const;
    const created = await manager.createDefinitions([meal, rules]);
    expect(created).toMatchObject([
      { key: 'meal__type', order: 3, required: true, active: true },
      { key: 'rules', order: 7 },
    ]);
  });

  it('refuses a key that is taken, and says which field it is', async () => {
    mocks.existing = [{ entityType: 'flight', key: 'night', order: 4 }];
    const night = {
      entityType: 'flight',
      key: 'night',
      label: 'Night time',
      fieldType: 'duration',
    } as const;
    const manager = callerWith('custom_fields.manage');
    await expect(manager.createDefinitions([night])).rejects.toThrow(
      'Night time: there is a custom field "night" already',
    );
    await expect(
      manager.createDefinitions([{ ...night, entityType: 'flight_passenger' }]),
    ).resolves.toHaveLength(1);
  });

  it('is only for those who manage custom fields', async () => {
    await expect(
      create(callerWith('flight.import.own'), 'Night'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('adding an option', () => {
  const manager = callerWith('custom_fields.manage');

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
      callerWith('flight.import.own').addOption({ id: 1, option: 'IFR' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
