import { TZDate } from '@date-fns/tz';
import { format, parseISO } from 'date-fns';

import { FlightLookupError } from './errors';
import {
  findFlights,
  matchesRoute,
  type FlightLookupResultItem,
} from './flight-lookup';

import { AIRPORT_DETAIL_NAMES } from '#lib/flight/fields.ts';
import type { Airport, Flight } from '#lib/db/types.ts';
import {
  getFetchedSources,
  isFutureLookupResult,
} from '#lib/flight/lookup/fetched-times.ts';
import { getStoredFlightLookupDate } from '#lib/flight/lookup/lookup-date.ts';
import { flightDuration } from '../flight-duration';
import {
  ORDERED_TIME_FIELDS,
  planFill,
  toMinute,
} from '#lib/flight/fill-plan.ts';
import {
  TRACK_FILL_FIELDS,
  type FillReport,
  type LookupOverwriteField,
  type TrackFillField,
} from '#lib/api/v1/fill-report.ts';

/** A stored flight with what a lookup needs to identify it. */
export type LookupTarget = Omit<Flight, 'flightNumber' | 'from' | 'to'> & {
  flightNumber: string;
  from: Airport;
  to: Airport;
};

type FlightLookupMatch =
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

const TEXT_FIELDS = ['aircraftReg', ...AIRPORT_DETAIL_NAMES] as const;

type TimeField = (typeof TIME_FIELDS)[number];
type TextField = (typeof TEXT_FIELDS)[number];

/** A field a completion can change, named as in the API flight. */
type FlightCompletionField =
  'airline' | 'aircraft' | TextField | TimeField | 'date' | 'duration';

/** The flight columns a completion writes. */
type FlightCompletionValues = Partial<
  Record<TextField | TimeField | 'date', string> & {
    airlineId: number;
    aircraftId: number;
    duration: number | null;
  }
>;

/** The fields a lookup reports on: what it can fill, the airline included. */
type FlightCompletionReportField = 'airline' | LookupOverwriteField;

type FlightCompletion = {
  values: FlightCompletionValues;
  changed: FlightCompletionField[];
  report: FillReport<FlightCompletionReportField>;
};

const parseStored = (value: string | null | undefined) =>
  value ? parseISO(value) : null;

/*
 * What a lookup result does to a stored flight. Empty fields are filled, with
 * the flight form's rules for which times a result provides, and stored ones
 * are replaced only when listed in `overwrite`. The route, airline (once set)
 * and flight number identify the flight and never change. Times that would put
 * an arrival or landing before its departure or takeoff are left out, as the
 * form would refuse to save them. `trackTimes`, from the flight's own track,
 * are used instead of the lookup's, except for those in `overwrite`. `report`
 * says what happened to every field offered.
 */
export const planFlightCompletion = (
  flight: LookupTarget,
  result: FlightLookupResultItem,
  now = Date.now(),
  overwrite: readonly LookupOverwriteField[] = [],
  trackTimes: Partial<Record<TrackFillField, TZDate>> = {},
): FlightCompletion => {
  const sources = getFetchedSources(
    result,
    isFutureLookupResult(result, now),
    now,
  );
  for (const field of TRACK_FILL_FIELDS)
    if (trackTimes[field] && !overwrite.includes(field))
      sources[field] = trackTimes[field];
  const { report, writes } = planFill<FlightCompletionReportField>(
    [
      {
        field: 'airline',
        kind: 'entity',
        current: flight.airline,
        proposed: result.airline,
      },
      {
        field: 'aircraft',
        kind: 'entity',
        current: flight.aircraft,
        proposed: result.aircraft,
      },
      ...TEXT_FIELDS.map((field) => ({
        field,
        kind: 'text' as const,
        current: flight[field],
        proposed: result[field],
      })),
      ...TIME_FIELDS.map((field) => ({
        field,
        kind: 'time' as const,
        current: flight[field],
        proposed: sources[field] && toMinute(sources[field]),
      })),
    ],
    { overwrite, ordered: ORDERED_TIME_FIELDS },
  );
  const written = new Set(writes);
  const times: Partial<Record<TimeField, string>> = {};
  for (const field of TIME_FIELDS)
    if (written.has(field)) times[field] = report[field]!.proposed!;

  const values: FlightCompletionValues = {};
  const changed: FlightCompletionField[] = [];

  if (result.airline && written.has('airline')) {
    values.airlineId = result.airline.id;
    changed.push('airline');
  }
  if (result.aircraft && written.has('aircraft')) {
    values.aircraftId = result.aircraft.id;
    changed.push('aircraft');
  }
  for (const field of TEXT_FIELDS) {
    if (!written.has(field)) continue;
    values[field] = report[field]!.proposed!;
    changed.push(field);
  }
  for (const field of TIME_FIELDS) {
    const value = times[field];
    if (!value) continue;
    values[field] = value;
    changed.push(field);
  }

  // The form files a flight under its departure's local day, or the scheduled
  // one without an actual departure.
  const filedUnder =
    times.departure ?? (flight.departure ? null : times.departureScheduled);
  if (filedUnder) {
    const date = format(new TZDate(filedUnder, flight.from.tz), 'yyyy-MM-dd');
    if (date !== flight.date) {
      values.date = date;
      changed.push('date');
    }
  }
  const departure = parseStored(times.departure ?? flight.departure);
  const arrival = parseStored(times.arrival ?? flight.arrival);
  // One actual time says nothing about the duration, so a stored one is kept.
  if (
    (times.departure || times.arrival) &&
    ((departure && arrival) || flight.duration === null)
  ) {
    const duration = flightDuration({
      from: flight.from,
      to: flight.to,
      departure,
      arrival,
      departureScheduled: parseStored(
        times.departureScheduled ?? flight.departureScheduled,
      ),
      arrivalScheduled: parseStored(
        times.arrivalScheduled ?? flight.arrivalScheduled,
      ),
    });
    if (duration !== flight.duration) {
      values.duration = duration;
      changed.push('duration');
    }
  }

  return { values, changed, report };
};
