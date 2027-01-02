import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('a stamp shows its flights, and the page can be saved as an image', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2024-06-10', '2024-08-21']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }
  await signIn(page, user);

  await page.goto('/recap?year=2024');
  await page.getByRole('button', { name: 'Open passport' }).click();
  await page
    .locator('[data-book]')
    .getByRole('button', { name: 'Stamps' })
    .click();
  await expect(page).toHaveURL(/book=stamps/);
  await page
    .getByRole('button', { name: /JFK, return visit. Show flights/ })
    .click();
  await expect(page.getByText('2 flights in 2024')).toBeVisible();
  await expect(page.getByText('JFK → LHR')).toHaveCount(2);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Share page' }).click();
  await expect(page.locator('img[data-ready]')).toHaveJSProperty(
    'naturalWidth',
    1080,
  );
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toBe(
    'AirTrail-2024-stamps-post.png',
  );
});
