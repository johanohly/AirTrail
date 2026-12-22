import { TRPCClientError } from '@trpc/client';
import { toast } from 'svelte-sonner';

import { api } from '#lib/trpc/index.ts';
import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
import { prepareFlightData, type FlightData } from '#lib/utils/index.ts';

/**
 * Loads the flight an editor starts from. Saving writes every field, so an
 * editor opened on the page's older copy would undo changes made since on
 * another device, by another user or through the API.
 */
export const loadFlightForEditor = async (
  id: number,
): Promise<FlightData | undefined> => {
  try {
    return prepareFlightData([await api.flight.get.query(id)])[0];
  } catch (error) {
    if (error instanceof TRPCClientError && error.data?.code === 'NOT_FOUND') {
      toast.error('This flight no longer exists');
      await invalidateFlightData();
    } else {
      toast.error("Couldn't load the flight");
    }
  }
};
