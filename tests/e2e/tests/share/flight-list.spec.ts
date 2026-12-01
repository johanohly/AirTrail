import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { expect, test } from '@test/index';

test.describe('Shared flight list', () => {
  test('scrolls through a long shared flight list', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const ids: number[] = [];
    for (let day = 1; day <= 60; day++) {
      const { flight } = await flightsFactory.create({
        userId: user.id,
        date: `2024-${day <= 31 ? '01' : '02'}-${String(((day - 1) % 31) + 1).padStart(2, '0')}`,
        fromId: from.id,
        toId: to.id,
      });
      ids.push(flight.id);
    }

    const slug = `e2e-${crypto.randomUUID()}`;
    await db
      .insertInto('publicShare')
      .values({ userId: user.id, slug, showFlightList: true })
      .execute();

    await page.goto(`/share/${slug}`);
    await page.getByRole('button', { name: 'Flight List' }).click();
    const list = page.getByRole('dialog').filter({ hasText: 'All Flights' });
    await expect(list).toBeVisible();

    const newest = list.locator(`#flight-list-row-${ids.at(-1)}`);
    const oldest = list.locator(`#flight-list-row-${ids[0]}`);
    await expect(newest).toBeVisible();
    await expect(oldest).toHaveCount(0);

    await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(oldest).toBeInViewport();
    await expect(newest).toHaveCount(0);
  });
});
