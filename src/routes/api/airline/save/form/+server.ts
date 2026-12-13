import { actionResult, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { validateAndSaveAirline } from '#lib/server/utils/airline.ts';
import { handleErrorActionResult } from '#lib/utils/forms.ts';
import { airlineSchema } from '#lib/zod/airline.ts';

export const POST: RequestHandler = async ({ locals, request }) => {
  const formData = await request.formData();
  const form = await superValidate(formData, zod(airlineSchema));
  if (!form.valid) {
    return actionResult('failure', { form });
  }

  if (!locals.authorization) {
    form.message = { type: 'error', text: 'Not logged in' };
    return actionResult('failure', { form });
  }

  if (!hasPermission(locals.authorization, 'data.airlines.manage')) {
    form.message = { type: 'error', text: 'Unauthorized' };
    return actionResult('failure', { form });
  }

  const result = await validateAndSaveAirline(form.data);
  return handleErrorActionResult(form, result);
};
