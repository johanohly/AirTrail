import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('shows the time tooltip above the flight details card', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await flightsFactory.create({
    userId: user.id,
    date: '2024-01-15',
    fromId: from.id,
    toId: to.id,
    departure: '2024-01-16T03:30:00.000Z',
    arrival: '2024-01-16T10:00:00.000Z',
    duration: 23_400,
  });
  await login(page, user);

  await page.goto('/flights');
  await page.getByTestId('flight-actions-button').first().click();
  await page.getByRole('menuitem', { name: 'Show on map' }).click();

  const route = page.getByRole('button', { name: 'Open route details' });
  await route.getByText('10:00').hover();

  const tooltip = page.locator('[data-tooltip-content]');
  await expect(tooltip.getByText('UTC', { exact: true })).toBeVisible();
  // Visibility assertions alone do not detect a tooltip behind the card.
  expect(
    await tooltip.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      );
      return top !== null && el.contains(top);
    }),
  ).toBe(true);
});
