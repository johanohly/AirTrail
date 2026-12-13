import { parseFlightScope } from '#lib/server/api/v1/query.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { getFlightStats } from '#lib/server/api/v1/services/flights.ts';

export const GET = apiRoute('api-v1-get-stats', async ({ principal, event }) =>
  apiV1Data(
    await getFlightStats(principal, parseFlightScope(event.url.searchParams)),
  ),
);
