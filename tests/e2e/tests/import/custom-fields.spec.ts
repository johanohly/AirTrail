import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { chooseFiles, importButton } from '@test/helpers/import';
import { db, expect, test } from '@test/index';

// Keys that no other test uses, as all of them share the custom fields.
const PREFIX = 'roundtrip_';
const AIRLINE = { name: 'Round Trip Air', icao: 'QRT', iata: null };
const AIRCRAFT = { name: 'Round Trip 100', icao: 'QR10' };

const removeFields = () =>
  db
    .deleteFrom('customFieldDefinition')
    .where('key', 'like', `${PREFIX}%`)
    .execute();
const cleanUp = async () => {
  await removeFields();
  await db.deleteFrom('airline').where('icao', '=', AIRLINE.icao).execute();
  await db.deleteFrom('aircraft').where('icao', '=', AIRCRAFT.icao).execute();
};
test.beforeEach(cleanUp);
test.afterEach(cleanUp);

type Entities = { airport: number; airline: number; aircraft: number };
const createEntities = async (): Promise<Entities> => {
  const { airport } = await airportsFactory.getOrCreate(JFK);
  const airline = await db
    .insertInto('airline')
    .values(AIRLINE)
    .returning('id')
    .executeTakeFirstOrThrow();
  const aircraft = await db
    .insertInto('aircraft')
    .values(AIRCRAFT)
    .returning('id')
    .executeTakeFirstOrThrow();
  return { airport: airport.id, airline: airline.id, aircraft: aircraft.id };
};

/** One field of every type for `entityType`, and a value for each. */
const createFields = async (
  entityType: 'flight' | 'flight_passenger',
  { airport, airline, aircraft }: Entities,
) => {
  const options = ['Calm', 'Windy', 'Stormy'];
  const fields = [
    { fieldType: 'text', value: 'ABC', validationJson: { maxLength: 6 } },
    { fieldType: 'textarea', value: 'Two\nlines' },
    { fieldType: 'number', value: 0, validationJson: { min: 0, max: 5 } },
    { fieldType: 'duration', value: 93 },
    { fieldType: 'boolean', value: false },
    { fieldType: 'date', value: '2024-02-29' },
    { fieldType: 'select', value: 'Windy', options },
    { fieldType: 'multi-select', value: ['Stormy', 'Calm'], options },
    { fieldType: 'airport', value: airport },
    { fieldType: 'airline', value: airline },
    { fieldType: 'aircraft', value: aircraft },
  ] as const;
  const rows = await db
    .insertInto('customFieldDefinition')
    .values(
      fields.map(({ value: _value, ...field }, order) => ({
        entityType,
        key: PREFIX + field.fieldType.replace('-', '_'),
        label: `Round trip ${field.fieldType}`,
        description: `About ${entityType}`,
        fieldType: field.fieldType,
        order,
        options: 'options' in field ? JSON.stringify(field.options) : null,
        validationJson:
          'validationJson' in field
            ? JSON.stringify(field.validationJson)
            : null,
        updatedAt: new Date(),
      })),
    )
    .returning(['id', 'fieldType'])
    .execute();
  return rows.map(({ id, fieldType }) => ({
    fieldId: id,
    entityType,
    value: JSON.stringify(
      fields.find((field) => field.fieldType === fieldType)!.value,
    ),
  }));
};

const exportJson = async (page: Page) => {
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '.json' }).click(),
  ]);
  return JSON.parse(readFileSync(await download.path(), 'utf8'));
};

/** What a backup says about custom fields, without who it is about. */
const customFieldsIn = (backup: {
  customFields: { order: number }[];
  flights: { customFields: object; passengers: { customFields: object }[] }[];
}) => ({
  // Other tests have fields too, and new ones go behind those.
  fields: backup.customFields.map(({ order: _order, ...field }) => field),
  values: backup.flights.map(({ customFields, passengers }) => ({
    customFields,
    passengers: passengers.map((passenger) => passenger.customFields),
  })),
});

test('custom fields of every type survive a backup and its import', async ({
  page,
}) => {
  const entities = await createEntities();
  const values = [
    ...(await createFields('flight', entities)),
    ...(await createFields('flight_passenger', entities)),
  ];
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { flight } = await flightsFactory.create({
    userId: user.id,
    date: '2024-03-01',
    fromId: from.id,
    toId: to.id,
  });
  const passenger = await db
    .selectFrom('flightPassenger')
    .select('id')
    .where('flightId', '=', flight.id)
    .executeTakeFirstOrThrow();
  await db
    .insertInto('customFieldValue')
    .values(
      values.map((value) => ({
        ...value,
        entityId: String(
          value.entityType === 'flight' ? flight.id : passenger.id,
        ),
        updatedAt: new Date(),
      })),
    )
    .execute();

  await login(page, user);
  const backup = await exportJson(page);
  expect(backup.customFields).toHaveLength(22);
  expect(Object.keys(backup.flights[0].customFields)).toHaveLength(11);

  // Another AirTrail has neither the fields nor the flight.
  await removeFields();
  const { user: other } = await usersFactory.create();
  backup.users[0].username = other.username;
  await login(page, other);
  await chooseFiles(page, {
    name: 'airtrail.json',
    contents: JSON.stringify(backup),
  });
  await expect(
    page.getByText('Create 22 custom fields from the backup?'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Create fields' }).click();
  await page.getByRole('button', { name: 'Create 22 fields' }).click();
  await expect(page.getByText('Created 22 custom fields')).toBeVisible();
  await expect(page.getByText('from the backup?')).toBeHidden();
  await importButton(page).click();
  await expect(page.getByText('1 flight added to AirTrail')).toBeVisible();

  await login(page, other);
  expect(customFieldsIn(await exportJson(page))).toEqual(
    customFieldsIn(backup),
  );
});
