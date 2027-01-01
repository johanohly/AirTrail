import { json } from '@sveltejs/kit';

import type { RequestHandler } from './$types';

import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { appConfig } from '#lib/server/utils/config.ts';

export const GET: RequestHandler = async ({ locals }) => {
  if (
    !locals.authorization ||
    !hasPermission(locals.authorization, 'instance.integrations.manage')
  ) {
    return new Response('Unauthorized', { status: 401 });
  }

  const config = await appConfig.get();
  const aeroDataBoxKey = config?.integrations?.aeroDataBoxKey ?? null;
  const aeroDataBoxEndpoint =
    config?.integrations?.aeroDataBoxEndpoint ?? 'rapidapi';
  const flighteraKey = config?.integrations?.flighteraKey ?? null;
  const flightLookupProvider =
    config?.integrations?.flightLookupProvider ?? 'aerodatabox';
  const openAipKey = config?.integrations?.openAipKey ?? null;
  const aircraftPhotosEnabled =
    config?.integrations?.aircraftPhotosEnabled ?? false;

  return json({
    aeroDataBoxKey,
    aeroDataBoxEndpoint,
    flighteraKey,
    flightLookupProvider,
    openAipKey,
    aircraftPhotosEnabled,
  });
};
