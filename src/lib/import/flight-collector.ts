import {
  createEmptyImportUnknowns,
  type ProcessResult,
  type UnknownImportValues,
} from './model';

import { page } from '$app/state';
import type {
  Airport,
  CreateFlight,
  CreateFlightPassenger,
} from '#lib/db/types.ts';
import {
  FLIGHT_TIME_NAMES,
  mapNames,
  pickAirportDetails,
  type AirportDetails,
} from '#lib/flight/fields.ts';

/** What a flight stores for everything its source doesn't know. */
const EMPTY_FLIGHT = {
  datePrecision: 'day',
  duration: null,
  flightNumber: null,
  airline: null,
  aircraft: null,
  aircraftReg: null,
  note: null,
} satisfies Partial<CreateFlight>;

const EMPTY_PASSENGER = {
  guestName: null,
  seat: null,
  seatNumber: null,
  seatClass: null,
  flightReason: null,
} satisfies Partial<CreateFlightPassenger>;

type TimeName = (typeof FLIGHT_TIME_NAMES)[number];

/** A flight as a source gives it. Whatever it leaves out is stored as empty. */
type SourceFlight = Partial<
  Omit<
    CreateFlight,
    TimeName | keyof AirportDetails | 'date' | 'from' | 'to' | 'passengers'
  >
> &
  Partial<AirportDetails> &
  Partial<Record<TimeName, Date | string | null>> & {
    date: string;
    from: Airport | null | undefined;
    to: Airport | null | undefined;
  } & (
    | {
        /** The person importing, when the source has no other passengers. */
        passenger: Partial<CreateFlightPassenger>;
      }
    | { passengers: CreateFlightPassenger[] }
  );

/** What the file calls the airports, airline and aircraft of a flight. */
type SourceCodes = {
  from?: string | null;
  to?: string | null;
  /** Airports that aren't the flight's own but must be known to import it. */
  stops?: readonly string[];
  airline?: string | null;
  aircraft?: string | null;
};

const storedTime = (time: Date | string | null | undefined) =>
  time instanceof Date ? time.toISOString() : (time ?? null);

/*
 * Collects the flights an importer reads from a file. Codes that matched
 * nothing are kept with the flights that use them, for the user to map.
 */
export const createFlightCollector = () => {
  const userId = page.data.user?.id;
  if (!userId) throw new Error('User not found');

  const flights: CreateFlight[] = [];
  const unknowns = createEmptyImportUnknowns();

  const addUnknown = (
    values: UnknownImportValues,
    code: string | null | undefined,
  ) => {
    if (code == null) return;
    const indices = (values[code] ??= []);
    if (indices.at(-1) !== flights.length) indices.push(flights.length);
  };

  return {
    add: (source: SourceFlight, codes: SourceCodes = {}) => {
      if (!source.from) addUnknown(unknowns.airports, codes.from);
      if (!source.to) addUnknown(unknowns.airports, codes.to);
      for (const stop of codes.stops ?? []) addUnknown(unknowns.airports, stop);
      // Only a missing airport holds a flight back, even when the file leaves it
      // blank. A blank airline or aircraft is simply not known.
      if (!source.airline) addUnknown(unknowns.airlines, codes.airline || null);
      if (!source.aircraft)
        addUnknown(unknowns.aircraft, codes.aircraft || null);

      const passengers =
        'passengers' in source
          ? source.passengers
          : [{ ...EMPTY_PASSENGER, userId, ...source.passenger }];
      const { passenger: _passenger, ...flight } = {
        passenger: null,
        ...source,
      };
      flights.push({
        ...EMPTY_FLIGHT,
        ...flight,
        ...mapNames(FLIGHT_TIME_NAMES, (name) => storedTime(source[name])),
        ...pickAirportDetails(source),
        from: source.from ?? null,
        to: source.to ?? null,
        passengers,
      });
    },
    result: ({
      exportedUsers = [],
      skippedRows,
    }: Partial<
      Pick<ProcessResult, 'exportedUsers' | 'skippedRows'>
    > = {}): ProcessResult => ({
      flights,
      unknowns,
      exportedUsers,
      ...(skippedRows === undefined ? {} : { skippedRows }),
    }),
  };
};

/** What the user mapped a code from the file to, or else what `lookup` finds. */
export const findMapped = async <Value>(
  mapping: Record<string, Value> | undefined,
  code: string | null | undefined,
  lookup: (code: string) => Promise<Value | null | undefined>,
): Promise<Value | null> => {
  if (!code) return null;
  // A file can hold any text, also `constructor`.
  const mapped =
    mapping && Object.hasOwn(mapping, code) ? mapping[code] : undefined;
  return mapped ?? (await lookup(code)) ?? null;
};
