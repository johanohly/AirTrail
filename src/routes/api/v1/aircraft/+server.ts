import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Collection } from '#lib/server/api/v1/response.ts';
import { searchAircraft } from '#lib/server/api/v1/services/reference.ts';

export const GET = apiRoute('api-v1-search-aircraft', async ({ event }) =>
  apiV1Collection(
    await searchAircraft(event.url.searchParams.get('query')?.trim() ?? ''),
    { nextCursor: null },
  ),
);
