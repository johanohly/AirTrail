import type { ImportMappings, ImportUnknowns } from '../model';

import type { CreateFlight } from '#lib/db/types.ts';
import { pluralize } from '#lib/utils/index.ts';

export type UnknownKind = keyof ImportMappings;
export type UnknownCode = {
  kind: UnknownKind;
  code: string;
  /** The places of the flights that use it. */
  flights: number[];
};

/** The codes of one kind that AirTrail doesn't know, most used first. */
export const unknownCodes = (
  unknowns: ImportUnknowns,
  kind: UnknownKind,
): UnknownCode[] =>
  Object.entries(unknowns[kind])
    .filter(([code]) => code)
    .map(([code, flights]) => ({ kind, code, flights }))
    .sort((a, b) => b.flights.length - a.flights.length);

/** "2008", or "2008 to 2012". */
export const yearsOf = (flights: readonly Pick<CreateFlight, 'date'>[]) => {
  const years = flights
    .flatMap(({ date }) => date?.slice(0, 4) ?? [])
    .sort((a, b) => a.localeCompare(b));
  const [first, last] = [years[0], years.at(-1)];
  return first === last ? (first ?? '') : `${first} to ${last}`;
};

/** "4 flights with CPH, 2008", to remember what a code was. */
export const describeFlights = (
  flights: readonly Pick<CreateFlight, 'date' | 'from' | 'to'>[],
) => {
  const count = `${flights.length.toLocaleString()} ${pluralize(flights.length, 'flight')}`;
  const ends = new Set(
    flights.flatMap(({ from, to }) => {
      const end = from ?? to;
      return end ? [end.iata ?? end.icao] : [];
    }),
  );
  const others =
    ends.size > 2 ? `${ends.size} airports` : [...ends].join(' and ');
  return [others ? `${count} with ${others}` : count, yearsOf(flights)]
    .filter(Boolean)
    .join(', ');
};
