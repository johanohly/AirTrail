import type { AirportVisit } from './airport-usage';
import {
  arrivalDelayMinutes,
  DELAY_THRESHOLD_MINUTES,
  departureDelayMinutes,
  minutesBetween,
} from './punctuality';

import type { FlightData } from '#lib/utils/index.ts';

/** Longer than any real taxi, so one of the times must be wrong. */
const MAX_TAXI_MINUTES = 6 * 60;

/**
 * Minutes between the gate and the runway: up to takeoff for a departure, from
 * landing for an arrival. Null without both actual times.
 */
export const taxiMinutes = ({
  flight,
  direction,
}: AirportVisit): number | null => {
  const { departure, takeoffActual, landingActual, arrival } = flight.raw;
  const minutes =
    direction === 'departure'
      ? minutesBetween(departure, takeoffActual)
      : minutesBetween(landingActual, arrival);
  return minutes !== null && minutes > 0 && minutes <= MAX_TAXI_MINUTES
    ? minutes
    : null;
};

/** The median taxi, which one long wait on the tarmac doesn't skew. */
export const typicalTaxi = (
  visits: AirportVisit[],
  direction: AirportVisit['direction'],
): { minutes: number; flights: number } | null => {
  const times = visits
    .filter((visit) => visit.direction === direction)
    .map(taxiMinutes)
    .filter((minutes) => minutes !== null)
    .sort((a, b) => a - b);
  if (times.length === 0) return null;

  const middle = times.length / 2;
  const minutes =
    (times[Math.ceil(middle) - 1]! + times[Math.floor(middle)]!) / 2;
  return { minutes, flights: times.length };
};

export type AirportPunctuality = {
  assessed: number;
  /** Flights over the delay threshold, most late first. */
  late: { flight: FlightData; delayMinutes: number }[];
};

/** How often flights leave this airport late, or arrive at it late. */
export const airportPunctuality = (
  visits: AirportVisit[],
  direction: AirportVisit['direction'],
): AirportPunctuality => {
  const delayOf =
    direction === 'departure' ? departureDelayMinutes : arrivalDelayMinutes;
  const delays = visits.flatMap((visit) => {
    const delayMinutes =
      visit.direction === direction ? delayOf(visit.flight) : null;
    return delayMinutes === null
      ? []
      : [{ flight: visit.flight, delayMinutes }];
  });
  return {
    assessed: delays.length,
    late: delays
      .filter(({ delayMinutes }) => delayMinutes > DELAY_THRESHOLD_MINUTES)
      .sort((a, b) => b.delayMinutes - a.delayMinutes),
  };
};
