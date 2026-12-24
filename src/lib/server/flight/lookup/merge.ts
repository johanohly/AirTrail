import type {
  FlightLookupResult,
  FlightLookupResultItem,
} from './flight-lookup';

/*
 * Fields that a provider can contribute. `from` and `to` are the identity of a
 * leg and are never merged.
 */
const MERGEABLE_FIELDS = [
  'departure',
  'arrival',
  'departureScheduled',
  'arrivalScheduled',
  'takeoffActual',
  'landingActual',
  'airline',
  'aircraft',
  'aircraftReg',
  'departureTerminal',
  'departureGate',
  'arrivalTerminal',
  'arrivalGate',
  'departureRunway',
  'arrivalRunway',
] as const satisfies readonly (keyof FlightLookupResultItem)[];

const HOURS = 60 * 60 * 1000;

/* Same route and departures within 6 hours are one leg. */
function isSameLeg(
  a: FlightLookupResultItem,
  b: FlightLookupResultItem,
): boolean {
  if (a.from.id !== b.from.id || a.to.id !== b.to.id) return false;

  const aDep = a.departure?.getTime() ?? a.departureScheduled?.getTime();
  const bDep = b.departure?.getTime() ?? b.departureScheduled?.getTime();
  if (aDep === undefined || bDep === undefined) return aDep === bDep;

  return Math.abs(aDep - bDep) <= 6 * HOURS;
}

/* A route-only leg is skipped; it cannot be filled in. */
const canIntroduceLeg = (leg: FlightLookupResultItem): boolean =>
  Boolean(leg.departure ?? leg.departureScheduled ?? leg.arrival);

/**
 * Merge the results of several providers into one list.
 *
 * The providers are given in priority order: a field keeps the value of the
 * earliest provider that has one, and later providers only fill what is still
 * empty. Legs are matched by route and departure, so providers that disagree
 * about how many legs a flight number has do not corrupt each other.
 */
export function mergeFlightResults(
  results: readonly FlightLookupResult[],
): FlightLookupResult {
  const [firstResult, ...restResults] = results;
  const merged: FlightLookupResultItem[] = (firstResult ?? []).map((leg) => ({
    ...leg,
  }));

  for (const result of restResults) {
    for (const leg of result) {
      const target = merged.find((candidate) => isSameLeg(candidate, leg));

      if (!target) {
        if (canIntroduceLeg(leg)) merged.push({ ...leg });
        continue;
      }

      for (const field of MERGEABLE_FIELDS) {
        if (target[field] == null && leg[field] != null) {
          // The field types differ per key, so this assignment cannot be
          // narrowed without a switch; the shape is verified by construction.
          (target as Record<string, unknown>)[field] = leg[field];
        }
      }
    }
  }

  return merged;
}
