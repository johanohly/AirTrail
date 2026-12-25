import {
  type FillReport,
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

/** Why a track gave no value for a side. */
export type TrackTimeSkipReason =
  | TrackEventSkipReason
  /** Writing it would put the landing before the takeoff. */
  | 'order';

export type TrackTimesPlan = {
  /** The times to write, as UTC ISO strings. */
  values: RunwayTimes;
  report: FillReport<TrackFillField>;
};

/*
 * What a track does to a flight's takeoff and landing times. Empty ones are
 * filled, and stored ones are replaced only when listed in `overwrite`.
 * Nothing is written when it would put the landing before the takeoff.
 */
export const planTrackTimes = (
  track: FlightTrackPayload,
  flight: StoredEventFlight,
  overwrite: readonly TrackFillField[] = [],
): TrackTimesPlan => {
  const detected = resolveStoredTrackEventTimes(track, flight);
  const { report, writes } = planFill(
    TRACK_FILL_FIELDS.map((field) => {
      const event = detected[field];
      return {
        field,
        kind: 'time' as const,
        current: flight[field],
        proposed: event.at && new Date(event.at).toISOString(),
        skipReason: event.reason ?? undefined,
      };
    }),
    { overwrite, ordered: [['takeoffActual', 'landingActual']] },
  );
  const values: RunwayTimes = {};
  for (const field of writes) values[field] = report[field]!.proposed!;
  return { values, report };
};

/*
 * The takeoff and landing times a track fills on a flight: only the empty
 * ones, as UTC ISO strings, and neither when it would put the landing before
 * the takeoff.
 */
export const trackTimesToFill = (
  track: FlightTrackPayload,
  flight: StoredEventFlight,
): RunwayTimes => planTrackTimes(track, flight).values;

/*
 * Fills empty takeoff and landing times from the track being written, as the
 * upload dialog does. For API, MCP and import writes only: the web form runs
 * the detection itself, and a time the user cleared there must stay cleared.
 */
export const withTrackEventTimes = (values: CreateFlight): CreateFlight =>
  values.track
    ? { ...values, ...trackTimesToFill(values.track, values) }
    : values;

/**
 * Fills an existing flight's empty takeoff and landing times from a track,
 * leaving a side alone when `sent` has a time for it, and replaces the stored
 * times listed in `overwrite`. Returns what it did with each side.
 */
export const fillFlightTimesFromTrackWithConnection = async (
  trx: DatabaseConnection,
  flightId: number,
  track: FlightTrackPayload,
  sent: RunwayTimes = {},
  overwrite: readonly TrackFillField[] = [],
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
  );
  for (const column of TRACK_FILL_FIELDS) {
    const value = values[column];
    const entry = report[column];
    if (!value || !entry) continue;
    let query = trx
      .updateTable('flight')
      .set({ [column]: value })
      .where('id', '=', flightId);
    // The null check keeps a value written after the flight was read.
    if (entry.action === 'filled') query = query.where(column, 'is', null);
    const result = await query.executeTakeFirst();
    if (result.numUpdatedRows === 0n) {
      report[column] = { ...entry, action: 'kept' };
    }
  }
  return report;
};
