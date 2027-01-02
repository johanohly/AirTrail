import { trpc } from './index';

import { CUSTOM_FIELD_ENTITY_TYPES } from '#lib/utils/custom-fields.ts';

/**
 * Refetches flight data after a change. Pass `tracks: false` when no track
 * was added or changed: the track list is most of the data, and nothing in it
 * depends on a flight's other fields. A deleted flight's track can stay, as
 * the map only uses tracks of flights it has.
 */
export const invalidateFlightData = async ({ tracks = true } = {}) => {
  await Promise.all([
    trpc.flight.list.utils.invalidate(),
    trpc.flight.guests.utils.invalidate(),
    tracks ? trpc.flightTrack.list.utils.invalidate() : undefined,
  ]);
};

/** Refetches the custom fields and the flights that show their values. */
export const invalidateCustomFields = () => {
  for (const entityType of CUSTOM_FIELD_ENTITY_TYPES) {
    void trpc.customField.listDefinitions.utils.invalidate({ entityType });
    void trpc.customField.listDefinitions.utils.invalidate({
      entityType,
      includeInactive: true,
    });
  }
  void trpc.flight.list.utils.invalidate();
};
