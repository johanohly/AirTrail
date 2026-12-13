import { shareInputSchema } from '#lib/api/v1/schemas.ts';
import { parseJsonBody } from '#lib/server/api/v1/body.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import {
  createShare,
  listShares,
} from '#lib/server/api/v1/services/personal.ts';

export const GET = apiRoute('api-v1-list-shares', async ({ principal }) =>
  apiV1Data(await listShares(principal)),
);

export const POST = apiRoute(
  'api-v1-create-share',
  async ({ principal, event }) => {
    const input = await parseJsonBody(event.request, shareInputSchema);
    const share = await createShare(principal, input);
    return apiV1Data(share, {
      status: 201,
      headers: { Location: `/api/v1/shares/${share.id}` },
    });
  },
);
