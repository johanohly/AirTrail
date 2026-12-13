import { TZDate } from '@date-fns/tz';
import { format, parseISO } from 'date-fns';

import { FlightLookupError } from './errors';
import {
  findFlights,
  matchesRoute,
  type FlightLookupResultItem,
} from './flight-lookup';

import type { Airport, Flight } from '#lib/db/types.ts';
import {
  getFetchedSources,
  isFutureLookupResult,
} from '#lib/flight-lookup/fetched-times.ts';
import { getStoredFlightLookupDate } from '#lib/flight-lookup/lookup-date.ts';
import { flightDuration } from '#lib/server/utils/flight.ts';

/** A stored flight with what a lookup needs to identify it. */
export type LookupTarget = Omit<Flight, 'flightNumber' | 'from' | 'to'> & {
  flightNumber: string;
  from: Airport;
  to: Airport;
};

export type FlightLookupMatch =
  | { kind: 'match'; result: FlightLookupResultItem }
  | { kind: 'none' }
  | { kind: 'ambiguous'; count: number };

/*
 * Looks a stored flight up by its own flight number, date and route. Only a
 * result on its route counts, so the caller never has to pick one. A single
 * route match is the only result `findFlights` returns, so it already carries
 * the aircraft from its registration.
 */
export const findStoredFlightMatch = async (
  flight: LookupTarget,
): Promise<FlightLookupMatch> => {
  const route = { from: flight.from.icao, to: flight.to.icao };
  let results: FlightLookupResultItem[];
  try {
    results = await findFlights(flight.flightNumber, {
      date: getStoredFlightLookupDate(flight),
      preferredRoute: route,
    });
  } catch (error) {
    if (error instanceof FlightLookupError && error.kind === 'not_found')
      return { kind: 'none' };
    throw error;
  }

  const matches = results.filter((result) => matchesRoute(result, route));
  const [match] = matches;
  if (!match) return { kind: 'none' };
  if (matches.length > 1) return { kind: 'ambiguous', count: matches.length };
  return { kind: 'match', result: match };
};

const TIME_FIELDS = [
  'departure',
  'arrival',
  'departureScheduled',
  'arrivalScheduled',
  'takeoffActual',
  'landingActual',
] as const;

const TEXT_FIELDS = [
  'aircraftReg',
  'departureTerminal',
  'departureGate',
  'arrivalTerminal',
  'arrivalGate',
] as const;

const ORDERED_TIMES = [
  ['departure', 'arrival'],
  ['departureScheduled', 'arrivalScheduled'],
  ['takeoffActual', 'landingActual'],
] as const;

type TimeField = (typeof TIME_FIELDS)[number];
type TextField = (typeof TEXT_FIELDS)[number];

/** A field a completion can change, named as in the API flight. */
export type FlightCompletionField =
  'airline' | 'aircraft' | TextField | TimeField | 'date' | 'duration';

/** The flight columns a completion writes. */
export type FlightCompletionValues = Partial<
  Record<TextField | TimeField | 'date', string> & {
    airlineId: number;
    aircraftId: number;
    duration: number | null;
  }
>;

export type FlightCompletion = {
  values: FlightCompletionValues;
  changed: FlightCompletionField[];
};

const isBlank = (value: string | null | undefined) => !value?.trim();

// The form keeps times to the minute, so a completed flight stores the same.
const toStoredTime = (date: Date) =>
  new Date(Math.floor(date.getTime() / 60_000) * 60_000).toISOString();

const parseStored = (value: string | null | undefined) =>
  value ? parseISO(value) : null;

/*
 * What a lookup result adds to a stored flight: only fields that are empty,
 * with the flight form's rules for which times a result provides. The route,
 * airline (once set) and flight number identify the flight and never change.
 * A time that would put an arrival or landing before its departure or takeoff
 * is left out, as the form would refuse to save it.
 */
export const planFlightCompletion = (
  flight: LookupTarget,
  result: FlightLookupResultItem,
  now = Date.now(),
): FlightCompletion => {
  const sources = getFetchedSources(result, isFutureLookupResult(result, now));

  const times: Partial<Record<TimeField, string>> = {};
  for (const field of TIME_FIELDS) {
    const source = sources[field];
    if (!flight[field] && source) times[field] = toStoredTime(source);
  }
  for (const [start, end] of ORDERED_TIMES) {
    const startAt = parseStored(times[start] ?? flight[start]);
    const endAt = parseStored(times[end] ?? flight[end]);
    if (startAt && endAt && endAt < startAt) {
      delete times[start];
      delete times[end];
    }
  }

  const values: FlightCompletionValues = {};
  const changed: FlightCompletionField[] = [];

  if (!flight.airline && result.airline) {
    values.airlineId = result.airline.id;
    changed.push('airline');
  }
  if (!flight.aircraft && result.aircraft) {
    values.aircraftId = result.aircraft.id;
    changed.push('aircraft');
  }
  for (const field of TEXT_FIELDS) {
    const fetched = result[field];
    if (isBlank(flight[field]) && fetched && !isBlank(fetched)) {
      values[field] = fetched;
      changed.push(field);
    }
  }
  for (const field of TIME_FIELDS) {
    const value = times[field];
    if (!value) continue;
    values[field] = value;
    changed.push(field);
  }

  // The form files a flight under its departure's local day.
  if (times.departure) {
    const date = format(
      new TZDate(times.departure, flight.from.tz),
      'yyyy-MM-dd',
    );
    if (date !== flight.date) {
      values.date = date;
      changed.push('date');
    }
  }
  if (times.departure || times.arrival) {
    const duration = flightDuration({
      from: flight.from,
      to: flight.to,
      departure: parseStored(times.departure ?? flight.departure),
      arrival: parseStored(times.arrival ?? flight.arrival),
    });
    if (duration !== flight.duration) {
      values.duration = duration;
      changed.push('duration');
    }
  }

  return { values, changed };
};
