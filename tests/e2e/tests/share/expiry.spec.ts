import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test.use({ timezoneId: 'America/Los_Angeles' });

const expiryOf = async (slug: string) => {
  const share = await db
    .selectFrom('publicShare')
    .select('expiresAt')
    .where('slug', '=', slug)
    .executeTakeFirst();
  return share?.expiresAt?.toISOString();
};

const openShareSettings = async (page: Page) => {
  await page.locator('id=settings-button').click();
  const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await settings.getByRole('button', { name: 'Share', exact: true }).click();
  return settings;
};

test.describe('Share expiry west of UTC', () => {
  test('stays the same when another setting is edited', async ({ page }) => {
    const { user } = await usersFactory.create();
    const slug = `e2e-${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 24 * 3_600_000);
    await db
      .insertInto('publicShare')
      .values({ userId: user.id, slug, expiresAt })
      .execute();
    await login(page, user);

    const settings = await openShareSettings(page);
    // The buttons only have icons: copy, preview, edit and delete.
    await settings
      .getByRole('heading', { name: slug })
      .locator('xpath=ancestor::div[.//button][1]')
      .getByRole('button')
      .nth(2)
      .click();
    await page.getByRole('checkbox', { name: 'Show Statistics' }).click();
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('Share updated successfully')).toBeVisible();

    expect(await expiryOf(slug)).toBe(expiresAt.toISOString());
  });

  test('needs a custom date and lasts until that day ends', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    const slug = `e2e-${randomUUID()}`;
    await login(page, user);

    const settings = await openShareSettings(page);
    await settings.getByRole('button', { name: 'Create' }).click();
    const modal = page.getByRole('dialog').filter({ hasText: 'Create share' });
    await modal.getByLabel('Share URL').fill(slug);
    await modal.getByRole('button', { name: 'Share Duration' }).click();
    await page.getByRole('option', { name: 'Custom date' }).click();
    await modal.getByRole('button', { name: 'Create' }).click();
    await expect(modal.getByText('Select an expiry date')).toBeVisible();

    await modal.getByRole('spinbutton', { name: 'month' }).click();
    await page.keyboard.type('01152099');
    await modal.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByText('Share created successfully')).toBeVisible();

    expect(await expiryOf(slug)).toBe('2099-01-16T07:59:59.999Z');
    await expect(page.getByText('Expires 01/15/2099')).toBeVisible();
  });
});
