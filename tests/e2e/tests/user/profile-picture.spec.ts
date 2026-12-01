import sharp from 'sharp';

import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

const picture = () =>
  sharp({
    create: { width: 300, height: 200, channels: 3, background: '#3366ff' },
  })
    .png()
    .toBuffer();

test.describe('Profile picture', () => {
  test('uploads and removes your own picture', async ({ page }) => {
    const { user } = await usersFactory.create();
    await login(page, user);

    await page.locator('id=settings-button').click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'Settings' });
    await dialog.getByRole('button', { name: 'General', exact: true }).click();

    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'me.png',
      mimeType: 'image/png',
      buffer: await picture(),
    });
    const avatar = dialog.getByRole('button', {
      name: 'Change profile picture',
    });
    await expect(avatar.locator('img')).toHaveAttribute(
      'src',
      new RegExp(`/api/users/${user.id}/avatar/`),
    );
    const stored = await db
      .selectFrom('user')
      .select(['avatarHash', 'avatarSource'])
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(stored.avatarSource).toBe('upload');

    const response = await page.request.get(
      `/api/users/${user.id}/avatar/${stored.avatarHash}`,
    );
    expect(response.headers()['content-type']).toBe('image/webp');

    await avatar.hover();
    await dialog
      .getByRole('button', { name: 'Remove profile picture' })
      .click();
    await expect(
      dialog.getByRole('button', { name: 'Upload profile picture' }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('img', { name: `${user.username} avatar` }),
    ).toHaveJSProperty('tagName', 'CANVAS');
  });

  test("can't change another user's picture without permission", async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    const { user: other } = await usersFactory.create();
    await db
      .updateTable('user')
      .set({ roleId: 'role-user' })
      .where('id', '=', user.id)
      .execute();
    await login(page, user);

    const response = await page.request.delete(`/api/users/${other.id}/avatar`);
    expect(response.status()).toBe(403);
  });
});
