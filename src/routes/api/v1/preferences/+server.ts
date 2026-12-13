import { updatePreferencesSchema } from '#lib/zod/user.ts';
import { parseJsonBody } from '#lib/server/api/v1/body.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data } from '#lib/server/api/v1/response.ts';
import { updatePreferences } from '#lib/server/api/v1/services/personal.ts';

export const PUT = apiRoute(
  'api-v1-update-preferences',
  async ({ principal, event }) => {
    const input = await parseJsonBody(event.request, updatePreferencesSchema);
    return apiV1Data(await updatePreferences(principal, input));
  },
);
