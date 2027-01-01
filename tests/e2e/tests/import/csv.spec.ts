import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { customFieldsFactory } from '@test/factories/custom-fields';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { clickUntil } from '@test/helpers/import';
import { db, expect, test } from '@test/index';

const LOGBOOK = `Date;From;Dep time;To;Arr time;Logbook night;Logbook pilot;Remarks
17.02.2010;EGLL;10:00;KJFK;12:55;1:33;Self;First crossing
23.02.2010;KJFK Kennedy;19:00;EGLL Heathrow;07:10;n/a;Anna Brunner;
30.02.2010;EGLL;10:00;KJFK;12:55;0:10;Self;
Total;;;;;1:43;;`;

const openFile = async (page: Page) => {
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const file = page.locator('#file');
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('label[for="csv"]').click();
  await clickUntil(next, file);
  await file.setInputFiles({
    name: 'logbook.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(LOGBOOK),
  });
  await clickUntil(next, page.getByText('8 of 8 columns matched'));
  await clickUntil(next, page.getByText('How your flights will look'));
};

const storedFlights = async (userId: string) => {
  const flights = await db
    .selectFrom('flight')
    .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
    .select([
      'flight.id',
      'flightPassenger.id as passengerId',
      'date',
      'departure',
      'arrival',
      'note',
    ])
    .where('flightPassenger.userId', '=', userId)
    .orderBy('date')
    .execute();
  return await Promise.all(
    flights.map(async ({ id, passengerId, ...flight }) => {
      const valueOf = async (
        entityType: 'flight' | 'flight_passenger',
        entityId: number,
      ) =>
        (
          await db
            .selectFrom('customFieldValue')
            .select('value')
            .where('entityType', '=', entityType)
            .where('entityId', '=', String(entityId))
            .execute()
        ).map(({ value }) => value);
      return {
        ...flight,
        night: await valueOf('flight', id),
        pilot: await valueOf('flight_passenger', passengerId),
      };
    }),
  );
};

test('a logbook is checked first, and importing it again only fills empty fields', async ({
  page,
}) => {
  for (const airport of [JFK, LHR]) await airportsFactory.getOrCreate(airport);
  const night = await customFieldsFactory.getOrCreate({
    entityType: 'flight',
    key: 'logbook_night',
    label: 'Logbook night',
    fieldType: 'duration',
  });
  await customFieldsFactory.getOrCreate({
    entityType: 'flight_passenger',
    key: 'logbook_pilot',
    label: 'Logbook pilot',
    fieldType: 'text',
  });
  const { user } = await usersFactory.create();
  await login(page, user);

  await openFile(page);
  for (const problem of [
    "Logbook night: “n/a” isn't a duration",
    "The date 30.02.2010 doesn't exist",
    'It looks like a row with totals',
  ])
    await expect(page.getByText(problem)).toBeVisible();
  expect(await storedFlights(user.id)).toEqual([]);

  await page.getByRole('button', { name: 'Import 2 flights' }).click();
  await expect(page.getByText('Successfully imported 2 flights')).toBeVisible();
  const imported = [
    {
      date: '2010-02-17',
      departure: '2010-02-17T10:00:00.000Z',
      arrival: '2010-02-17T17:55:00.000Z',
      note: 'First crossing',
      night: [93],
      pilot: ['Self'],
    },
    {
      date: '2010-02-23',
      departure: '2010-02-24T00:00:00.000Z',
      arrival: '2010-02-24T07:10:00.000Z',
      note: null,
      night: [],
      pilot: ['Anna Brunner'],
    },
  ];
  expect(await storedFlights(user.id)).toEqual(imported);

  // One value was corrected by hand since, and another one removed.
  const own = await db
    .selectFrom('flightPassenger')
    .select(['id', 'flightId'])
    .where('userId', '=', user.id)
    .execute();
  await db
    .updateTable('customFieldValue')
    .set({ value: JSON.stringify(40) })
    .where('fieldId', '=', night.id)
    .where(
      'entityId',
      'in',
      own.map(({ flightId }) => String(flightId)),
    )
    .execute();
  await db
    .deleteFrom('customFieldValue')
    .where('entityType', '=', 'flight_passenger')
    .where(
      'entityId',
      'in',
      own.map(({ id }) => String(id)),
    )
    .execute();

  await login(page, user);
  await openFile(page);
  await page.getByRole('button', { name: 'Import 2 flights' }).click();
  await expect(page.getByText('Successfully updated 2 flights')).toBeVisible();
  expect(await storedFlights(user.id)).toEqual([
    { ...imported[0], night: [40] },
    imported[1],
  ]);
});
