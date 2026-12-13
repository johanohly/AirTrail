import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { listDirectoryUsers } from '#lib/server/authorization/users.ts';

export const GET = apiRoute('api-v1-list-users', async ({ principal }) =>
  apiV1Data(await listDirectoryUsers(principal.authorization)),
);
