import { shareInputSchema } from '#lib/api/v1/schemas.ts';
import { parseJsonBody } from '#lib/server/api/v1/body.ts';
import { parsePositiveId } from '#lib/server/api/v1/params.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import {
  deleteShare,
  updateShare,
} from '#lib/server/api/v1/services/personal.ts';

export const PUT = apiRoute(
  'api-v1-update-share',
  async ({ principal, event }) => {
    const id = parsePositiveId(event.params.id!);
    const input = await parseJsonBody(event.request, shareInputSchema);
    return apiV1Data(await updateShare(principal, id, input));
  },
);

export const DELETE = apiRoute(
  'api-v1-delete-share',
  async ({ principal, event }) => {
    await deleteShare(principal, parsePositiveId(event.params.id!));
    return new Response(null, { status: 204 });
  },
);
