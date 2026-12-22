import type { TZDate } from '@date-fns/tz';
import { parseISO } from 'date-fns';

import { getFlightRoute as getAdsbdbFlightRoute } from './adsbdb';
import {
  getAircraftFromReg,
  getFlightRoute as getAerodataboxFlightRoute,
} from './aerodatabox';

import type { Airport, Aircraft, Airline } from '#lib/db/types.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { appConfig } from '#lib/server/utils/config.ts';

export type FlightLookupProviderOptions = {
  date?: Date;
};

export type FlightRoutePreference = {
  /** ICAO or IATA code of the preferred departure airport. */
  from?: string;
  /** ICAO or IATA code of the preferred arrival airport. */
  to?: string;
};

export type FlightLookupOptions = FlightLookupProviderOptions & {
  preferredRoute?: FlightRoutePreference;
};

export type FlightLookupResultItem = {
  from: Airport;
  to: Airport;
  departure?: TZDate | null;
  arrival?: TZDate | null;
  departureScheduled?: TZDate | null;
  arrivalScheduled?: TZDate | null;
  airline?: Airline | null;
  aircraft?: Aircraft | null;
  aircraftReg?: string | null;
  departureTerminal?: string | null;
  departureGate?: string | null;
  arrivalTerminal?: string | null;
  arrivalGate?: string | null;
  departureRunway?: string | null;
  arrivalRunway?: string | null;
  takeoffActual?: TZDate | null;
  landingActual?: TZDate | null;
};

export type FlightLookupResult = FlightLookupResultItem[];

interface FlightLookupProvider {
  getFlightRoute: (
    flightNumber: string,
    opts?: FlightLookupProviderOptions,
  ) => Promise<FlightLookupResult>;
}

const aerodataboxProvider: FlightLookupProvider = {
  getFlightRoute: getAerodataboxFlightRoute,
};

const adsbdbProvider: FlightLookupProvider = {
  getFlightRoute: (flightNumber: string) => getAdsbdbFlightRoute(flightNumber),
};

async function getProvider(): Promise<FlightLookupProvider> {
  const config = await appConfig.get();
  const apiKey = config?.integrations?.aeroDataBoxKey;
  if (apiKey && apiKey.trim().length > 0) return aerodataboxProvider;
  return adsbdbProvider;
}

function matchesAirport(airport: Airport, code: string | undefined): boolean {
  const wanted = code?.trim().toUpperCase();
  if (!wanted) return true;

  return (
    airport.icao.toUpperCase() === wanted ||
    airport.iata?.toUpperCase() === wanted
  );
}

export const matchesRoute = (
  result: Pick<FlightLookupResultItem, 'from' | 'to'>,
  route: FlightRoutePreference,
): boolean =>
  matchesAirport(result.from, route.from) &&
  matchesAirport(result.to, route.to);

/** Prefer route matches, but preserve every result when none match. */
export function preferRouteMatches(
  results: FlightLookupResult,
  preferredRoute?: FlightRoutePreference,
): FlightLookupResult {
  if (!preferredRoute?.from && !preferredRoute?.to) return results;

  const matches = results.filter((result) =>
    matchesRoute(result, preferredRoute),
  );

  return matches.length > 0 ? matches : results;
}

export async function getFlightRoute(
  flightNumber: string,
  opts?: FlightLookupOptions,
): Promise<FlightLookupResult> {
  const provider = await getProvider();
  const providerOptions = opts?.date ? { date: opts.date } : undefined;
  const results = await provider.getFlightRoute(flightNumber, providerOptions);
  return preferRouteMatches(results, opts?.preferredRoute);
}

/** The result's aircraft, or the one its registration belongs to. */
export const withAircraftFromReg = async (
  result: FlightLookupResultItem,
): Promise<FlightLookupResultItem> => {
  if (result.aircraft || !result.aircraftReg) return result;
  try {
    return {
      ...result,
      aircraft: await getAircraftFromReg(result.aircraftReg),
    };
  } catch {
    return result;
  }
};

/*
 * The flight lookup behind the flight form, API v1 and MCP. `date` is a day
 * anchor (`2026-11-14T00:00:00.000Z`) as the form's date pickers hold it. Demo
 * visitors are anonymous, so they don't get to drive outbound requests.
 */
export const findFlights = async (
  flightNumber: string,
  opts: { date?: string | null; preferredRoute?: FlightRoutePreference } = {},
): Promise<FlightLookupResult> => {
  if (isPublicDemo()) return [];

  const results = await getFlightRoute(flightNumber.trim().replace(/\s/g, ''), {
    date: opts.date ? parseISO(opts.date.split('T')[0]!) : undefined,
    preferredRoute: opts.preferredRoute,
  });

  const [onlyFlight] = results;
  if (results.length === 1 && onlyFlight)
    return [await withAircraftFromReg(onlyFlight)];
  return results;
};
