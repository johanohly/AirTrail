import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { getProfile } from '#lib/server/api/v1/services/profile.ts';

export const GET = apiRoute('api-v1-get-me', ({ principal }) =>
  apiV1Data(getProfile(principal)),
);
