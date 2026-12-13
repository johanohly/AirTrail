import type { TZDate } from '@date-fns/tz';

/** The times of one lookup result, before deciding which of them to use. */
export type LookupResultTimes = {
  departure?: TZDate | null;
  arrival?: TZDate | null;
  departureScheduled?: TZDate | null;
  arrivalScheduled?: TZDate | null;
  takeoffActual?: TZDate | null;
  landingActual?: TZDate | null;
};

/** The timezone-aware datetimes a lookup contributes to a flight. */
export type FetchedSources = {
  departure: TZDate | null;
  arrival: TZDate | null;
  departureScheduled: TZDate | null;
  arrivalScheduled: TZDate | null;
  takeoffActual: TZDate | null;
  landingActual: TZDate | null;
};

/** A flight that hasn't departed yet by its schedule, or by its times without one. */
export const isFutureLookupResult = (
  result: LookupResultTimes,
  now = Date.now(),
): boolean => {
  const referenceDate =
    result.departureScheduled ??
    result.departure ??
    result.arrivalScheduled ??
    result.arrival ??
    null;

  if (!referenceDate) return false;
  return referenceDate.getTime() > now;
};

/**
 * Resolve which datetimes the lookup provides: actual times are only used for
 * non-future flights that have both a departure and an arrival; scheduled
 * times fall back to the lookup time for future flights. Takeoff and landing
 * need no guard, since the server only returns them once they happened.
 */
export function getFetchedSources(
  result: LookupResultTimes,
  isFuture: boolean,
): FetchedSources {
  const actualAvailable = !!(result.departure && result.arrival && !isFuture);

  return {
    departure: actualAvailable ? (result.departure ?? null) : null,
    arrival: actualAvailable ? (result.arrival ?? null) : null,
    departureScheduled:
      result.departureScheduled ??
      (isFuture ? (result.departure ?? null) : null),
    arrivalScheduled:
      result.arrivalScheduled ?? (isFuture ? (result.arrival ?? null) : null),
    takeoffActual: result.takeoffActual ?? null,
    landingActual: result.landingActual ?? null,
  };
}
