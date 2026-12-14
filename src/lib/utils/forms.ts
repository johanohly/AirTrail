import {
  actionResult,
  setError,
  type SuperValidated,
} from 'sveltekit-superforms';

import { getErrorText } from '#lib/utils/error.ts';

export type ErrorActionResult = {
  success: boolean;
} & (
  | { success: true; message: string; id?: number }
  | { success: false; type: 'path'; path: string; message: string }
  | { success: false; type: 'error'; message: string }
  | { success: false; type: 'httpError'; status: number; message: string }
);

export const handleErrorActionResult = (
  form: SuperValidated<any>,
  result: ErrorActionResult,
) => {
  if (result.success) {
    form.message = { type: 'success', text: result.message, id: result.id };
    return actionResult('success', { form });
  }

  if (result.type === 'path') {
    setError(form, result.path, result.message);
    return actionResult('failure', { form });
  }

  if (result.type === 'httpError') {
    return actionResult('error', result.message, result.status);
  }

  if (result.type === 'error') {
    form.message = { type: 'error', text: result.message };
    return actionResult('failure', { form });
  }

  return actionResult('error', 'Unknown error');
};

/*
 * The message of an error a form submission hit before any action answered,
 * such as a request the origin check blocked. Superforms wraps SvelteKit's
 * status-less error result in one of its own, so the message can sit a level
 * further down.
 */
export const formErrorMessage = (error: unknown) => {
  const inner =
    error && typeof error === 'object' && 'error' in error
      ? error.error
      : error;
  return getErrorText(inner) || 'Unknown error';
};
