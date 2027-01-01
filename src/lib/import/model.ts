import type { BackupFields, FieldChoices } from './backup-fields/model';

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

/** What a file calls the airports, airline and aircraft of a flight. */
export type FlightCodes = {
  from?: string | null;
  to?: string | null;
  airline?: string | null;
  aircraft?: string | null;
};

export type ProcessResult = {
  flights: CreateFlight[];
  /** The codes of each flight. */
  flightCodes: FlightCodes[];
  unknowns: ImportUnknowns;
  exportedUsers: ExportedImportUser[];
  skippedRows?: number;
  rowProblems?: RowProblem[];
  /** Where each flight is in a spreadsheet, if the source has one. */
  flightRows?: number[];
  /** How the custom fields of a backup fit the ones here. */
  backupFields?: BackupFields;
};

export type PlatformOptions = {
  filterOwner: boolean;
  airlineFromFlightNumber: boolean;
  importMode: 'personal' | 'restore';
  airportMapping?: ImportMappings['airports'];
  airlineMapping?: ImportMappings['airlines'];
  aircraftMapping?: ImportMappings['aircraft'];
  userMapping?: Record<string, string>;
  /** What the user chose for options that a custom field doesn't have. */
  fieldChoices?: FieldChoices;
};

export type IndexedFlight = {
  flight: CreateFlight;
  index: number;
};

export const createEmptyImportMappings = (): ImportMappings => ({
  airports: {},
  airlines: {},
  aircraft: {},
});

// Without a prototype, as a file can name an airport `constructor`.
const noValues = (): UnknownImportValues => Object.create(null);
export const createEmptyImportUnknowns = (): ImportUnknowns => ({
  airports: noValues(),
  airlines: noValues(),
  aircraft: noValues(),
});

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
