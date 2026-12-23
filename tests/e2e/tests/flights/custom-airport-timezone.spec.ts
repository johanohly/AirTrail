import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test.use({ viewport: { width: 390, height: 844 } });

test('can pick the timezone of a custom airport on a phone', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport } = await airportsFactory.getOrCreate({
    icao: 'QQTZ',
    name: 'Timezone Strip',
    lat: 10.5,
    lon: 20.5,
    country: 'TD',
    continent: 'AF',
    tz: 'Africa/Ndjamena',
    type: 'small_airport',
  });
  // A retry finds the airport with the timezone picked below.
  await db
    .updateTable('airport')
    .set({ tz: 'Africa/Ndjamena' })
    .where('id', '=', airport.id)
    .execute();
  await login(page, user);

  await page.locator('id=settings-button').click();
  const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await settings.getByRole('button', { name: 'Data', exact: true }).click();
  await settings.getByRole('button', { name: 'Custom Airports' }).click();
  // The buttons only have icons: edit and remove.
  await settings
    .getByRole('heading', { name: airport.name })
    .locator('xpath=ancestor::div[.//button][1]')
    .getByRole('button')
    .first()
    .click();

  const timezone = page.getByPlaceholder('Select a timezone');
  await timezone.click();
  await timezone.fill('Lagos');
  await page.getByRole('option', { name: 'Africa/Lagos' }).click();
  await expect(timezone).toHaveValue('Africa/Lagos');

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Airport updated')).toBeVisible();
  const saved = await db
    .selectFrom('airport')
    .select('tz')
    .where('id', '=', airport.id)
    .executeTakeFirstOrThrow();
  expect(saved.tz).toBe('Africa/Lagos');
});
