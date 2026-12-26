import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const createPassenger = async () => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2023-02-15', '2024-06-10', '2024-08-21']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }
  return user;
};

test('the recap replays a year of the signed-in passenger only', async ({
  page,
}) => {
  const user = await createPassenger();
  await createPassenger();
  await signIn(page, user);

  await page.goto('/recap?year=2023');
  await expect(
    page.getByRole('heading', { name: '2023 in flights' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /February, 1 flight/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Year, 2023' }).click();
  await page.getByRole('option', { name: '2024' }).click();
  await expect(
    page.getByRole('button', { name: /August, 1 flight/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Play the year' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('June', { exact: true })).toBeVisible();
});

test('the picture of a year can be saved', async ({ page }) => {
  await signIn(page, await createPassenger());
  await page.goto('/recap?year=2024&view=share');
  await page.getByRole('tab', { name: 'Story' }).click();
  const image = page.getByRole('img', { name: /Map of 2024, 2 flights/ });
  await expect(image).toHaveJSProperty('naturalHeight', 1920);
  await expect(image).toHaveJSProperty('naturalWidth', 1080);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toBe('AirTrail-2024-story.png');
});
