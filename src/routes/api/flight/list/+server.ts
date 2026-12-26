import { json } from '@sveltejs/kit';

import { parseFlightScope } from '#lib/server/api/v1/query.ts';
import { visibleFlightScope } from '#lib/server/api/v1/services/flights.ts';
import { legacyApiRoute } from '#lib/server/utils/api.ts';
import { listFlightsInScope } from '#lib/server/flight/flight-queries.ts';

export const GET = legacyApiRoute(async ({ principal, event }) => {
  const scope = visibleFlightScope(
    principal,
    parseFlightScope(event.url.searchParams),
    'read',
  );
  return json({ success: true, flights: await listFlightsInScope(scope) });
});
