import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';
import { generateId } from 'lucia';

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

/** Someone, and another person who was with them on one flight of two. */
const createCompanions = async () => {
  const viewer = await createPassenger();
  const name = `Robin ${generateId(8)}`;
  const { user: other } = await usersFactory.create({ displayName: name });
  const { airport: from } = await airportsFactory.getOrCreate(LHR);
  const { airport: to } = await airportsFactory.getOrCreate(JFK);
  const { flight: shared } = await flightsFactory.create({
    userId: other.id,
    date: '2024-03-05',
    fromId: from.id,
    toId: to.id,
  });
  await db
    .insertInto('flightPassenger')
    .values({ flightId: shared.id, userId: viewer.id })
    .execute();
  await flightsFactory.create({
    userId: other.id,
    date: '2025-05-20',
    fromId: to.id,
    toId: from.id,
  });
  return { viewer, name };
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

test("someone who can view all flights can open another person's year", async ({
  page,
}) => {
  const { viewer, name } = await createCompanions();
  await signIn(page, viewer);

  await page.goto('/recap?year=2024');
  await expect(page.getByRole('button', { name: /^August/ })).toBeVisible();
  await page.getByRole('button', { name: /^Person/ }).click();
  await page.getByRole('option', { name }).click();
  await expect(
    page.getByRole('button', { name: /March, 1 flight/ }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^August/ })).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: `${name}'s 2024 passport` }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await expect(
    page.getByRole('img', { name: /Map of 2024, 1 flight/ }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Story' }).click();
  await page.getByRole('link', { name: `Back to ${name}'s year` }).click();
  await expect(
    page.getByRole('button', { name: /March, 1 flight/ }),
  ).toBeVisible();

  await page.goBack();
  await expect(
    page.getByRole('img', { name: /Map of 2024, 1 flight/ }),
  ).toBeVisible();
});

test('Statistics links to the recap of the one passenger filtered to', async ({
  page,
}) => {
  const { viewer, name } = await createCompanions();
  await signIn(page, viewer);

  await page.goto('/statistics');
  const statistics = page.getByRole('dialog').first();
  const passport = statistics.getByRole('link', { name: /(2024|year)$/ });
  await expect(passport).toHaveText(/Your\s+2024/);
  await statistics.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByRole('option', { name: 'Passenger' }).click();
  await page.getByRole('menuitemcheckbox', { name }).click();
  await expect(passport).toHaveAccessibleName(`${name}'s year`);
  await page.keyboard.press('Escape');
  await passport.click();
  // Their latest year, on a flight the viewer wasn't on.
  await expect(
    page.getByRole('button', { name: /May, 1 flight/ }),
  ).toBeVisible();

  // Without the permission, the same address shows the viewer's own year.
  await db
    .updateTable('user')
    .set({ roleId: 'role-user' })
    .where('id', '=', viewer.id)
    .execute();
  await page.reload();
  await expect(page.getByRole('button', { name: /^August/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Person/ })).toHaveCount(0);
});
