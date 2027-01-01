import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';
import type { Transaction } from 'kysely';

import { flightDuration } from './flight-duration';

import {
  type FillReport,
  TRACK_FILL_FIELDS,
  type TrackFillField,
} from '#lib/api/v1/fill-report.ts';
import { getFlightPrimitive } from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import { isTrackOnRoute, type Route } from '#lib/track/candidates.ts';
import { planFill } from '#lib/flight/fill-plan.ts';
import {
  resolveStoredTrackEventTimes,
  type StoredEventFlight,
  type TrackEventSkipReason,
} from '#lib/track/event-times.ts';
import type { FlightTrackPayload } from '#lib/track/schema.ts';

export type RunwayTimes = Pick<
  Partial<CreateFlight>,
  'takeoffActual' | 'landingActual'
>;

/** What a track changes: its times, and the date and duration they decide. */
type TrackValues = Partial<
  Pick<CreateFlight, TrackFillField | 'date' | 'duration'>
>;

type TrackFillOptions = {
  /** Stored times to replace; the others are only filled when empty. */
  overwrite?: readonly TrackFillField[];
  /** The times to consider, all of them by default. */
  fields?: readonly TrackFillField[];
};

/** Why a track gave no value for a side. */
export type TrackTimeSkipReason =
  | TrackEventSkipReason
  /** Writing it would put an arrival or landing before its start. */
  | 'order'
  /** The flight has no departure time, and is filed under another day. */
  | 'other-date';

export type TrackTimesPlan = {
  /** What to write, with times as UTC ISO strings. */
  values: TrackValues;
  report: FillReport<TrackFillField>;
};

/*
 * What a track does to a flight's actual gate, takeoff and landing times. Empty
 * ones are filled, and stored ones are replaced only when listed in
 * `overwrite`. Nothing is written when it would put the landing before the
 * takeoff, or the arrival before the departure. As with a lookup, a new
 * departure decides the flight's date, and two gate times its duration. A
 * departure that would move the flight to another day has to be listed too.
 */
export const planTrackTimes = (
  track: FlightTrackPayload,
  flight: StoredEventFlight,
  { overwrite = [], fields = TRACK_FILL_FIELDS }: TrackFillOptions = {},
): TrackTimesPlan => {
  const detected = resolveStoredTrackEventTimes(track, flight);
  const departureDay =
    detected.departure.at && format(detected.departure.at, 'yyyy-MM-dd');
  const movesDay =
    !!departureDay && !!flight.date && departureDay !== flight.date;
  const mustBeListed =
    movesDay && !flight.departure && !overwrite.includes('departure');
  const { report, writes } = planFill(
    fields.map((field) => {
      const { at, reason } = detected[field];
      return {
        field,
        kind: 'time' as const,
        current: flight[field],
        proposed: at && new Date(at).toISOString(),
        skipReason:
          field === 'departure' && mustBeListed
            ? 'other-date'
            : (reason ?? undefined),
      };
    }),
    {
      overwrite,
      ordered: [
        ['departure', 'arrival'],
        ['takeoffActual', 'landingActual'],
      ],
    },
  );

  const values: TrackValues = {};
  for (const field of writes) values[field] = report[field]!.proposed!;
  if (values.departure && movesDay) values.date = departureDay;
  const departure = values.departure ?? flight.departure;
  const arrival = values.arrival ?? flight.arrival;
  if ((values.departure || values.arrival) && departure && arrival) {
    values.duration = flightDuration({
      from: null,
      to: null,
      departure: new Date(departure),
      arrival: new Date(arrival),
    });
  }
  return { values, report };
};

/*
 * The track's times to use in place of a lookup's, since they come from the
 * flight itself: those of empty fields, and those the flight already has. A
 * stored time that differs from the track was set by someone, so the lookup's
 * is still reported as a conflict. The flight form does the same. The date
 * follows the departure, as it does with a lookup's.
 */
export const trackTimesForLookup = (
  track: FlightTrackPayload,
  flight: StoredEventFlight & Route,
): Partial<Record<TrackFillField, TZDate>> => {
  if (!isTrackOnRoute(track, flight)) return {};
  const { report } = planTrackTimes(track, flight, {
    overwrite: ['departure'],
  });
  const times: Partial<Record<TrackFillField, TZDate>> = {};
  for (const field of TRACK_FILL_FIELDS) {
    const entry = report[field];
    if (!entry?.proposed) continue;
    if (entry.action === 'filled' || entry.action === 'unchanged')
      times[field] = new TZDate(entry.proposed, 'UTC');
  }
  return times;
};

/*
 * Fills the empty times in `fields` from the track being written, as the
 * upload dialog does. For API, MCP and import writes only: the web form runs
 * the detection itself, and a time the user cleared there must stay cleared.
 */
export const withTrackEventTimes = (
  values: CreateFlight,
  fields?: readonly TrackFillField[],
): CreateFlight =>
  values.track
    ? { ...values, ...planTrackTimes(values.track, values, { fields }).values }
    : values;

/**
 * Fills an existing flight's empty times in `fields` from a track, leaving a
 * side alone when `sent` has a time for it, and replaces the stored times
 * listed in `overwrite`. Returns what it did with each time. Needs a
 * transaction, as it locks the flight to keep a time saved in the meantime.
 */
export const fillFlightTimesFromTrack = async (
  trx: Transaction<DB>,
  flightId: number,
  track: FlightTrackPayload,
  { sent = {}, ...options }: TrackFillOptions & { sent?: RunwayTimes } = {},
): Promise<FillReport<TrackFillField>> => {
  await trx
    .selectFrom('flight')
    .select('id')
    .where('id', '=', flightId)
    .forUpdate()
    .executeTakeFirst();
  const flight = await getFlightPrimitive(trx, flightId);
  if (!flight) return {};
  const { values, report } = planTrackTimes(
    track,
    {
      ...flight,
      takeoffActual: flight.takeoffActual ?? sent.takeoffActual ?? null,
      landingActual: flight.landingActual ?? sent.landingActual ?? null,
    },
    options,
  );
  if (Object.keys(values).length)
    await trx
      .updateTable('flight')
      // A place among the flights of a day means nothing on another day.
      .set(values.date ? { ...values, sortKey: null } : values)
      .where('id', '=', flightId)
      .execute();
  return report;
};
