import type { BrowserContext, Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { usersFactory, type User } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login, signIn } from '@test/helpers/auth';
import {
  chooseFiles,
  exportedFlight,
  importButton,
} from '@test/helpers/import';
import { db, expect, test } from '@test/index';

const COUNT = 120;
/** More than two batches, so both imports are busy for a while. */
const backupOf = (user: User) =>
  JSON.stringify({
    users: [
      {
        id: 'exported-user',
        username: user.username,
        displayName: user.displayName,
      },
    ],
    flights: Array.from({ length: COUNT }, (_, index) =>
      exportedFlight(JFK.icao, LHR.icao, {
        date: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10),
      }),
    ),
  });
/** Lets the batches of two tabs go to the server in pairs, at the same time. */
const sendInPairs = async (context: BrowserContext) => {
  let waiting: (() => void)[] = [];
  await context.route(/flight\.createMany/, async (route) => {
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
      if (waiting.length < 2) return;
      for (const go of waiting) go();
      waiting = [];
    });
    await route.continue();
  });
};
const countFlights = async (userId: string) =>
  (
    await db
      .selectFrom('flightPassenger')
      .select('id')
      .where('userId', '=', userId)
      .execute()
  ).length;

test.beforeEach(async () => {
  for (const airport of [JFK, LHR]) await airportsFactory.getOrCreate(airport);
});

test('two tabs that import the same file store every flight once', async ({
  page,
  context,
}) => {
  const { user } = await usersFactory.create();
  await signIn(page, user);
  const tabs = [page, await context.newPage()];
  const file = { name: 'backup.json', contents: backupOf(user) };
  const done = (tab: Page) => tab.getByRole('button', { name: 'See your map' });

  for (const tab of tabs) {
    await tab.goto('/');
    await chooseFiles(tab, file);
    await expect(importButton(tab)).toBeVisible();
  }
  await sendInPairs(context);
  await Promise.all(tabs.map((tab) => importButton(tab).click()));
  for (const tab of tabs) await expect(done(tab)).toBeVisible();
  expect(await countFlights(user.id)).toBe(COUNT);
});

test('an import goes on and shows itself when Settings is closed and opened again', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await login(page, user);
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/flight\.createMany/, async (route) => {
    await released;
    await route.continue();
  });
  const openImport = async () => {
    await page.locator('#settings-button').first().click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
  };

  await chooseFiles(page, { name: 'backup.json', contents: backupOf(user) });
  await importButton(page).click();
  const progress = page.getByRole('button', { name: `0 of ${COUNT}` });
  await expect(progress).toBeVisible();

  const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await openImport();
  await expect(progress).toBeVisible();

  release();
  await expect(
    page.getByText(`${COUNT} flights added to AirTrail`),
  ).toBeVisible();
  expect(await countFlights(user.id)).toBe(COUNT);
});
