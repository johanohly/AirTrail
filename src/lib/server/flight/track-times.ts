import { format } from 'date-fns';

import { flightDuration } from './flight-duration';

import {
  type FillReport,
  sameMinute,
  TRACK_FILL_FIELDS,
  type TrackFillField,
} from '#lib/api/v1/fill-report.ts';
import { getFlightPrimitive } from '#lib/db/queries.ts';
import type { CreateFlight, DatabaseConnection } from '#lib/db/types.ts';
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
  overwrite: readonly TrackFillField[] = [],
  fields: readonly TrackFillField[] = TRACK_FILL_FIELDS,
): TrackTimesPlan => {
  const detected = resolveStoredTrackEventTimes(track, flight);
  const departureDay =
    detected.departure.at && format(detected.departure.at, 'yyyy-MM-dd');
  const movesDay =
    !!departureDay && !!flight.date && departureDay !== flight.date;
  const needsConfirming =
    movesDay && !flight.departure && !overwrite.includes('departure');
  const { report, writes } = planFill(
    fields.map((field) => {
      const { at, reason } =
        field === 'departure' && needsConfirming
          ? { at: null, reason: 'other-date' }
          : detected[field];
      return {
        field,
        kind: 'time' as const,
        current: flight[field],
        proposed: at && new Date(at).toISOString(),
        skipReason: reason ?? undefined,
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
  if (needsConfirming && report.departure)
    report.departure.proposed = new Date(detected.departure.at!).toISOString();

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
 * A lookup's report without the conflicts about times that came from the
 * flight's own track, which the flight form doesn't ask about either. They are
 * `skipped` with reason `from-track`, and can still be overwritten.
 */
export const withoutTrackConflicts = <R extends FillReport<TrackFillField>>(
  report: R,
  track: FlightTrackPayload,
  flight: StoredEventFlight,
): R => {
  const detected = resolveStoredTrackEventTimes(track, flight);
  const settled = { ...report };
  for (const field of TRACK_FILL_FIELDS) {
    const entry = report[field];
    const { at } = detected[field];
    if (entry?.action !== 'kept' || !entry.current || !at) continue;
    if (!sameMinute(entry.current, new Date(at).toISOString())) continue;
    settled[field] = { ...entry, action: 'skipped', reason: 'from-track' };
  }
  return settled;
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
    ? { ...values, ...planTrackTimes(values.track, values, [], fields).values }
    : values;

/**
 * Fills an existing flight's empty times in `fields` from a track, leaving a
 * side alone when `sent` has a time for it, and replaces the stored times
 * listed in `overwrite`. Returns what it did with each time.
 */
export const fillFlightTimesFromTrack = async (
  trx: DatabaseConnection,
  flightId: number,
  track: FlightTrackPayload,
  sent: RunwayTimes = {},
  overwrite: readonly TrackFillField[] = [],
  fields?: readonly TrackFillField[],
): Promise<FillReport<TrackFillField>> => {
  const flight = await getFlightPrimitive(trx, flightId);
  if (!flight) return {};
  const { values, report } = planTrackTimes(
    track,
    {
      ...flight,
      takeoffActual: flight.takeoffActual ?? sent.takeoffActual ?? null,
      landingActual: flight.landingActual ?? sent.landingActual ?? null,
    },
    overwrite,
    fields,
  );
  let duration = values.duration;
  for (const column of TRACK_FILL_FIELDS) {
    const value = values[column];
    const entry = report[column];
    if (!value || !entry) continue;
    let query = trx
      .updateTable('flight')
      .set({
        [column]: value,
        ...(column === 'departure' && values.date ? { date: values.date } : {}),
      })
      .where('id', '=', flightId);
    // The null check keeps a value written after the flight was read.
    if (entry.action === 'filled') query = query.where(column, 'is', null);
    const result = await query.executeTakeFirst();
    if (result.numUpdatedRows === 0n) {
      report[column] = { ...entry, action: 'kept' };
      // It was worked out from a time that wasn't written.
      if (column === 'departure' || column === 'arrival') duration = undefined;
    }
  }
  if (duration !== undefined) {
    await trx
      .updateTable('flight')
      .set({ duration })
      .where('id', '=', flightId)
      .execute();
  }
  return report;
};
