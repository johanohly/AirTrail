import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

const createFlightFromCustomAirport = async (icao: string, name: string) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate({
    icao,
    name,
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
    fromId: from.id,
    toId: to.id,
  });
  return { user, from, flight };
};

test.describe('Custom airports', () => {
  test('cannot be deleted while a flight uses them', async ({ page }) => {
    const name = 'Used Strip';
    const { user, from, flight } = await createFlightFromCustomAirport(
      'QQQU',
      name,
    );
    await login(page, user);

    await page.locator('id=settings-button').click();
    const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
    await settings.getByRole('button', { name: 'Data', exact: true }).click();
    await settings.getByRole('button', { name: 'Custom Airports' }).click();
    // The buttons only have icons: edit and remove.
    await settings
      .getByRole('heading', { name })
      .locator('xpath=ancestor::div[.//button][1]')
      .getByRole('button')
      .nth(1)
      .click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText(/used by \d+ flight/)).toBeVisible();

    const saved = await db
      .selectFrom('flight')
      .select('fromId')
      .where('id', '=', flight.id)
      .executeTakeFirstOrThrow();
    expect(saved.fromId).toBe(from.id);
  });

  test('can be deleted when no flight uses them', async ({ page }) => {
    const { user } = await usersFactory.create();
    const name = 'Unused Strip';
    const { airport } = await airportsFactory.getOrCreate({
      icao: 'QQQD',
      name,
      lat: 10.5,
      lon: 20.5,
      country: 'TD',
      continent: 'AF',
      tz: 'Africa/Ndjamena',
      type: 'small_airport',
    });
    await login(page, user);

    await page.locator('id=settings-button').click();
    const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
    await settings.getByRole('button', { name: 'Data', exact: true }).click();
    await settings.getByRole('button', { name: 'Custom Airports' }).click();
    await settings
      .getByRole('heading', { name })
      .locator('xpath=ancestor::div[.//button][1]')
      .getByRole('button')
      .nth(1)
      .click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Airport removed')).toBeVisible();

    const saved = await db
      .selectFrom('airport')
      .select('id')
      .where('id', '=', airport.id)
      .executeTakeFirst();
    expect(saved).toBeUndefined();
  });

  test('a flight without its airport can be edited', async ({ page }) => {
    const { user, flight } = await createFlightFromCustomAirport(
      'QQQM',
      'Missing Strip',
    );
    await db
      .updateTable('flight')
      .set({ fromId: null })
      .where('id', '=', flight.id)
      .execute();
    await login(page, user);

    await page.goto('/flights');
    await page
      .locator(`#flight-list-row-${flight.id}`)
      .getByRole('button', { name: 'Edit flight' })
      .click();
    const editModal = page
      .getByRole('dialog')
      .filter({ hasText: 'Edit flight' });
    await editModal.getByRole('button', { name: 'Save' }).click();
    await expect(
      editModal.getByText('Select a departure airport'),
    ).toBeVisible();
  });
});
