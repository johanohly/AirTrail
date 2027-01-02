import { isDeepStrictEqual } from 'node:util';

import { resolveFlightPassengerChanges } from '#lib/db/queries.ts';
import type { CreateFlight } from '#lib/db/types.ts';

type PassengerRecord = Pick<
  CreateFlight['passengers'][number],
  | 'id'
  | 'userId'
  | 'guestName'
  | 'seat'
  | 'seatNumber'
  | 'seatClass'
  | 'flightReason'
>;
type ExistingPassengerRecord = PassengerRecord & { id: number };

const canonicalPassengerRecords = (passengers: readonly PassengerRecord[]) =>
  passengers
    .map((passenger) => [
      passenger.id ?? null,
      passenger.userId,
      passenger.guestName,
      passenger.seat,
      passenger.seatNumber,
      passenger.seatClass,
      passenger.flightReason,
    ])
    .sort((left, right) => {
      const leftId = left[0];
      const rightId = right[0];
      if (typeof leftId === 'number' && typeof rightId === 'number') {
        return leftId - rightId;
      }
      if (typeof leftId === 'number') return -1;
      if (typeof rightId === 'number') return 1;
      return String(left[1] ?? left[2]).localeCompare(
        String(right[1] ?? right[2]),
      );
    });

export const passengerRecordsChanged = (
  existing: readonly ExistingPassengerRecord[],
  incoming: readonly PassengerRecord[],
) => {
  const resolvedIncoming = resolveFlightPassengerChanges(
    [...existing],
    [...incoming],
  ).resolved.map(({ passenger, existing: resolvedExisting }) => ({
    ...passenger,
    id: resolvedExisting?.id ?? passenger.id,
  }));
  return !isDeepStrictEqual(
    canonicalPassengerRecords(existing),
    canonicalPassengerRecords(resolvedIncoming),
  );
};
