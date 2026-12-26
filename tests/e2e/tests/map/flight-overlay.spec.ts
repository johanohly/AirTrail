import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

// A trace keeps every element it recorded, so nothing would be released.
test.use({ trace: 'off' });

// Browsers allow only a few WebGL contexts, so a leaked one breaks the map
// after some navigating.
test('the flight overlay is released when leaving the map', async ({
  page,
}) => {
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
    .poll(async () => {
      await page.requestGC();
      return canvas.evaluate((ref) => ref.deref() === undefined);
    })
    .toBe(true);
});
