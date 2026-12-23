import { TRPCClientError } from '@trpc/client';
import { toast } from 'svelte-sonner';

import { api } from '#lib/trpc/index.ts';
import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
import { prepareFlightData, type FlightData } from '#lib/utils/index.ts';

let latestRequest = 0;

/*
 * Loads the flight an editor starts from. Saving writes every field, so an
 * editor opened on the page's older copy would undo changes made since on
 * another device, by another user or through the API. Only the latest request
 * opens an editor, so editing another flight while one loads doesn't open both.
 */
export const loadFlightForEditor = async (
  id: number,
): Promise<FlightData | undefined> => {
  const request = ++latestRequest;
  try {
    const flight = await api.flight.get.query(id);
    if (request !== latestRequest) return;
    return prepareFlightData([flight])[0];
  } catch (error) {
    if (request !== latestRequest) return;
    if (error instanceof TRPCClientError && error.data?.code === 'NOT_FOUND') {
      toast.error('This flight no longer exists');
      await invalidateFlightData();
    } else {
      toast.error("Couldn't load the flight");
    }
  }
};
