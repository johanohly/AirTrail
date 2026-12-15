import { TRACK_FILL_FIELDS } from '#lib/api/v1/fill-report.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { parseJsonBody } from '#lib/server/api/v1/body.ts';
import { parsePositiveId } from '#lib/server/api/v1/params.ts';
import { parseOverwrite } from '#lib/server/api/v1/query.ts';
import { apiRoute } from '#lib/server/api/v1/route.ts';
import { apiV1Data, apiV1Filled } from '#lib/server/api/v1/response.ts';
import {
  deleteFlightTrack,
  getFlightTrack,
  setFlightTrack,
} from '#lib/server/api/v1/services/tracks.ts';

export const GET = apiRoute(
  'api-v1-get-flight-track',
  async ({ principal, event }) =>
    apiV1Data(
      await getFlightTrack(principal, parsePositiveId(event.params.id!)),
    ),
);

export const PUT = apiRoute(
  'api-v1-set-flight-track',
  async ({ principal, event }) => {
    const id = parsePositiveId(event.params.id!);
    const overwrite = parseOverwrite(event.url.searchParams, TRACK_FILL_FIELDS);
    const track = await parseJsonBody(event.request, flightTrackInputSchema);
    return apiV1Filled(
      await setFlightTrack(principal, id, track, { overwrite }),
    );
  },
);

export const DELETE = apiRoute(
  'api-v1-delete-flight-track',
  async ({ principal, event }) => {
    await deleteFlightTrack(principal, parsePositiveId(event.params.id!));
    return new Response(null, { status: 204 });
  },
);
