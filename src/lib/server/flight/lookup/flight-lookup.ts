import type { TZDate } from '@date-fns/tz';
import { parseISO } from 'date-fns';

import { getFlightRoute as getAdsbdbFlightRoute } from './adsbdb';
import {
  getAircraftFromReg as getAerodataboxAircraftFromReg,
  getFlightRoute as getAerodataboxFlightRoute,
} from './aerodatabox';
import { FlightLookupError } from './errors';
import {
  getAircraftFromReg as getFlighteraAircraftFromReg,
  getFlightRoute as getFlighteraFlightRoute,
} from './flightera';
import { mergeFlightResults } from './merge';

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

const aerodataboxProvider: FlightLookupProvider = {
  getFlightRoute: getAerodataboxFlightRoute,
  getAircraftFromReg: getAerodataboxAircraftFromReg,
};

const flighteraProvider: FlightLookupProvider = {
  getFlightRoute: getFlighteraFlightRoute,
  getAircraftFromReg: getFlighteraAircraftFromReg,
};

const adsbdbProvider: FlightLookupProvider = {
  getFlightRoute: (flightNumber: string) => getAdsbdbFlightRoute(flightNumber),
};

/* Configured providers in merge order: Flightera, AeroDataBox, adsbdb. */
const allProvidersProvider: FlightLookupProvider = {
  getFlightRoute: async (flightNumber, opts) => {
    const providers = await configuredProviders();
    const settled = await Promise.allSettled(
      providers.map((provider) => provider.getFlightRoute(flightNumber, opts)),
    );

    const results = settled
      .filter(
        (outcome): outcome is PromiseFulfilledResult<FlightLookupResult> =>
          outcome.status === 'fulfilled',
      )
      .map((outcome) => outcome.value);

    // One failing provider must not break the lookup; only a total failure is
    // reported, and then with the first provider's reason.
    if (results.length === 0) {
      const [first] = settled;
      if (first?.status === 'rejected') throw first.reason;
      throw new FlightLookupError('not_found', 'No matching flights found');
    }

    return mergeFlightResults(results);
  },
  getAircraftFromReg: async (reg) => {
    for (const provider of await configuredProviders()) {
      if (!provider.getAircraftFromReg) continue;
      try {
        const aircraft = await provider.getAircraftFromReg(reg);
        if (aircraft) return aircraft;
      } catch {
        // Try the next provider.
      }
    }
    return null;
  },
};

/** The providers the instance has credentials for, in merge priority order. */
async function configuredProviders(): Promise<FlightLookupProvider[]> {
  const integrations = (await appConfig.get())?.integrations;
  const providers: FlightLookupProvider[] = [];
  if (integrations?.flighteraKey?.trim()) providers.push(flighteraProvider);
  if (integrations?.aeroDataBoxKey?.trim()) providers.push(aerodataboxProvider);
  providers.push(adsbdbProvider);
  return providers;
}

/*
 * An explicit choice wins when its key is set. Otherwise AeroDataBox, then
 * Flightera, then adsbdb, so existing instances keep the provider they have.
 */
async function getProvider(): Promise<FlightLookupProvider> {
  const integrations = (await appConfig.get())?.integrations;
  const hasAeroDataBox = !!integrations?.aeroDataBoxKey?.trim();
  const hasFlightera = !!integrations?.flighteraKey?.trim();

  switch (integrations?.flightLookupProvider) {
    case 'aerodatabox':
      if (hasAeroDataBox) return aerodataboxProvider;
      break;
    case 'flightera':
      if (hasFlightera) return flighteraProvider;
      break;
    case 'all':
      return allProvidersProvider;
    case 'adsbdb':
      return adsbdbProvider;
  }

  if (hasAeroDataBox) return aerodataboxProvider;
  if (hasFlightera) return flighteraProvider;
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
