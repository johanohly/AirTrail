import { parseISO } from 'date-fns';

import { flightDuration } from './flight-duration';

import { db } from '#lib/db/index.ts';
import { listFlightBaseQuery } from '#lib/db/queries.ts';
import type { Flight } from '#lib/db/types.ts';
import { appConfig } from '#lib/server/utils/config.ts';

/** The flight form warns above this too: it is usually a mistyped date. */
const MAX_TIMED_SECONDS = 24 * 3600;

/** The duration a stored flight should have, or null without a sensible one. */
export const storedFlightDuration = ({
  departure,
  arrival,
  from,
  to,
}: Pick<Flight, 'departure' | 'arrival' | 'from' | 'to'>): number | null => {
  const duration = flightDuration({
    from,
    to,
    departure: departure ? parseISO(departure) : null,
    arrival: arrival ? parseISO(arrival) : null,
  });
  if (!departure || !arrival) return duration;
  return duration && duration > 0 && duration <= MAX_TIMED_SECONDS
    ? duration
    : null;
};

/*
 * Fills in durations that the v1 API, MCP and some importers left empty. It
 * runs in the background after startup, once per database: the config records
 * it at the end, so an interrupted run goes on at the next start, while flights
 * it can't work out aren't tried again.
 */
export const backfillDurations = async () => {
  if ((await appConfig.get())?.data.durationsFilled) return;

  const pending = await listFlightBaseQuery(db)
    .where('flight.duration', 'is', null)
    .orderBy('flight.id')
    .execute();
  let filled = 0;

  for (const flight of pending) {
    const duration = storedFlightDuration(flight);
    if (!duration) continue;

    // A flight saved in the meantime has its duration and is left alone.
    const result = await db
      .updateTable('flight')
      .set({ duration })
      .where('id', '=', flight.id)
      .where('duration', 'is', null)
      .executeTakeFirst();
    if (result.numUpdatedRows > 0n) filled++;
  }

  await appConfig.markDurationsFilled();
  if (filled) console.log(`Filled in the duration of ${filled} flights.`);
};
