import type { Flight } from '#lib/db/types.ts';

const HOUR = 60 * 60 * 1000;

const flightNumber = (f: Flight) =>
  f.flightNumber?.replace(/\s/g, '').toUpperCase() || null;

/** What was recorded about a flight, without the ids that tell copies apart. */
const recordedValues = ({
  id: _id,
  sortKey: _sortKey,
  passengers,
  ...flight
}: Flight) => [
  ...Object.values(flight),
  ...passengers.flatMap((p) => [
    p.userId ?? p.guestName,
    p.seat,
    p.seatNumber,
    p.seatClass,
    p.flightReason,
  ]),
];

/**
 * Whether two flights of one person are the same flight. The same number or
 * about the same departure time says they are; a different one says they
 * aren't. Without either, only the date and route are left to go by, which is
 * enough for an exact date but not for one known only by its month or year.
 */
const isSameFlight = (a: Flight, b: Flight) => {
  if (!a.from || !a.to || a.from.id !== b.from?.id || a.to.id !== b.to?.id) {
    return false;
  }
  if (a.date !== b.date || a.datePrecision !== b.datePrecision) return false;
  if (a.datePrecision !== 'day') {
    return (
      JSON.stringify(recordedValues(a)) === JSON.stringify(recordedValues(b))
    );
  }

  const [numberA, numberB] = [flightNumber(a), flightNumber(b)];
  const sameNumber = numberA && numberB ? numberA === numberB : null;
  const sameTime =
    a.departure && b.departure
      ? Math.abs(Date.parse(a.departure) - Date.parse(b.departure)) < HOUR
      : null;
  if (sameNumber || sameTime) return true;
  return sameNumber === null && sameTime === null;
};

/**
 * The flights that repeat another flight in the list. Of each set of copies,
 * the one with a track or the most details is left out, so that it's kept.
 */
export const findDuplicateFlights = (flights: readonly Flight[]): Flight[] => {
  const details = (f: Flight) =>
    recordedValues(f).filter((value) => value !== null && value !== '').length;
  const fullestFirst = flights.toSorted(
    (a, b) =>
      Number(b.trackDistance !== null) - Number(a.trackDistance !== null) ||
      details(b) - details(a) ||
      a.id - b.id,
  );

  const kept: Flight[] = [];
  const duplicates = new Set<Flight>();
  for (const flight of fullestFirst) {
    if (kept.some((other) => isSameFlight(flight, other))) {
      duplicates.add(flight);
    } else {
      kept.push(flight);
    }
  }
  return flights.filter((flight) => duplicates.has(flight));
};
