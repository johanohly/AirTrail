import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test.describe('Flight list scrolling', () => {
  test('stays put when a focused row scrolls out of the list', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const ids: number[] = [];
    for (let month = 1; month <= 12; month++) {
      for (let day = 1; day <= 6; day++) {
        const date = `2024-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const { flight } = await flightsFactory.create({
          userId: user.id,
          date,
          fromId: from.id,
          toId: to.id,
        });
        ids.push(flight.id);
      }
    }
    await login(page, user);
    await page.goto('/');
    await page.getByTestId('list-flights-button').click();

    const list = page.getByRole('dialog').filter({ hasText: 'All Flights' });
    const newest = list.locator(`#flight-list-row-${ids.at(-1)}`);
    const oldest = list.locator(`#flight-list-row-${ids[0]}`);
    await newest.getByRole('button', { name: 'Edit flight' }).focus();

    await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(oldest).toBeInViewport();
    await expect(newest).toHaveCount(0);
    // The row that held focus is gone; the list must not jump back to it or
    // to the first control.
    await page.waitForTimeout(500);
    await expect(oldest).toBeInViewport();
  });
});
