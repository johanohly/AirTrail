import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const daysFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const seedFlights = async (page: Page, flights: [string, string][]) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  for (const [flightNumber, date] of flights) {
    await flightsFactory.create({
      userId: user.id,
      flightNumber,
      fromId: jfk.id,
      toId: lhr.id,
      date,
    });
  }
  await login(page, user);
  await page.goto('/flights');
};

const flightList = (page: Page) =>
  page.getByRole('dialog').filter({ hasText: /(All|Upcoming|Past) Flights/ });

const flightRow = (page: Page, flightNumber: string) =>
  flightList(page).getByText(flightNumber, { exact: true });

test.describe('Upcoming and past flights', () => {
  test('switches between upcoming and past and remembers the choice', async ({
    page,
  }) => {
    await seedFlights(page, [
      ['BA100', '2024-03-01'],
      ['BA200', daysFromNow(30)],
    ]);
    const list = flightList(page);
    await expect(flightRow(page, 'BA100')).toBeVisible();
    await expect(flightRow(page, 'BA200')).toBeVisible();
    await expect(list.getByRole('tab', { name: 'All' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await list.getByRole('tab', { name: 'Upcoming' }).click();
    await expect(
      list.getByRole('heading', { name: 'Upcoming Flights' }),
    ).toBeVisible();
    await expect(flightRow(page, 'BA200')).toBeVisible();
    await expect(flightRow(page, 'BA100')).toHaveCount(0);

    await list.getByRole('tab', { name: 'Past' }).click();
    await expect(flightRow(page, 'BA100')).toBeVisible();
    await expect(flightRow(page, 'BA200')).toHaveCount(0);

    await list.getByRole('tab', { name: 'Upcoming' }).click();
    await page.reload();
    await expect(
      flightList(page).getByRole('tab', { name: 'Upcoming' }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(flightRow(page, 'BA200')).toBeVisible();
    await expect(flightRow(page, 'BA100')).toHaveCount(0);
  });

  test('statistics follow the chosen view', async ({ page }) => {
    await seedFlights(page, [
      ['BA100', '2024-03-01'],
      ['BA200', daysFromNow(30)],
      ['BA300', daysFromNow(60)],
    ]);
    await flightList(page).getByRole('tab', { name: 'Upcoming' }).click();
    await page.goto('/statistics');

    const statistics = page.getByRole('dialog');
    await expect(
      statistics.getByRole('tab', { name: 'Upcoming' }),
    ).toHaveAttribute('aria-selected', 'true');
    // Every flight in Upcoming is upcoming, so none is left out of the totals.
    await expect(statistics.getByText('Distance')).toBeVisible();
    await expect(statistics.getByRole('switch')).toHaveCount(0);
    await expect(statistics.getByText('No completed flights yet')).toHaveCount(
      0,
    );

    await statistics.getByRole('tab', { name: 'All' }).click();
    await expect(
      statistics.getByText('Excluding 2 upcoming flights'),
    ).toBeVisible();

    await statistics.getByRole('tab', { name: 'Past' }).click();
    await expect(statistics.getByText('Distance')).toBeVisible();
    await expect(statistics.getByRole('switch')).toHaveCount(0);
  });

  test('offers a way back to all flights when the view is empty', async ({
    page,
  }) => {
    await seedFlights(page, [['BA100', '2024-03-01']]);
    const list = flightList(page);

    await list.getByRole('tab', { name: 'Upcoming' }).click();
    await expect(list.getByText('No upcoming flights')).toBeVisible();

    await list.getByRole('button', { name: 'Show all flights' }).click();
    await expect(list.getByRole('tab', { name: 'All' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(flightRow(page, 'BA100')).toBeVisible();
  });

  test('hides the tabs when there are no flights', async ({ page }) => {
    const { user } = await usersFactory.create();
    await login(page, user);
    await page.goto('/flights');

    await expect(page.getByText('No flights yet')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Upcoming' })).toHaveCount(0);
  });
});
