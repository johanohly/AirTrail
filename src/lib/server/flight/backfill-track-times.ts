import {
  fillFlightTimesFromTrack,
  planTrackTimes,
  type TrackTimeSkipReason,
} from './track-times';

import { db } from '#lib/db/index.ts';
import { listFlightBaseQuery } from '#lib/db/queries.ts';
import type { Flight } from '#lib/db/types.ts';
import { fillWrote, RUNWAY_FILL_FIELDS } from '#lib/api/v1/fill-report.ts';
import {
  flightTrackPayloadSchema,
  type FlightTrackPayload,
} from '#lib/track/schema.ts';

/** Tracks loaded at once; each can hold up to 100,000 points. */
const TRACK_BATCH_SIZE = 10;

export type TrackTimeFillReason = TrackTimeSkipReason | 'invalid-track';

export type TrackTimeFillSide = {
  /** The stored value, which is never overwritten. */
  current: string | null;
  detected: string | null;
  fill: boolean;
  reason: TrackTimeFillReason | null;
};

export type TrackTimeFill = {
  flight: Flight;
  takeoff: TrackTimeFillSide;
  landing: TrackTimeFillSide;
};

/** Flights whose track could fill something; the rest skip loading it. */
const canUseTrack = (flight: Flight) =>
  flight.datePrecision === 'day' && Boolean(flight.from?.tz || flight.to?.tz);

/*
 * Calls `visit` with each of the user's flights that has a saved track and an
 * empty takeoff or landing time, newest first. Tracks stay on the server and
 * are loaded a few at a time, so a large account never holds them all.
 */
const forEachTrackedFlight = async (
  userId: string,
  flightIds: number[] | null,
  visit: (flight: Flight, track: FlightTrackPayload | null) => Promise<void>,
) => {
  if (flightIds?.length === 0) return;
  let query = listFlightBaseQuery(db, userId)
    .where((eb) =>
      eb.or([
        eb('flight.takeoffActual', 'is', null),
        eb('flight.landingActual', 'is', null),
      ]),
    )
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('flightTrack')
          .select('flightTrack.flightId')
          .whereRef('flightTrack.flightId', '=', 'flight.id'),
      ),
    )
    .orderBy('flight.date', 'desc')
    .orderBy('flight.id', 'desc');
  if (flightIds) query = query.where('flight.id', 'in', flightIds);
  const flights = await query.execute();

  for (let i = 0; i < flights.length; i += TRACK_BATCH_SIZE) {
    const batch = flights.slice(i, i + TRACK_BATCH_SIZE);
    const ids = batch.filter(canUseTrack).map((flight) => flight.id);
    const rows = ids.length
      ? await db
          .selectFrom('flightTrack')
          .select(['flightId', 'track'])
          .where('flightId', 'in', ids)
          .execute()
      : [];
    const tracks = new Map(rows.map((row) => [row.flightId, row.track]));
    for (const flight of batch) {
      const parsed = flightTrackPayloadSchema.safeParse(tracks.get(flight.id));
      await visit(flight, parsed.success ? parsed.data : null);
    }
  }
};

const planFlight = (
  flight: Flight,
  track: FlightTrackPayload | null,
): TrackTimeFill => {
  const report = track
    ? planTrackTimes(track, flight, { fields: RUNWAY_FILL_FIELDS }).report
    : null;
  const skipped: TrackTimeFillReason | null =
    flight.datePrecision !== 'day'
      ? 'inexact-date'
      : !canUseTrack(flight)
        ? 'no-airport'
        : null;
  const side = (key: 'takeoffActual' | 'landingActual'): TrackTimeFillSide => {
    const entry = report?.[key];
    let reason: TrackTimeFillReason | null = skipped;
    if (!reason && !entry) reason = 'invalid-track';
    else if (!reason && entry?.action === 'skipped')
      reason = entry.reason as TrackTimeSkipReason;
    return {
      current: flight[key],
      detected: entry?.proposed ?? null,
      fill: entry?.action === 'filled',
      reason,
    };
  };
  return {
    flight,
    takeoff: side('takeoffActual'),
    landing: side('landingActual'),
  };
};

export const planTrackTimeFills = async (userId: string) => {
  const plans: TrackTimeFill[] = [];
  await forEachTrackedFlight(userId, null, async (flight, track) => {
    plans.push(planFlight(flight, track));
  });
  return plans;
};

/**
 * Fill the selected flights' empty takeoff and landing times from their
 * tracks. Times are detected again here rather than taken from the client,
 * and a value set in the meantime is kept.
 */
export const fillTrackTimes = async (userId: string, flightIds: number[]) => {
  let filled = 0;
  await forEachTrackedFlight(userId, flightIds, async (flight, track) => {
    if (!track) return;
    const report = await db.transaction().execute((trx) =>
      fillFlightTimesFromTrack(trx, flight.id, track, {
        fields: RUNWAY_FILL_FIELDS,
      }),
    );
    if (fillWrote(report)) filled++;
  });
  return { filled };
};
