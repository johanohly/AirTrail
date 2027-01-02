import { error } from '@sveltejs/kit';
import { actionResult, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { integrationsConfigSchema } from '#lib/zod/config.ts';

export const POST: RequestHandler = async ({ locals, request }) => {
  const form = await superValidate(request, zod(integrationsConfigSchema));
  if (!form.valid) return actionResult('failure', { form });

  if (
    !locals.authorization ||
    !hasPermission(locals.authorization, 'instance.integrations.manage')
  ) {
    return actionResult('error', 'Unauthorized', 401);
  }

  const currentConfig = (await appConfig.get())?.integrations;
  let {
    aeroDataBoxKey,
    aeroDataBoxEndpoint,
    flighteraKey,
    flightLookupProvider,
    openAipKey,
    aircraftPhotosEnabled,
  } = form.data;
  if (typeof aeroDataBoxKey === 'string' && aeroDataBoxKey.trim() === '') {
    aeroDataBoxKey = null;
  }
  if (typeof flighteraKey === 'string' && flighteraKey.trim() === '') {
    flighteraKey = null;
  }
  if (typeof openAipKey === 'string' && openAipKey.trim() === '') {
    openAipKey = null;
  }

  if (
    currentConfig &&
    aeroDataBoxKey !== currentConfig.aeroDataBoxKey &&
    appConfig.envConfigured?.integrations?.aeroDataBoxKey
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  if (
    currentConfig &&
    aeroDataBoxEndpoint !== currentConfig.aeroDataBoxEndpoint &&
    appConfig.envConfigured?.integrations?.aeroDataBoxEndpoint
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  if (
    currentConfig &&
    flightLookupProvider !== currentConfig.flightLookupProvider &&
    appConfig.envConfigured?.integrations?.flightLookupProvider
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  if (
    currentConfig &&
    flighteraKey !== currentConfig.flighteraKey &&
    appConfig.envConfigured?.integrations?.flighteraKey
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  if (
    currentConfig &&
    openAipKey !== currentConfig.openAipKey &&
    appConfig.envConfigured?.integrations?.openAipKey
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  if (
    currentConfig &&
    aircraftPhotosEnabled !== currentConfig.aircraftPhotosEnabled &&
    appConfig.envConfigured?.integrations?.aircraftPhotosEnabled
  ) {
    return error(
      500,
      'This config field is controlled by the .env file and cannot be changed here.',
    );
  }

  const success = await appConfig.set({
    integrations: {
      aeroDataBoxKey,
      aeroDataBoxEndpoint,
      flighteraKey,
      flightLookupProvider,
      openAipKey,
      aircraftPhotosEnabled,
    },
  });

  if (!success) {
    form.message = {
      type: 'error',
      text: 'Failed to update integrations config',
    };
    return actionResult('failure', { form });
  }

  form.message = { type: 'success', text: 'Integrations config updated' };
  return actionResult('success', { form });
};
