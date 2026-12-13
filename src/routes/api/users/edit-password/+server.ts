import { actionResult, setError, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { db } from '#lib/db/index.ts';
import { lucia } from '#lib/server/auth.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { createSession, getUserPasswordHash } from '#lib/server/utils/auth.ts';
import { hashArgon2, verifyArgon2 } from '#lib/server/utils/hash.ts';
import { editPasswordSchema } from '#lib/zod/user.ts';

export const POST: RequestHandler = async ({ cookies, locals, request }) => {
  const form = await superValidate(request, zod(editPasswordSchema));
  if (!form.valid) return actionResult('failure', { form });
  // The demo's account switcher finds accounts by password.
  if (isPublicDemo()) {
    return actionResult('error', 'Not available in the demo.', 403);
  }

  const user = locals.user;
  if (!user) {
    return actionResult(
      'error',
      'You must be logged in to edit your password.',
      401,
    );
  }

  const { currentPassword, newPassword } = form.data;
  const currentPasswordHash = await getUserPasswordHash(user.id);

  if (!currentPasswordHash) {
    return actionResult(
      'error',
      'You must be logged in to edit your password.',
      401,
    );
  }

  const valid = await verifyArgon2(currentPasswordHash, currentPassword);
  if (!valid) {
    setError(form, 'currentPassword', 'Invalid password');
    return actionResult('failure', { form });
  }

  const passwordHash = await hashArgon2(newPassword);

  const resp = await db
    .updateTable('user')
    .set({
      password: passwordHash,
    })
    .where('id', '=', user.id)
    .executeTakeFirst();

  if (!resp.numUpdatedRows) {
    form.message = { type: 'error', text: 'Failed to update password' };
    return actionResult('failure', { form });
  }

  // Changing the password is how a user locks out someone who learned the old
  // one, so every session goes. The caller gets a fresh one.
  await lucia.invalidateUserSessions(user.id);
  await createSession(lucia, user.id, cookies);

  form.message = {
    type: 'success',
    text: 'Password updated. Please log in again',
  };
  return actionResult('success', { form });
};
