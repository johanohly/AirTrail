import type { CreateFlight, Flight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { hasPermission } from '#lib/server/authorization/authorize.ts';

export type FlightImportMode = 'personal' | 'restore';

export type MissingFlightReferenceUpdate = {
  airlineId?: number;
  aircraftId?: number;
};

export const getMissingFlightReferenceUpdate = (
  existing: Pick<Flight, 'airline' | 'aircraft'>,
  incoming: Pick<CreateFlight, 'airline' | 'aircraft'>,
): MissingFlightReferenceUpdate | null => {
  const update: MissingFlightReferenceUpdate = {};

  if (!existing.airline && incoming.airline?.id != null) {
    update.airlineId = incoming.airline.id;
  }
  if (!existing.aircraft && incoming.aircraft?.id != null) {
    update.aircraftId = incoming.aircraft.id;
  }

  return Object.keys(update).length ? update : null;
};

type FlightImportPassenger = Pick<
  CreateFlight['passengers'][number],
  'userId' | 'guestName' | 'seat' | 'seatNumber' | 'seatClass'
>;

/** A flight holds each user and each guest name once. */
export const passengerKey = ({
  userId,
  guestName,
}: {
  userId?: string | null;
  guestName?: string | null;
}) => (userId ? `user:${userId}` : `guest:${guestName}`);

export const getMissingImportPassengers = <
  Passenger extends FlightImportPassenger,
>(
  existingPassengers: readonly FlightImportPassenger[],
  incomingPassengers: readonly Passenger[],
): Passenger[] => {
  const seen = new Set(existingPassengers.map(passengerKey));
  return incomingPassengers.filter((passenger) => {
    const key = passengerKey(passenger);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// The same moment is stored as `...00Z` or `...00.000+00:00` depending on what
// wrote it.
const instant = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? (value ?? '') : time;
};

// Saving a flight known only by its month or year in the form stores its first
// day as the departure, where an import leaves it empty.
const departure = (f: CreateFlight | Flight) =>
  (f.datePrecision ?? 'day') === 'day' ? instant(f.departure) : '';

const signature = (f: CreateFlight | Flight) =>
  [
    f.date ?? '',
    f.datePrecision ?? 'day',
    f.from?.id ?? '',
    f.to?.id ?? '',
    f.flightNumber ?? '',
    f.aircraftReg ?? '',
    departure(f),
    instant(f.arrival),
  ].join('|');

const passengerNames = (f: CreateFlight | Flight) =>
  f.passengers.map(passengerKey);

// An exact order: a locale comparison calls some different names equal.
const byText = (a: string, b: string) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/**
 * Drops rows that repeat an earlier row of the file. A flight number or a
 * departure time on an exact date says which flight it was. Without either, two
 * rows that look alike can be two flights, so both stay.
 */
export const dropRepeatedFlights = <F extends CreateFlight>(flights: F[]) => {
  const seen = new Set<string>();
  return flights.filter((f) => {
    const exactDate = (f.datePrecision ?? 'day') === 'day';
    if (!exactDate || (!f.flightNumber && !f.departure)) return true;
    const key = [signature(f), ...passengerNames(f).sort(byText)].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Pairs imported flights with the stored flights they duplicate. Nobody takes
 * the same flight twice, so a stored flight only stands in for one imported
 * flight per passenger. That keeps look-alikes in the file, such as two trips
 * known only by their year, as separate flights.
 */
export const matchImportedFlights = <Stored extends Flight>(
  incoming: readonly CreateFlight[],
  stored: readonly Stored[],
): Map<CreateFlight, Stored> => {
  const candidates = Map.groupBy(stored, signature);
  const taken = new Map<Stored, Set<string>>();
  const matches = new Map<CreateFlight, Stored>();

  const sharePassenger = (a: CreateFlight, b: Stored) =>
    passengerNames(a).some((name) => passengerNames(b).includes(name));
  // Closest first, so a look-alike never claims another flight's match.
  const passes = [
    (a: CreateFlight, b: Stored) =>
      sharePassenger(a, b) && (a.note ?? '') === (b.note ?? ''),
    sharePassenger,
    () => true,
  ];

  for (const isMatch of passes) {
    for (const flight of incoming) {
      if (matches.has(flight)) continue;
      const names = passengerNames(flight);
      const match = candidates
        .get(signature(flight))
        ?.find(
          (candidate) =>
            isMatch(flight, candidate) &&
            !names.some((name) => taken.get(candidate)?.has(name)),
        );
      if (!match) continue;
      matches.set(flight, match);
      taken.set(match, new Set([...(taken.get(match) ?? []), ...names]));
    }
  }

  return matches;
};

/** What keeps a flight out of a personal import, after "Flight 3". */
export const personalImportProblem = (
  { passengers }: CreateFlight,
  importerId: string,
): string | null => {
  if (passengers.some(({ userId }) => userId != null && userId !== importerId))
    return 'assigns another user as a passenger';
  if (!passengers.some(({ userId }) => userId === importerId))
    return 'must include the importing user';
  return null;
};

/** Why someone can't import this way at all, whatever the flights. */
export const importModeProblem = (
  authorization: AuthorizationContext,
  mode: FlightImportMode,
): string | null => {
  if (mode === 'restore')
    return hasPermission(authorization, 'flight.import.any')
      ? null
      : 'You cannot restore flights for other users';
  return hasPermission(authorization, 'flight.import.own')
    ? null
    : 'You cannot import flights';
};

export const validateFlightImportPermissions = (
  authorization: AuthorizationContext,
  flights: CreateFlight[],
  mode: FlightImportMode,
): string | null => {
  const modeProblem = importModeProblem(authorization, mode);
  if (modeProblem || mode === 'restore') return modeProblem;

  for (const [index, flight] of flights.entries()) {
    const problem = personalImportProblem(flight, authorization.userId);
    if (problem) return `Flight ${index + 1} ${problem}`;
  }
  return null;
};
