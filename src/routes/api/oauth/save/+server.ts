import { error } from '@sveltejs/kit';
import {
  actionResult,
  type Infer,
  setError,
  superValidate,
} from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { hasPermission } from '$lib/server/authorization/authorize';
import { appConfig } from '$lib/server/utils/config';
import { oauthConfigSchema } from '$lib/zod/config';

export const POST: RequestHandler = async ({ locals, request }) => {
  const form = await superValidate(request, zod(oauthConfigSchema));
  if (!form.valid) return actionResult('failure', { form });

  if (
    !locals.authorization ||
    !hasPermission(locals.authorization, 'instance.oauth.manage')
  ) {
    return actionResult('error', 'Unauthorized', 401);
  }

  const currentConfig = (await appConfig.get())?.oauth;
  const data: Partial<Infer<typeof oauthConfigSchema>> = form.data;

  // Don't overwrite clientSecret if it's not provided
  if (!data.clientSecret && currentConfig) {
    data.clientSecret = undefined;
  }

  const providerChanged =
    (data.issuerUrl ?? '') !== (currentConfig?.issuerUrl ?? '') ||
    (data.clientId ?? '') !== (currentConfig?.clientId ?? '');

  // SSO logins trust whichever user the provider names, so whoever picks the
  // provider can sign in as anyone, the owner included.
  if (providerChanged && !locals.authorization.isOwner) {
    setError(
      form,
      'issuerUrl',
      'Only the owner can change the issuer URL or client ID',
    );
    return actionResult('failure', { form });
  }

  // A stored secret belongs to one client at one provider. Keeping it after
  // the issuer or client ID changes would send it to whatever token endpoint
  // the new issuer advertises. A secret set in the environment can't be
  // entered here, so it stays the operator's to keep in step.
  if (
    data.clientSecret === undefined &&
    currentConfig?.clientSecret &&
    providerChanged &&
    !appConfig.envConfigured?.oauth?.clientSecret
  ) {
    setError(
      form,
      'clientSecret',
      'Enter the client secret again after changing the issuer or client ID',
    );
    return actionResult('failure', { form });
  }

  for (const key in data) {
    if (
      currentConfig &&
      !(!data.clientSecret && key === 'clientSecret') &&
      data[key as keyof typeof data] !==
        currentConfig[key as keyof typeof currentConfig]
    ) {
      if (!appConfig.envConfigured?.oauth?.[key as keyof typeof currentConfig])
        continue;
      return error(500, {
        message:
          'This config field is controlled by the .env file and cannot be changed here.',
      });
    }
  }

  const success = await appConfig.set({ oauth: form.data });

  if (!success) {
    form.message = { type: 'error', text: 'Failed to edit oauth config' };
    return actionResult('failure', { form });
  }

  form.message = { type: 'success', text: 'OAuth config updated' };

  return actionResult('success', { form });
};
