import { isBefore, parseISO } from 'date-fns';

import type { CreateFlight } from '#lib/db/types.ts';

const ORDERED_TIMES = [
  ['departure', 'arrival', 'Arrival must be after departure'],
  [
    'departureScheduled',
    'arrivalScheduled',
    'Scheduled arrival must be after scheduled departure',
  ],
  [
    'takeoffScheduled',
    'landingScheduled',
    'Scheduled landing must be after scheduled takeoff',
  ],
  [
    'takeoffActual',
    'landingActual',
    'Actual landing must be after actual takeoff',
  ],
] as const;

/** The first time stored before the one it should follow, or null. */
export const findDateOrderError = (
  flight: Pick<CreateFlight, (typeof ORDERED_TIMES)[number][0 | 1]>,
): { field: (typeof ORDERED_TIMES)[number][1]; message: string } | null => {
  for (const [startField, endField, message] of ORDERED_TIMES) {
    const start = flight[startField];
    const end = flight[endField];
    if (start && end && isBefore(parseISO(end), parseISO(start))) {
      return { field: endField, message };
    }
  }
  return null;
};

export class FlightDateOrderError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = 'FlightDateOrderError';
  }
}
