import { batchFlights, type IndexedFlight } from '../model';

import type { ImportOutcome } from '#lib/server/flight/plan-import.ts';

/** What the server would do with a flight, or why it refuses it. */
export type FlightCheck = {
  outcome: ImportOutcome | 'refused';
  problem?: string;
};

const CHECK_SIZE = 500;
/** Smaller requests than this don't fail because of their size. */
const SMALLEST_SIZE = 50;

/*
 * A flight with only what the server looks at. A track can be megabytes, and a
 * file names the same airports and airlines over and over.
 */
const slim = ({ flight }: IndexedFlight) => {
  const { from, to, airline, aircraft, track, ...rest } = flight;
  return {
    ...rest,
    from: from && { id: from.id, tz: from.tz },
    to: to && { id: to.id, tz: to.tz },
    airline: airline && { id: airline.id },
    aircraft: aircraft && { id: aircraft.id },
    hasTrack: !!track,
  };
};
type CheckedFlight = ReturnType<typeof slim>;

/*
 * Asks the server about the flights in parts, as it will get them from an
 * import. A part that is too large for the server is halved.
 */
export const checkFlights = async (
  flights: IndexedFlight[],
  send: (flights: CheckedFlight[]) => Promise<FlightCheck[]>,
  size = CHECK_SIZE,
): Promise<Map<number, FlightCheck>> => {
  const checks = new Map<number, FlightCheck>();
  for (const batch of batchFlights(flights, size)) {
    try {
      const answers = await send(batch.map(slim));
      for (const [at, { index }] of batch.entries())
        checks.set(index, answers[at]!);
    } catch (error) {
      if (size <= SMALLEST_SIZE) throw error;
      for (const [index, check] of await checkFlights(batch, send, size / 2))
        checks.set(index, check);
    }
  }
  return checks;
};
