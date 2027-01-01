import { TZDate } from '@date-fns/tz';
import { format, isValid, parseISO } from 'date-fns';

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

const BASE_URL = 'https://www.flightera.net/dapi/v1';

// Free plan allows one request per second; staying there works for any key.
const rateLimiter = new RequestRateLimiter(1, 1, 2, 1, 1000);

type FlighteraFlight = {
  flnr?: string;
  date?: string;
  departure_icao?: string;
  arrival_icao?: string;
  departure_terminal?: string | null;
  departure_gate?: string | null;
  arrival_terminal?: string | null;
  arrival_gate?: string | null;
  scheduled_departure_utc?: string | null;
  scheduled_arrival_utc?: string | null;
  actual_departure_utc?: string | null;
  actual_arrival_utc?: string | null;
  actual_departure_is_estimated?: boolean | null;
  actual_arrival_is_estimated?: boolean | null;
  arrival_label?: string | null;
  gate_departure_utc?: string | null;
  gate_arrival_utc?: string | null;
  takeoff_utc?: string | null;
  landing_utc?: string | null;
  airline_iata?: string | null;
  airline_icao?: string | null;
  reg?: string | null;
  model?: string | null;
};

type FlighteraAircraft = {
  reg?: string | null;
  model?: string | null;
  model_family?: string | null;
};

function sanitizeFlightNumber(fn: string): string {
  return fn.replace(/\s|-/g, '').toUpperCase();
}

async function fetchFlightera(path: string): Promise<Response> {
  const integrations = (await appConfig.get())?.integrations;
  if (!integrations?.flighteraKey) {
    throw new Error('Flightera API key not configured');
  }

  await rateLimiter.checkRequest();

  return fetch(`${BASE_URL}${path}`, {
    headers: { 'X-Api-Key': integrations.flighteraKey },
  });
}

/* UTC instants are shown as local wall-clock times at the airport. */
function parseTime(
  value: string | null | undefined,
  tzId: string,
): TZDate | null {
  if (!value) return null;
  const instant = parseISO(value);
  if (!isValid(instant)) return null;
  return new TZDate(instant, tzId);
}

/* Estimated and future runway times are dropped so a lookup cannot invent one. */
function parseActual(
  value: string | null | undefined,
  estimated: boolean | null | undefined,
  tzId: string,
): TZDate | null {
  if (estimated) return null;
  const actual = parseTime(value, tzId);
  return actual && actual.getTime() <= Date.now() ? actual : null;
}

/* Flightera writes some terminals as "T2" while AirTrail stores "2". A name
 * such as "TBIT" is kept. */
function normalizeTerminal(value: string | null | undefined): string | null {
  const terminal = value?.trim();
  if (!terminal) return null;
  const prefixed = /^T(\d\w*)$/i.exec(terminal);
  return prefixed?.[1] ?? terminal;
}

async function resolveAircraft(
  model: string | null | undefined,
): Promise<Aircraft | null> {
  if (!model) return null;
  return (
    (await getAircraftByIcao(model)) ?? (await getAircraftByLooseName(model))
  );
}

async function resolveAirline(item: FlighteraFlight): Promise<Airline | null> {
  if (item.airline_icao) {
    const airline = await getAirlineByIcao(item.airline_icao);
    if (airline) return airline;
  }
  if (item.airline_iata) {
    return getAirlineByIata(item.airline_iata);
  }
  return null;
}

async function throwForErrorResponse(resp: Response): Promise<never> {
  const { code } = (await resp.json().catch(() => ({}))) as { code?: string };

  if (resp.status === 404 || code === 'not_found')
    throw new FlightLookupError('not_found', 'No matching flights found');
  if (code === 'date_out_of_range')
    throw new FlightLookupError(
      'invalid_date',
      'Your Flightera plan does not cover this date',
    );
  if (resp.status === 401 || resp.status === 403)
    throw new FlightLookupError(
      'provider_error',
      'Flightera rejected the API key',
    );
  if (resp.status === 402)
    throw new FlightLookupError(
      'provider_error',
      'Your Flightera credits are used up',
    );
  if (resp.status === 429)
    throw new FlightLookupError(
      'provider_error',
      'Too many Flightera requests, try again in a moment',
    );

  console.error('Failed to fetch flight data from Flightera:', resp.status);
  throw new Error('Failed to fetch flight data');
}

function gateTimes(
  item: FlighteraFlight,
  depTz: string,
  arrTz: string,
): { departure: TZDate | null; arrival: TZDate | null } {
  const departure = parseTime(item.gate_departure_utc, depTz);
  const arrival =
    parseTime(item.gate_arrival_utc, arrTz) ??
    (item.arrival_label === 'gate_in'
      ? parseTime(item.actual_arrival_utc, arrTz)
      : null);
  return { departure, arrival };
}

function runwayTimes(
  item: FlighteraFlight,
  depTz: string,
  arrTz: string,
): { takeoffActual: TZDate | null; landingActual: TZDate | null } {
  const takeoffActual = parseActual(item.takeoff_utc, false, depTz);
  const landingActual =
    parseActual(item.landing_utc, false, arrTz) ??
    (item.arrival_label === 'runway'
      ? parseActual(
          item.actual_arrival_utc,
          item.actual_arrival_is_estimated,
          arrTz,
        )
      : null);
  return { takeoffActual, landingActual };
}

export async function getFlightRoute(
  flightNumber: string,
  opts?: FlightLookupProviderOptions,
): Promise<FlightLookupResult> {
  const flnr = encodeURIComponent(sanitizeFlightNumber(flightNumber));
  // `date` is the local day of departure. Without one, Flightera answers with
  // the current flight.
  const date = opts?.date ? `&date=${format(opts.date, 'yyyy-MM-dd')}` : '';
  const resp = await fetchFlightera(`/flight/info?flnr=${flnr}${date}`);
  if (!resp.ok) await throwForErrorResponse(resp);

  const data = (await resp.json()) as FlighteraFlight[] | FlighteraFlight;
  const legs = Array.isArray(data) ? data : [data];

  const result: FlightLookupResult = [];
  for (const item of legs) {
    if (!item?.departure_icao || !item.arrival_icao) continue;

    const fromAirport = await getAirportByIcao(item.departure_icao);
    const toAirport = await getAirportByIcao(item.arrival_icao);
    if (!fromAirport || !toAirport) continue;

    const depTz = fromAirport.tz;
    const arrTz = toAirport.tz;
    const { departure, arrival } = gateTimes(item, depTz, arrTz);
    const { takeoffActual, landingActual } = runwayTimes(item, depTz, arrTz);

    result.push({
      from: fromAirport,
      to: toAirport,
      departure,
      arrival,
      departureScheduled: parseTime(item.scheduled_departure_utc, depTz),
      arrivalScheduled: parseTime(item.scheduled_arrival_utc, arrTz),
      airline: await resolveAirline(item),
      aircraft: await resolveAircraft(item.model),
      aircraftReg: item.reg?.trim() || null,
      departureTerminal: normalizeTerminal(item.departure_terminal),
      departureGate: item.departure_gate?.trim() || null,
      arrivalTerminal: normalizeTerminal(item.arrival_terminal),
      arrivalGate: item.arrival_gate?.trim() || null,
      departureRunway: null,
      arrivalRunway: null,
      takeoffActual,
      landingActual,
    });
  }

  if (result.length === 0) {
    throw new FlightLookupError('not_found', 'No matching flights found');
  }

  return result;
}

export async function getAircraftFromReg(
  reg: string,
): Promise<Aircraft | null> {
  const resp = await fetchFlightera(
    `/aircraft/info?reg=${encodeURIComponent(reg)}`,
  );

  if (!resp.ok) {
    console.error('Failed to fetch aircraft data:', resp.status);
    return null;
  }

  const data = (await resp.json()) as FlighteraAircraft | null;

  for (const name of [data?.model, data?.model_family]) {
    if (!name) continue;

    const aircraft = await resolveAircraft(name);
    if (aircraft) return aircraft;
  }

  return null;
}
