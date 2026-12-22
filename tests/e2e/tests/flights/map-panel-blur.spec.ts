import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

// Checks the built CSS: minifying can drop one of two prefixed declarations.
test('blurs the map behind the flight details panel', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await flightsFactory.create({
    userId: user.id,
    date: '2024-01-15',
    fromId: from.id,
    toId: to.id,
  });
  await login(page, user);

  await page.goto('/flights');
  await page.getByTestId('flight-actions-button').first().click();
  await page.getByRole('menuitem', { name: 'Show on map' }).click();

  await expect(page.locator('.glass-pane').first()).toHaveCSS(
    'backdrop-filter',
    /blur\(24px\)/,
  );
});
