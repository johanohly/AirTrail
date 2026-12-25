import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('a custom airport keeps every edit and can be deleted only once no flight uses it', async ({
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
  const button = (name: string, index: number) =>
    settings
      .getByRole('heading', { name, exact: true })
      .locator('xpath=ancestor::div[.//button][1]')
      .getByRole('button')
      .nth(index);
  const edit = async (name: string, field: string, value: string) => {
    await button(name, 0).click();
    const editor = page.getByRole('dialog').filter({ hasText: 'Edit airport' });
    await editor.locator(`input[name="${field}"]`).fill(value);
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor).toBeHidden();
  };
  const remove = async () => {
    await button('Gravel Strip', 1).click();
    await page.getByRole('button', { name: 'Confirm' }).click();
  };

  await edit(strip.name, 'name', 'Gravel Strip');
  await edit('Gravel Strip', 'municipality', 'Moundou');
  const edited = await db
    .selectFrom('airport')
    .select(['name', 'municipality'])
    .where('id', '=', strip.id)
    .executeTakeFirst();
  expect(edited).toEqual({ name: 'Gravel Strip', municipality: 'Moundou' });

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
