import type { Transaction } from 'kysely';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  hasCustomFields,
  saveImportedCustomFields,
  valuesOfNewFlights,
  valuesOfStoredFlights,
} from './import-custom-fields';

import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight } from '#lib/db/types.ts';

const mocks = vi.hoisted(() => ({
  listActiveDefinitions: vi.fn(),
  fillCustomFieldValues: vi.fn(),
}));
vi.mock('#lib/server/utils/custom-fields.ts', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('#lib/server/utils/custom-fields.ts')
  >()),
  listActiveDefinitions: mocks.listActiveDefinitions,
}));
vi.mock('#lib/server/utils/custom-field-values.ts', () => ({
  fillCustomFieldValues: mocks.fillCustomFieldValues,
}));

const definition = (id: number, key: string, values: object = {}) => ({
  id,
  key,
  label: key,
  fieldType: 'text',
  required: false,
  defaultValue: null,
  options: null,
  validationJson: null,
  ...values,
});
const fields: Record<string, object[]> = {
  flight: [
    definition(1, 'night', { fieldType: 'duration' }),
    definition(2, 'rules', { fieldType: 'select', options: ['VFR', 'IFR'] }),
    definition(3, 'booking', { required: true, defaultValue: 'none' }),
  ],
  flight_passenger: [definition(4, 'pic'), definition(5, 'night')],
};

/** Values that are stored already, as `type:entity:field`. */
let stored: Set<string>;
type Row = { entityType: string; entityId: string; fieldId: number };

beforeEach(() => {
  stored = new Set();
  mocks.listActiveDefinitions
    .mockReset()
    .mockImplementation(async (_: unknown, type: string) => fields[type]);
  mocks.fillCustomFieldValues
    .mockReset()
    .mockImplementation(async (_: unknown, rows: Row[]) =>
      rows.filter(
        ({ entityType, entityId, fieldId }) =>
          !stored.has(`${entityType}:${entityId}:${fieldId}`),
      ),
    );
});

type Passenger = {
  id: number;
  flightId: number;
  userId: string | null;
  guestName: string | null;
};
const transaction = (passengers: Passenger[] = []) => {
  const query = {
    select: () => query,
    where: () => query,
    orderBy: () => query,
    forUpdate: () => query,
    execute: async () => passengers,
  };
  return {
    selectFrom: vi.fn(() => query),
  } as unknown as Transaction<DB>;
};

const flight = (
  customFields: Record<string, unknown> | undefined,
  ...passengers: {
    userId?: string;
    guestName?: string;
    customFields?: object;
  }[]
) =>
  ({
    customFields,
    passengers: passengers.length ? passengers : [{ userId: 'me' }],
  }) as unknown as CreateFlight;
const save = (...flights: CreateFlight[]) =>
  saveImportedCustomFields(
    transaction(),
    valuesOfNewFlights(
      flights,
      flights.map(({ passengers }, index) => ({
        id: 100 + index,
        passengerIds: passengers.map(
          (_, position) => 1000 + index * 10 + position,
        ),
      })),
    ),
  );
const written = () => mocks.fillCustomFieldValues.mock.calls[0]?.[1];

describe('custom fields of new flights', () => {
  it('gives flight and passenger values to the right owner in one write', async () => {
    await save(
      flight(
        { night: 93 },
        { userId: 'me', customFields: { pic: 'Self' } },
        { guestName: 'Anna', customFields: { night: 'x' } },
      ),
      flight({ rules: 'VFR' }),
    );
    expect(mocks.fillCustomFieldValues).toHaveBeenCalledTimes(1);
    expect(written()).toEqual([
      { entityType: 'flight', entityId: '100', fieldId: 1, value: 93 },
      {
        entityType: 'flight_passenger',
        entityId: '1000',
        fieldId: 4,
        value: 'Self',
      },
      {
        entityType: 'flight_passenger',
        entityId: '1001',
        fieldId: 5,
        value: 'x',
      },
      { entityType: 'flight', entityId: '101', fieldId: 2, value: 'VFR' },
    ]);
  });

  it('asks the database nothing when a file has no custom fields', async () => {
    for (const values of [undefined, {}, { night: null }]) {
      expect(hasCustomFields(flight(values))).toBe(false);
      await save(flight(values));
    }
    expect(mocks.listActiveDefinitions).not.toHaveBeenCalled();
    expect(mocks.fillCustomFieldValues).not.toHaveBeenCalled();
  });

  it.each([
    ['a value of the wrong type', { night: '1:33' }, 'must be a duration'],
    ['an unknown option', { rules: 'SVFR' }, 'must be one of'],
    ['a passenger field on the flight', { pic: 'Self' }, 'no custom field'],
    ['a field by its id', { 1: 93 }, 'no custom field'],
    ['a name from the prototype', { constructor: 'x' }, 'no custom field'],
  ])('refuses %s', async (_, values, message) => {
    await expect(save(flight(values))).rejects.toThrow(message);
    expect(mocks.fillCustomFieldValues).not.toHaveBeenCalled();
  });

  it('neither requires fields nor fills in defaults', async () => {
    await save(flight({ night: 0 }));
    expect(written()).toMatchObject([{ fieldId: 1, value: 0 }]);
  });
});

describe('custom fields of flights that were there already', () => {
  const passengers: Passenger[] = [
    { id: 50, flightId: 5, userId: 'me', guestName: null },
    { id: 51, flightId: 5, userId: null, guestName: 'Anna' },
    { id: 60, flightId: 6, userId: 'someone-else', guestName: null },
  ];
  const values = flight(
    { night: 93 },
    { userId: 'me', customFields: { pic: 'Self' } },
    { guestName: 'Anna', customFields: { pic: 'Anna' } },
  );
  const owners = async (flightId: number, mode: 'personal' | 'restore') =>
    (
      await valuesOfStoredFlights(
        transaction(passengers.filter((p) => p.flightId === flightId)),
        [{ flightId, flight: values }],
        { userId: 'me', mode },
      )
    ).map(({ entityType, entityId }) => `${entityType}:${entityId}`);

  it('fills only the own passenger fields in a personal import', async () => {
    expect(await owners(5, 'personal')).toEqual([
      'flight:5',
      'flight_passenger:50',
    ]);
  });

  it('leaves a flight alone that the importing user is not on', async () => {
    expect(await owners(6, 'personal')).toEqual([]);
  });

  it('fills every passenger of the file when restoring', async () => {
    expect(await owners(5, 'restore')).toEqual([
      'flight:5',
      'flight_passenger:50',
      'flight_passenger:51',
    ]);
  });

  it('counts the flights that got a value, not those that had one', async () => {
    stored = new Set(['flight:5:1']);
    const fill = (flightId: number) => ({
      flightId,
      entityType: 'flight' as const,
      entityId: flightId,
      values: { night: 93 },
    });
    expect(
      await saveImportedCustomFields(transaction(), [fill(5), fill(7)]),
    ).toEqual(new Set([7]));
  });

  it('does not look for passengers without custom fields', async () => {
    const trx = transaction(passengers);
    await valuesOfStoredFlights(trx, [{ flightId: 5, flight: flight({}) }], {
      userId: 'me',
      mode: 'personal',
    });
    expect(trx.selectFrom).not.toHaveBeenCalled();
  });
});
