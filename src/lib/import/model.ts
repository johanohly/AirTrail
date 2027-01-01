import type { CsvSource } from './csv/read-flights';

import type {
  Aircraft,
  Airline,
  Airport,
  CreateFlight,
} from '#lib/db/types.ts';

export type UnknownImportValues = Record<string, number[]>;

export type ImportMappings = {
  airports: Record<string, Airport>;
  airlines: Record<string, Airline>;
  aircraft: Record<string, Aircraft>;
};

export type ImportUnknowns = {
  airports: UnknownImportValues;
  airlines: UnknownImportValues;
  aircraft: UnknownImportValues;
};

export type ExportedImportUser = {
  id: string;
  username: string;
  displayName: string;
  mappedUserId: string | null;
};

/** Something in a row of a file that couldn't be read. */
export type RowProblem = {
  /** The row number a spreadsheet shows. */
  row: number;
  message: string;
  /** The whole row is left out, rather than only a value. */
  skipped: boolean;
};

export type ProcessResult = {
  flights: CreateFlight[];
  unknowns: ImportUnknowns;
  exportedUsers: ExportedImportUser[];
  skippedRows?: number;
  rowProblems?: RowProblem[];
  /** The spreadsheet row of each flight, where the source knows it. */
  rows?: number[];
};

export type PlatformOptions = {
  filterOwner: boolean;
  airlineFromFlightNumber: boolean;
  importMode: 'personal' | 'restore';
  airportMapping?: ImportMappings['airports'];
  airlineMapping?: ImportMappings['airlines'];
  aircraftMapping?: ImportMappings['aircraft'];
  userMapping?: Record<string, string>;
  /** The file and the chosen matching, for the CSV source. */
  csv?: CsvSource;
};

export type IndexedFlight = {
  flight: CreateFlight;
  index: number;
};

export type PendingFlightOptions = {
  allowUnknownAirlines?: boolean;
  allowUnknownAircraft?: boolean;
};

export const createEmptyImportMappings = (): ImportMappings => ({
  airports: {},
  airlines: {},
  aircraft: {},
});

export const createEmptyImportUnknowns = (): ImportUnknowns => ({
  airports: {},
  airlines: {},
  aircraft: {},
});

export const mergeImportMappings = (
  current: ImportMappings,
  pending: ImportMappings,
): ImportMappings => ({
  airports: { ...current.airports, ...pending.airports },
  airlines: { ...current.airlines, ...pending.airlines },
  aircraft: { ...current.aircraft, ...pending.aircraft },
});
export const getPendingFlights = (
  flights: CreateFlight[],
  unknowns: ImportUnknowns,
  handledIndices: ReadonlySet<number>,
  options: PendingFlightOptions = {},
): IndexedFlight[] => {
  const unknownIndices = new Set([
    ...Object.values(unknowns.airports).flat(),
    ...(options.allowUnknownAirlines
      ? []
      : Object.values(unknowns.airlines).flat()),
    ...(options.allowUnknownAircraft
      ? []
      : Object.values(unknowns.aircraft).flat()),
  ]);

  return flights
    .map((flight, index) => ({ flight, index }))
    .filter(
      ({ index }) => !unknownIndices.has(index) && !handledIndices.has(index),
    );
};

/**
 * Splits flights into batches of about `size`. Flights on the same date and
 * route stay together: the server tells look-alikes in one batch apart, but
 * takes one in a later batch for a duplicate of the flight it just stored.
 */
export const batchFlights = (
  flights: IndexedFlight[],
  size: number,
): IndexedFlight[][] => {
  const groups = new Map<string, IndexedFlight[]>();
  for (const indexed of flights) {
    const { date, from, to } = indexed.flight;
    const key = [date, from?.id, to?.id].join('|');
    const group = groups.get(key);
    if (group) group.push(indexed);
    else groups.set(key, [indexed]);
  }

  const batches: IndexedFlight[][] = [];
  for (const group of groups.values()) {
    const batch = batches.at(-1);
    if (batch && batch.length + group.length <= size) batch.push(...group);
    else batches.push([...group]);
  }
  return batches.map((batch) => batch.sort((a, b) => a.index - b.index));
};

export const getOutstandingUnknowns = (
  unknowns: ImportUnknowns,
  handledIndices: ReadonlySet<number>,
): ImportUnknowns => {
  const filterHandledIndices = (values: UnknownImportValues) => {
    const outstanding: UnknownImportValues = {};
    for (const [code, indices] of Object.entries(values)) {
      const remaining = indices.filter((index) => !handledIndices.has(index));
      if (remaining.length) outstanding[code] = remaining;
    }
    return outstanding;
  };

  return {
    airports: filterHandledIndices(unknowns.airports),
    airlines: filterHandledIndices(unknowns.airlines),
    aircraft: filterHandledIndices(unknowns.aircraft),
  };
};
