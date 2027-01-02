import { differenceInSeconds } from 'date-fns';

import { estimateFlightDuration } from '#lib/utils/datetime/index.ts';
import { distanceBetween } from '#lib/utils/index.ts';

type DurationAirport = { id: number; lat: number; lon: number };

/**
 * Seconds from departure to arrival, else between the scheduled ones, else an
 * estimate from the distance.
 */
export const flightDuration = ({
  from,
  to,
  departure,
  arrival,
  departureScheduled,
  arrivalScheduled,
}: {
  from: DurationAirport | null;
  to: DurationAirport | null;
  departure?: Date | null;
  arrival?: Date | null;
  departureScheduled?: Date | null;
  arrivalScheduled?: Date | null;
}): number | null => {
  if (departure && arrival) return differenceInSeconds(arrival, departure);
  if (departureScheduled && arrivalScheduled) {
    const scheduled = differenceInSeconds(arrivalScheduled, departureScheduled);
    if (scheduled > 0) return scheduled;
  }
  // Between the same airport there is no distance to estimate from.
  if (!from || !to || from.id === to.id) return null;
  return estimateFlightDuration(
    distanceBetween(
      { lon: from.lon, lat: from.lat },
      { lon: to.lon, lat: to.lat },
    ) / 1000,
  );
};
