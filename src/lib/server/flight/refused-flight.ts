import { passengerKey } from './import-matching';

import type { CreateFlight } from '#lib/db/types.ts';

/** A flight that can't be stored as it is. */
export class RefusedFlightError extends Error {
  constructor(problem: string) {
    super(problem);
    this.name = 'RefusedFlightError';
  }
}

/** The largest number of the database's integer columns. */
const MAX_INTEGER = 2_147_483_647;
const UNSTORABLE = "It has a value that can't be stored";

/** Postgres has no place for this character in a text. */
const hasNul = (value: unknown): boolean => {
  if (typeof value === 'string') return value.includes('\0');
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).some(hasNul)
  );
};

/** What the database would refuse about a new flight, as far as it shows. */
export const newFlightProblem = ({
  track: _track,
  ...flight
}: CreateFlight): string | null => {
  const seen = new Set<string>();
  for (const passenger of flight.passengers) {
    if (!passenger.userId && !passenger.guestName) continue;
    const key = passengerKey(passenger);
    if (seen.has(key))
      return passenger.userId
        ? 'The same person is on it twice'
        : `It has two guests named ${passenger.guestName}`;
    seen.add(key);
  }
  if (Math.abs(flight.duration ?? 0) > MAX_INTEGER)
    return 'Its duration is too long';
  return hasNul(flight) ? UNSTORABLE : null;
};

/**
 * Why the database refused a flight, or null when the error is about something
 * else. Codes that start with 22 are bad values, and with 23 broken rules.
 */
export const databaseRefusal = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === '23505') return 'The same person is on it twice';
  if (code === '23503') return 'Its airport, airline or aircraft is gone';
  return typeof code === 'string' && /^2[23]\w{3}$/.test(code)
    ? UNSTORABLE
    : null;
};
