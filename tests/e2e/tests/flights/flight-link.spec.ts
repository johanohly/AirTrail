import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test.describe('Flight links', () => {
  test('opens the linked flight on the map', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);

    await page.goto(`/?flight=${flight.id}`);

    await expect(
      page.getByRole('button', { name: 'Open route details' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/');
  });

  test('opens a flight the saved time view hides', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);
    await page.evaluate(() =>
      localStorage.setItem('airtrail:flight-time-view', 'upcoming'),
    );

    await page.goto(`/?flight=${flight.id}`);

    await expect(
      page.getByRole('button', { name: 'Open route details' }),
    ).toBeVisible();
    await expect(page.getByText('Flight not found')).toBeHidden();
  });

  test('opens a flight without an airport in the list', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      flightNumber: 'BA100',
      date: '2024-01-15',
      fromId: from.id,
      toId: null,
    });
    await login(page, user);

    await page.goto(`/?flight=${flight.id}`);

    await expect(
      page
        .getByRole('dialog')
        .filter({ hasText: 'All Flights' })
        .getByText('BA100', { exact: true }),
    ).toBeVisible();
  });

  test("treats another user's flight as not found", async ({ page }) => {
    const { user } = await usersFactory.create();
    const { user: other } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: other.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);

    await page.goto(`/?flight=${flight.id}`);

    await expect(page.getByText('Flight not found')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Open route details' }),
    ).toBeHidden();
  });
});
