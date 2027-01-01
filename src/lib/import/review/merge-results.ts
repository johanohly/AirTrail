import { mergeBackupFields } from '../backup-fields/merge-fields';
import type { BackupFields } from '../backup-fields/model';
import {
  createEmptyImportUnknowns,
  type FlightCodes,
  type ImportUnknowns,
  type ProcessResult,
  type RowProblem,
  type UnknownImportValues,
} from '../model';

import type { CreateFlight } from '#lib/db/types.ts';

export type MergedFlights = {
  flights: CreateFlight[];
  flightCodes: FlightCodes[];
  unknowns: ImportUnknowns;
  /** Which file each flight is from, and its row if the file has those. */
  places: { file: number; row: number | null }[];
  /** What couldn't be read in each file. */
  unread: { rowProblems: RowProblem[]; skippedRows: number }[];
  backupFields: BackupFields;
};

const addUnknowns = (
  into: UnknownImportValues,
  from: UnknownImportValues,
  offset: number,
) => {
  for (const [code, flights] of Object.entries(from)) {
    into[code] ??= [];
    into[code].push(...flights.map((index) => index + offset));
  }
};

/*
 * Several files as one list. The server then also sees when a flight is in two
 * of them, and a code that they share is asked about once.
 */
export const mergeResults = (
  results: readonly ProcessResult[],
): MergedFlights => {
  const unknowns = createEmptyImportUnknowns();
  const fieldsOfFiles: Parameters<typeof mergeBackupFields>[0][number][] = [];
  let offset = 0;
  for (const { flights, unknowns: own, backupFields } of results) {
    fieldsOfFiles.push({ backupFields, offset });
    for (const kind of ['airports', 'airlines', 'aircraft'] as const)
      addUnknowns(unknowns[kind], own[kind], offset);
    offset += flights.length;
  }
  return {
    flights: results.flatMap(({ flights }) => flights),
    flightCodes: results.flatMap(({ flightCodes }) => flightCodes),
    unknowns,
    places: results.flatMap(({ flights, flightRows }, file) =>
      flights.map((_, index) => ({
        file,
        row: flightRows?.[index] ?? null,
      })),
    ),
    unread: results.map(({ rowProblems = [], skippedRows = 0 }) => ({
      rowProblems,
      skippedRows,
    })),
    backupFields: mergeBackupFields(fieldsOfFiles),
  };
};

/** `CPH`, or what the file calls an airport that AirTrail doesn't know. */
export const codeOf = (
  { flights, flightCodes }: Pick<MergedFlights, 'flights' | 'flightCodes'>,
  index: number,
  side: 'from' | 'to',
): string => {
  const airport = flights[index]![side];
  return (
    airport?.iata || airport?.icao || flightCodes[index]?.[side] || 'unknown'
  );
};
