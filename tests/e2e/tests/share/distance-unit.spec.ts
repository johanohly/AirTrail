import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const createShare = async () => {
  const { user } = await usersFactory.create();
  await preferencesFactory.set(user.id, { distanceUnit: 'mi' });
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await flightsFactory.create({
    userId: user.id,
    date: '2024-01-01',
    fromId: from.id,
    toId: to.id,
  });
  const slug = `e2e-${crypto.randomUUID()}`;
  await db
    .insertInto('publicShare')
    .values({ userId: user.id, slug, showStats: true })
    .execute();
  return slug;
};

const openStatistics = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'Statistics' }).click();
  return page.getByRole('dialog').filter({ hasText: 'Statistics' });
};

test.describe('Shared distance unit', () => {
  test("shows signed-out visitors the owner's unit", async ({ page }) => {
    const slug = await createShare();
    await page.goto(`/share/${slug}`);
    const stats = await openStatistics(page);
    await expect(stats.getByText('mi', { exact: true }).first()).toBeVisible();
    await expect(stats.getByText('km', { exact: true })).toHaveCount(0);
  });

  test('shows a signed-in viewer their own unit', async ({ page }) => {
    const slug = await createShare();
    const { user: viewer } = await usersFactory.create();
    await login(page, viewer);
    await page.goto(`/share/${slug}`);
    const stats = await openStatistics(page);
    await expect(stats.getByText('km', { exact: true }).first()).toBeVisible();
    await expect(stats.getByText('mi', { exact: true })).toHaveCount(0);
  });
});
