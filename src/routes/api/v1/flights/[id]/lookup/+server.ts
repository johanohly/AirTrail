import { LOOKUP_OVERWRITE_FIELDS } from '#lib/api/v1/fill-report.ts';
import { parsePositiveId } from '#lib/server/api/v1/params.ts';
import { parseOverwrite } from '#lib/server/api/v1/query.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Filled } from '#lib/server/api/v1/response.ts';
import { lookupFlightDetails } from '#lib/server/api/v1/services/flight-lookup.ts';

export const POST = apiRoute(
  'api-v1-lookup-flight-details',
  async ({ principal, event }) => {
    const id = parsePositiveId(event.params.id!);
    const overwrite = parseOverwrite(
      event.url.searchParams,
      LOOKUP_OVERWRITE_FIELDS,
    );
    return apiV1Filled(await lookupFlightDetails(principal, id, { overwrite }));
  },
);
