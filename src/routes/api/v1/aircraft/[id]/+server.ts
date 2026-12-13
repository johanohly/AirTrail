import { parsePositiveId } from '#lib/server/api/v1/params.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { getAircraft } from '#lib/server/api/v1/services/reference.ts';

export const GET = apiRoute('api-v1-get-aircraft', async ({ event }) =>
  apiV1Data(await getAircraft(parsePositiveId(event.params.id!))),
);
