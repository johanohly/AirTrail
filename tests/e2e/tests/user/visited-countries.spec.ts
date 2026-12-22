import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('the welcome dialog can be closed after a failed import', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await login(page, user);
  await page.route('**/visitedCountries.importFlights**', (route) =>
    route.abort(),
  );
  await page.goto('/visited-countries');

  const fill = page.getByRole('button', { name: 'Fill from your flights' });
  await fill.click();
  await expect(page.getByText('Failed to import flights')).toBeVisible();
  await page.getByRole('button', { name: 'Start from scratch' }).click();
  await expect(fill).toBeHidden();
});
