import { usersFactory } from '@test/factories/users';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('the flight list opens and closes with the browser history', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await signIn(page, user);
  const list = page.getByText('All Flights');

  await page.goto('/flights');
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
  await expect(list).toBeHidden();

  await page.getByTestId('list-flights-button').click();
  await expect(page).toHaveURL('/flights');
  await expect(list).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(list).toBeHidden();
  await page.goForward();
  await expect(page).toHaveURL('/flights');
  await expect(list).toBeVisible();
});
