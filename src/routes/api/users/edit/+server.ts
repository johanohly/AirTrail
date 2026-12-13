import { actionResult, setError, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { db } from '#lib/db/index.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { usernameExists } from '#lib/server/utils/auth.ts';
import { editUserSchema } from '#lib/zod/user.ts';

export const POST: RequestHandler = async ({ locals, request }) => {
  const form = await superValidate(request, zod(editUserSchema));
  if (!form.valid) return actionResult('failure', { form });

  const user = locals.user;
  if (!user) {
    return actionResult('error', 'You must be logged in to create users.', 401);
  }

  const { username, displayName } = form.data;

  const updatedFields: Record<string, any> = {};

  if (username !== user.username) {
    updatedFields.username = username;
  }
  if (displayName !== user.displayName) {
    updatedFields.displayName = displayName;
  }

  if (Object.keys(updatedFields).length === 0) {
    form.message = { type: 'error', text: 'No changes made' };
    return actionResult('success', { form });
  }

  // The demo's account switcher finds accounts by username.
  if (updatedFields.username && isPublicDemo()) {
    return actionResult(
      'error',
      'Usernames cannot be changed in the demo.',
      403,
    );
  }

  if (updatedFields.username) {
    const exists = await usernameExists(updatedFields.username, user.id);
    if (exists) {
      setError(form, 'username', 'Username already exists');
      return actionResult('failure', { form });
    }
  }

  const resp = await db
    .updateTable('user')
    .set(updatedFields)
    .where('id', '=', user.id)
    .executeTakeFirst();
  if (!resp.numUpdatedRows) {
    form.message = { type: 'error', text: 'Failed to edit your information' };
    return actionResult('failure', { form });
  }

  form.message = { type: 'success', text: 'Information updated' };

  return actionResult('success', { form });
};
