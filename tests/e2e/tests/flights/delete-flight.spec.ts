import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('a flight is deleted only after typing its route', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const create = async (date: string) => {
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
    return flight.id;
  };
  const kept = await create('2024-01-15');
  const deleted = await create('2024-02-15');
  const storedIds = async () => {
    const rows = await db
      .selectFrom('flightPassenger')
      .select('flightId')
      .where('userId', '=', user.id)
      .execute();
    return rows.map(({ flightId }) => flightId).sort((a, b) => a - b);
  };

  await login(page, user);
  await page.getByTestId('list-flights-button').click();
  const row = page.locator(`#flight-list-row-${deleted}`);
  const confirmation = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Delete flight', exact: true }),
  });
  const confirm = confirmation.getByRole('button', {
    name: 'Delete flight',
    exact: true,
  });
  const askToDelete = async () => {
    await row.getByTestId('flight-actions-button').click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(confirm).toBeDisabled();
  };

  await askToDelete();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(row).toBeVisible();
  expect(await storedIds()).toEqual([kept, deleted]);

  await askToDelete();
  await confirmation.getByRole('textbox').fill('JFK-LHR');
  await confirm.click();
  await expect(page.getByText(/flight deleted/i)).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(page.locator(`#flight-list-row-${kept}`)).toBeVisible();
  expect(await storedIds()).toEqual([kept]);
});
