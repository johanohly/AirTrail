import { tz, TZDate } from '@date-fns/tz';
import { format, isValid, parse, parseISO } from 'date-fns';

import { FlightLookupError } from './errors';
import type {
  FlightLookupProviderOptions,
  FlightLookupResult,
} from './flight-lookup';

import type { Aircraft, Airline } from '#lib/db/types.ts';
import {
  getAircraftByIcao,
  getAircraftByLooseName,
} from '#lib/server/utils/aircraft.ts';
import {
  getAirlineByIcao,
  getAirlineByIata,
} from '#lib/server/utils/airline.ts';
import { getAirportByIcao } from '#lib/server/utils/airport.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { RequestRateLimiter } from '#lib/utils/ratelimiter.ts';
import type { AeroDataBoxEndpoint } from '#lib/zod/config.ts';

const AERODATABOX_GATEWAYS: Record<
  AeroDataBoxEndpoint,
  { baseUrl: string; authHeader: string }
> = {
  rapidapi: {
    baseUrl: 'https://aerodatabox.p.rapidapi.com',
    authHeader: 'x-rapidapi-key',
  },
  direct: {
    baseUrl: 'https://api.aerodatabox.com',
    authHeader: 'X-Api-Key',
  },
};

const rateLimiter = new RequestRateLimiter(1, 1, 2, 1, 1000);

type AedbxTime = { local?: string; utc?: string };

type AedbxMovement = {
  airport: { icao?: string; timeZone?: string };
  terminal?: string;
  gate?: string;
  runway?: string;
  scheduledTime?: AedbxTime;
  revisedTime?: AedbxTime;
  runwayTime?: AedbxTime;
};

type AedbxFlight = {
  departure: AedbxMovement;
  arrival: AedbxMovement;
  airline?: { iata?: string; icao?: string };
  aircraft?: { reg?: string; model?: string };
};

function sanitizeFlightNumber(fn: string): string {
  // Remove spaces and dashes, uppercase (e.g., "SK 728" -> "SK728")
  return fn.replace(/\s|-/g, '').toUpperCase();
}

/*
 * The `utc` member is parsed as an instant and then placed in the airport's
 * timezone. The `local` member (`2019-08-29 06:25+01:00`) is only a fallback.
 */
function parseMovementTime(
  time: AedbxTime | undefined,
  tzId: string,
): TZDate | null {
  if (!time) return null;

  if (time.utc) {
    const instant = parseISO(time.utc);
    if (isValid(instant)) return new TZDate(instant, tzId);
  }

  if (!time.local) return null;
  const parsed = parse(time.local, 'yyyy-MM-dd HH:mmxxx', new Date(), {
    in: tz(tzId),
  });
  return isValid(parsed) ? parsed : null;
}

/*
 * `runwayTime` is the take-off or landing time. In live tests it only appeared
 * a few minutes after the event and matched ADS-B, so it's a recorded time. A
 * future value is dropped in case that ever changes.
 */
function parseRunwayTime(movement: AedbxMovement, tzId: string): TZDate | null {
  const runway = parseMovementTime(movement.runwayTime, tzId);
  return runway && runway.getTime() <= Date.now() ? runway : null;
}

async function fetchAeroDataBox(path: string): Promise<Response> {
  const integrations = (await appConfig.get())?.integrations;
  if (!integrations?.aeroDataBoxKey) {
    throw new Error('AeroDataBox API key not configured');
  }
  const { baseUrl, authHeader } =
    AERODATABOX_GATEWAYS[integrations.aeroDataBoxEndpoint];

  return fetch(`${baseUrl}${path}`, {
    headers: { [authHeader]: integrations.aeroDataBoxKey },
  });
}

/* The reason AeroDataBox gives in an error response, if any. */
async function readErrorMessage(resp: Response): Promise<string | null> {
  const body = (await resp.json().catch(() => null)) as {
    message?: unknown;
  } | null;
  return typeof body?.message === 'string' ? body.message.trim() || null : null;
}

/*
 * How many days from today the plan allows, when that is why a date is refused:
 * "Specified date-time '…' must not be earlier than 180 day(s) ago." The same
 * limit applies ahead ("must not be later than 180 day(s) ahead").
 */
function readDayLimit(message: string): string | null {
  return (
    /must not be (?:earlier|later) than (\d+) day/i.exec(message)?.[1] ?? null
  );
}

async function throwForErrorResponse(resp: Response): Promise<never> {
  if (resp.status === 401 || resp.status === 403)
    throw new FlightLookupError(
      'provider_error',
      'AeroDataBox rejected the API key',
    );
  if (resp.status === 429)
    throw new FlightLookupError(
      'provider_error',
      'AeroDataBox request limit reached, try again later',
    );

  const message = await readErrorMessage(resp);
  const days = resp.status === 400 && message ? readDayLimit(message) : null;
  if (days)
    throw new FlightLookupError(
      'invalid_date',
      `Date must be within ${days} days of today`,
    );
  if (resp.status === 400 && message)
    throw new FlightLookupError('provider_error', `AeroDataBox: ${message}`);

  console.error(
    'Failed to fetch flight data from AeroDataBox:',
    resp.status,
    message ?? '',
  );
  throw new Error('Failed to fetch flight data');
}

export async function getFlightRoute(
  flightNumber: string,
  opts?: FlightLookupProviderOptions,
): Promise<FlightLookupResult> {
  await rateLimiter.checkRequest();

  const cleaned = sanitizeFlightNumber(flightNumber);

  const date = opts?.date;
  // How far back and ahead a date may be depends on the AeroDataBox plan, so
  // AeroDataBox is left to refuse it.
  if (date && !isValid(date)) {
    throw new FlightLookupError('invalid_date', 'Invalid date');
  }

  // Without a date, AeroDataBox answers with the flight's nearest date. A
  // range around today would also find the days either side, but a range
  // search costs three times as much.
  const datePath = date ? `/${format(date, 'yyyy-MM-dd')}` : '';
  const path = `/flights/number/${encodeURIComponent(
    cleaned,
  )}${datePath}?dateLocalRole=Both&withAircraftImage=false&withLocation=false`;

  const resp = await fetchAeroDataBox(path);

  if (resp.status === 204) {
    throw new FlightLookupError('not_found', 'No matching flights found');
  }
  if (!resp.ok) await throwForErrorResponse(resp);

  const data = (await resp.json()) as AedbxFlight[];
  if (!Array.isArray(data) || data.length === 0) {
    throw new FlightLookupError('not_found', 'No matching flights found');
  }

  const result: FlightLookupResult = [];
  for (const item of data) {
    if (!item.departure.airport.icao || !item.arrival.airport.icao) {
      continue;
    }

    const fromAirport = await getAirportByIcao(item.departure.airport.icao);
    const toAirport = await getAirportByIcao(item.arrival.airport.icao);

    if (!fromAirport || !toAirport) {
      continue;
    }

    const depTz = item.departure.airport.timeZone ?? fromAirport.tz;
    const arrTz = item.arrival.airport.timeZone ?? toAirport.tz;

    const departureScheduled = parseMovementTime(
      item.departure.scheduledTime,
      depTz,
    );
    const arrivalScheduled = parseMovementTime(
      item.arrival.scheduledTime,
      arrTz,
    );
    // Without a `revisedTime` the actual time is unknown, and the schedule
    // would make the flight look on time. `predictedTime` is left out: in live
    // tests it was 30-40 minutes off.
    const departureTime = parseMovementTime(item.departure.revisedTime, depTz);
    const arrivalTime = parseMovementTime(item.arrival.revisedTime, arrTz);

    let airline: Airline | null = null;
    if (item.airline?.icao) {
      airline = await getAirlineByIcao(item.airline.icao);
    }
    if (item.airline?.iata && !airline) {
      airline = await getAirlineByIata(item.airline.iata);
    }

    const flightInfo = {
      from: fromAirport,
      to: toAirport,
      departure: departureTime,
      arrival: arrivalTime,
      departureScheduled,
      arrivalScheduled,
      airline,
      aircraft: item.aircraft?.model
        ? await getAircraftByLooseName(item.aircraft.model)
        : null,
      aircraftReg: item.aircraft?.reg ?? null,
      departureTerminal: item.departure.terminal ?? null,
      departureGate: item.departure.gate ?? null,
      arrivalTerminal: item.arrival.terminal ?? null,
      arrivalGate: item.arrival.gate ?? null,
      departureRunway: item.departure.runway ?? null,
      arrivalRunway: item.arrival.runway ?? null,
      takeoffActual: parseRunwayTime(item.departure, depTz),
      landingActual: parseRunwayTime(item.arrival, arrTz),
    };

    result.push(flightInfo);
  }

  return result;
}

export async function getAircraftFromReg(
  reg: string,
): Promise<Aircraft | null> {
  await rateLimiter.checkRequest();

  const resp = await fetchAeroDataBox(
    `/aircrafts/reg/${encodeURIComponent(reg)}`,
  );

  if (!resp.ok) {
    console.error(
      'Failed to fetch aircraft data from AeroDataBox:',
      resp.status,
      (await readErrorMessage(resp)) ?? '',
    );
    return null;
  }

  if (resp.status === 204) {
    return null;
  }

  const data = (await resp.json()) as {
    model?: string;
    icaoCode?: string;
  } | null;

  for (const code of [data?.model, data?.icaoCode]) {
    if (!code) continue;

    const aircraft = await getAircraftByIcao(code);
    if (aircraft) return aircraft;
  }

  return null;
}
