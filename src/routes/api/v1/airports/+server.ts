import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Collection } from '#lib/server/api/v1/response.ts';
import { searchAirports } from '#lib/server/api/v1/services/reference.ts';

export const GET = apiRoute('api-v1-search-airports', async ({ event }) =>
  apiV1Collection(
    await searchAirports(event.url.searchParams.get('query')?.trim() ?? ''),
    { nextCursor: null },
  ),
);
