import { json } from '@sveltejs/kit';

import { requireOperation } from '#lib/server/api/v1/access.ts';
import { parseFlightScope } from '#lib/server/api/v1/query.ts';
import { getFlightStats } from '#lib/server/api/v1/services/flights.ts';
import { legacyApiRoute } from '#lib/server/utils/api.ts';

export const GET = legacyApiRoute(async ({ principal, event }) => {
  requireOperation(principal, 'api-v1-get-stats');
  const stats = await getFlightStats(
    principal,
    parseFlightScope(event.url.searchParams),
  );
  return json({ success: true, stats });
});
