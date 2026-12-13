import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { listCustomFields } from '#lib/server/api/v1/services/personal.ts';

export const GET = apiRoute('api-v1-list-custom-fields', async () =>
  apiV1Data(await listCustomFields()),
);
