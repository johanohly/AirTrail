import {
  actionResult,
  type Infer,
  setError,
  superValidate,
} from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { oauthConfigSchema } from '#lib/zod/config.ts';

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
  const envConfigured = appConfig.envConfigured?.oauth;
  const data: Partial<Infer<typeof oauthConfigSchema>> = form.data;

  // Fields set in the environment are locked on the settings page and are
  // applied again on every start, so they keep their current value whatever
  // the form posted for them.
  if (currentConfig) {
    for (const key of Object.keys(
      currentConfig,
    ) as (keyof typeof currentConfig)[]) {
      if (envConfigured?.[key]) {
        Object.assign(data, { [key]: currentConfig[key] });
      }
    }
  }

  // An empty secret field keeps the stored secret. A secret from the
  // environment is never echoed back to the form.
  if (currentConfig && (!data.clientSecret || envConfigured?.clientSecret)) {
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
    !envConfigured?.clientSecret
  ) {
    setError(
      form,
      'clientSecret',
      'Enter the client secret again after changing the issuer or client ID',
    );
    return actionResult('failure', { form });
  }

  const success = await appConfig.set({ oauth: form.data });

  if (!success) {
    form.message = { type: 'error', text: 'Failed to edit oauth config' };
    return actionResult('failure', { form });
  }

  form.message = { type: 'success', text: 'OAuth config updated' };

  return actionResult('success', { form });
};
