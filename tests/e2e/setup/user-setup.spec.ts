import { isPathname } from '@test/fixtures/url';
import { db, expect, test } from '@test/index';
import { generateId } from 'lucia';

test('the first visitor becomes the owner, and setup then closes', async ({
  page,
}) => {
  await db.deleteFrom('user').execute();
  const username = `setup_${generateId(8)}`;

  await page.goto('/');
  await page.waitForURL(/\/setup/);
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', 'testPassword123');
  await page.fill('input[name="displayName"]', 'Setup Test User');
  await page.click('button[type="submit"]');
  await page.waitForURL(isPathname('/'));

  const { isOwner } = await db
    .selectFrom('user')
    .select('isOwner')
    .where('username', '=', username)
    .executeTakeFirstOrThrow();
  expect(isOwner).toBe(true);

  await page.context().clearCookies();
  await page.goto('/setup');
  await page.waitForURL(isPathname('/login'));
});
