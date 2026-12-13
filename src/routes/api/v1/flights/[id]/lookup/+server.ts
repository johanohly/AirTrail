import { parsePositiveId } from '#lib/server/api/v1/params.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { lookupFlightDetails } from '#lib/server/api/v1/services/flight-lookup.ts';

export const POST = apiRoute(
  'api-v1-lookup-flight-details',
  async ({ principal, event }) =>
    apiV1Data(
      await lookupFlightDetails(principal, parsePositiveId(event.params.id!)),
    ),
);
