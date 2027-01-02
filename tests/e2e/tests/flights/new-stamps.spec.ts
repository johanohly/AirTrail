import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import {
  openAddFlightModal,
  pickAirport,
  setDateTime,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { db, expect, test } from '@test/index';

test('a flight is saved even when its stamps fail, which come on the next visit', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const stampedAirports = async () => {
    const row = await db
      .selectFrom('userRecap')
      .select('airportIds')
      .where('userId', '=', user.id)
      .executeTakeFirst();
    return row?.airportIds;
  };
  await login(page, user);
  await expect.poll(stampedAirports).toEqual([]);

  await page.route('**/api/trpc/recap.record**', (route) => route.abort());
  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await setDateTime(modal, 'departure', { date: '2024-06-02' });
  await submitFlightForm(page, modal);
  await expect(page.getByText(/flight added/i)).toBeVisible();
  expect(await stampedAirports()).toEqual([]);

  await page.unroute('**/api/trpc/recap.record**');
  await page.reload();
  const stamps = page.locator('[data-stamp-moment]');
  await expect(stamps).toContainText('Stamps 1 and 2');
  expect(await stampedAirports()).toEqual([from.id, to.id]);
  await stamps.getByRole('link').click();
  await expect(page).toHaveURL(/recap\?year=2024&book=stamps/);
});
