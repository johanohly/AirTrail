import { differenceInSeconds } from 'date-fns';

import { estimateFlightDuration } from '#lib/utils/datetime/index.ts';
import { distanceBetween } from '#lib/utils/index.ts';

type DurationAirport = { id: number; lat: number; lon: number };

/** Seconds from departure to arrival, or an estimate from the distance. */
export const flightDuration = ({
  from,
  to,
  departure,
  arrival,
}: {
  from: DurationAirport | null;
  to: DurationAirport | null;
  departure?: Date | null;
  arrival?: Date | null;
}): number | null => {
  if (departure && arrival) return differenceInSeconds(arrival, departure);
  // Between the same airport there is no distance to estimate from.
  if (!from || !to || from.id === to.id) return null;
  return estimateFlightDuration(
    distanceBetween(
      { lon: from.lon, lat: from.lat },
      { lon: to.lon, lat: to.lat },
    ) / 1000,
  );
};
