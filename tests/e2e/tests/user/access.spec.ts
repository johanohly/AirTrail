import { usersFactory } from '@test/factories/users';
import { isPathname } from '@test/fixtures/url';
import { expect, test } from '@test/index';

test('only a signed-in user gets past the login page', async ({ page }) => {
  const { user } = await usersFactory.create();

  await page.goto('/');
  await page.waitForURL(isPathname('/login'));

  await page.fill('input[name="username"]', user.username);
  await page.fill('input[name="password"]', 'wrongPassword123');
  const rejected = page.waitForResponse(/\/api\/users\/login/);
  await page.click('button[type="submit"]');
  await rejected;
  expect(await page.context().cookies()).toEqual([]);

  await page.fill('input[name="password"]', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(isPathname('/'));
  await page.locator('id=settings-button').click();
  await expect(page.getByText(user.displayName)).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.waitForURL('/login?autoLogin=false');
  await page.goto('/');
  await page.waitForURL(isPathname('/login'));
});
