import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('releases the flight overlay when leaving the map', async ({ page }) => {
  const { user } = await usersFactory.create();
  await login(page, user);

  const overlay = page.locator('.maplibregl-ctrl-top-left > :has(> canvas)');
  await expect(overlay).toHaveCSS('z-index', '-1');
  const canvas = await overlay
    .locator('canvas')
    .evaluateHandle((element) => new WeakRef(element));

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Tools' }).click();
  await expect(page).toHaveURL('/tools');
  await expect(overlay).toHaveCount(0);

  await expect
    .poll(
      async () => {
        await page.requestGC();
        return canvas.evaluate((ref) => ref.deref() === undefined);
      },
      { timeout: 5000 },
    )
    .toBe(true);
});
