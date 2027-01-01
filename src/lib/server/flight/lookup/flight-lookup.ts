import type { TZDate } from '@date-fns/tz';
import { parseISO } from 'date-fns';

import { getFlightRoute as getAdsbdbFlightRoute } from './adsbdb';
import {
  getAircraftFromReg as getAerodataboxAircraftFromReg,
  getFlightRoute as getAerodataboxFlightRoute,
} from './aerodatabox';
import {
  getAircraftFromReg as getFlighteraAircraftFromReg,
  getFlightRoute as getFlighteraFlightRoute,
} from './flightera';

import { activeLookupProvider } from '#lib/flight/lookup/provider.ts';
import type { AirportDetails } from '#lib/flight/fields.ts';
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

export type FlightLookupResultItem = Partial<AirportDetails> & {
  from: Airport;
  to: Airport;
  departure?: TZDate | null;
  arrival?: TZDate | null;
  departureScheduled?: TZDate | null;
  arrivalScheduled?: TZDate | null;
  airline?: Airline | null;
  aircraft?: Aircraft | null;
  aircraftReg?: string | null;
  takeoffActual?: TZDate | null;
  landingActual?: TZDate | null;
};

export type FlightLookupResult = FlightLookupResultItem[];

interface FlightLookupProvider {
  getFlightRoute: (
    flightNumber: string,
    opts?: FlightLookupProviderOptions,
  ) => Promise<FlightLookupResult>;
  /** Resolve an aircraft from a registration, when the provider can. */
  getAircraftFromReg?: (reg: string) => Promise<Aircraft | null>;
}

const PROVIDERS: Record<
  ReturnType<typeof activeLookupProvider>,
  FlightLookupProvider
> = {
  aerodatabox: {
    getFlightRoute: getAerodataboxFlightRoute,
    getAircraftFromReg: getAerodataboxAircraftFromReg,
  },
  flightera: {
    getFlightRoute: getFlighteraFlightRoute,
    getAircraftFromReg: getFlighteraAircraftFromReg,
  },
  adsbdb: {
    getFlightRoute: (flightNumber) => getAdsbdbFlightRoute(flightNumber),
  },
};

const getProvider = async (): Promise<FlightLookupProvider> => {
  const integrations = (await appConfig.get())?.integrations;
  return PROVIDERS[
    activeLookupProvider(
      {
        aerodatabox: !!integrations?.aeroDataBoxKey?.trim(),
        flightera: !!integrations?.flighteraKey?.trim(),
      },
      integrations?.flightLookupProvider,
    )
  ];
};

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

/** The aircraft the selected provider has for this registration. */
export async function lookupAircraftFromReg(
  reg: string,
): Promise<Aircraft | null> {
  if (isPublicDemo()) return null;
  try {
    const provider = await getProvider();
    if (!provider.getAircraftFromReg) return null;
    return await provider.getAircraftFromReg(reg.trim());
  } catch {
    return null;
  }
}

/** The result's aircraft, or the one its registration belongs to. */
const withAircraftFromReg = async (
  result: FlightLookupResultItem,
): Promise<FlightLookupResultItem> => {
  if (result.aircraft || !result.aircraftReg) return result;
  return {
    ...result,
    aircraft: await lookupAircraftFromReg(result.aircraftReg),
  };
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
