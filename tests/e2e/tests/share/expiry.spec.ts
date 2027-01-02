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

test('a share made west of UTC lasts until its last day ends there', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const slug = `e2e-${crypto.randomUUID()}`;
  await login(page, user);

  await page.locator('id=settings-button').click();
  const settings = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await settings.getByRole('button', { name: 'Share', exact: true }).click();
  await settings.getByRole('button', { name: 'Create' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: 'Create share' });
  await modal.getByLabel('Share URL').fill(slug);
  await modal.getByRole('button', { name: 'Share Duration' }).click();
  await page.getByRole('option', { name: 'Custom date' }).click();
  await modal.getByRole('spinbutton', { name: 'month' }).click();
  await page.keyboard.type('01152099');
  await modal.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Share created successfully')).toBeVisible();
  expect(await expiryOf(slug)).toBe('2099-01-16T07:59:59.999Z');

  // Changing something else must not move the expiry.
  // The buttons only have icons: copy, preview, edit and delete.
  await settings
    .getByRole('heading', { name: slug })
    .locator('xpath=ancestor::div[.//button][1]')
    .getByRole('button')
    .nth(2)
    .click();
  const editor = page.getByRole('dialog').filter({ hasText: 'Edit share' });
  await editor.getByRole('checkbox', { name: 'Show Statistics' }).click();
  await editor.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByText('Share updated successfully')).toBeVisible();
  expect(await expiryOf(slug)).toBe('2099-01-16T07:59:59.999Z');
});
