import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('a custom airport can be deleted only once no flight uses it', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: strip } = await airportsFactory.getOrCreate({
    icao: 'QQQU',
    name: 'Grass Strip',
    lat: 10.5,
    lon: 20.5,
    country: 'TD',
    continent: 'AF',
    tz: 'Africa/Ndjamena',
    type: 'small_airport',
  });
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { flight } = await flightsFactory.create({
    userId: user.id,
    date: '2025-06-01',
    fromId: strip.id,
    toId: to.id,
  });

  await login(page, user);
  await page.locator('id=settings-button').click();
  const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await settings.getByRole('button', { name: 'Data', exact: true }).click();
  await settings.getByRole('button', { name: 'Custom Airports' }).click();
  // The buttons only have icons: edit and remove.
  const remove = async () => {
    await settings
      .getByRole('heading', { name: strip.name })
      .locator('xpath=ancestor::div[.//button][1]')
      .getByRole('button')
      .nth(1)
      .click();
    await page.getByRole('button', { name: 'Confirm' }).click();
  };

  await remove();
  await expect(page.getByText(/used by \d+ flight/)).toBeVisible();
  const { fromId } = await db
    .selectFrom('flight')
    .select('fromId')
    .where('id', '=', flight.id)
    .executeTakeFirstOrThrow();
  expect(fromId).toBe(strip.id);

  await db.deleteFrom('flight').where('id', '=', flight.id).execute();
  await remove();
  await expect(page.getByText('Airport removed')).toBeVisible();
  const saved = await db
    .selectFrom('airport')
    .select('id')
    .where('id', '=', strip.id)
    .executeTakeFirst();
  expect(saved).toBeUndefined();
});
