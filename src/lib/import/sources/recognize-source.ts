import type { AppSource, SourceValue } from './sources';

import { readTable } from '#lib/import/csv/read-table.ts';
import { parseCsvLine, sanitizeHeader } from '#lib/utils/csv.ts';

/** Columns that only one app has, named as its importer reads them. */
const APP_COLUMNS: [AppSource, string[]][] = [
  ['flighty', ['gate_departure_scheduled', 'take_off_actual', 'diverted_to']],
  ['byair', ['byair_flight_id', 'departure_airport_code']],
  ['openflights', ['from_oid', 'to_oid', 'plane_oid']],
  ['jetlovers', ['flightnum', 'aircraft_reg', 'seat_type']],
  ['logmytrip', ['operated_as', 'marketed_as', 'departure_airport']],
  ['jetlog', ['origin', 'destination', 'ticket_class', 'airplane']],
  ['fr24', ['dep_time', 'arr_time', 'flight_class', 'flight_reason']],
];
/** Flightradar24 writes airports as `Copenhagen / Kastrup (CPH/EKCH)`. */
const FR24_AIRPORT = /\([A-Z0-9]{3}\/[A-Z]{4}\)/i;
/** AirTrail's own CSV export, which names airports without their codes. */
const AIRTRAIL_COLUMNS = ['datePrecision', 'distanceKm', 'seatClass'];

/** Zip files that hold a spreadsheet, and the older format of Excel. */
const isOfficeFile = (content: string) =>
  content.startsWith('ÐÏ\u0011à') ||
  (content.startsWith('PK') &&
    ['xl/', 'Index/', 'opendocument.spreadsheet'].some((name) =>
      content.includes(name),
    ));

const fromJson = (content: string): AppSource | null => {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if ('flights' in data && 'users' in data) return 'airtrail';
  if ('SegmentListResponses' in data) return 'milesandmore';
  if ('content' in data && Array.isArray(data.content)) {
    const [trip] = data.content as unknown[];
    if (trip && typeof trip === 'object' && 'departure' in trip)
      return 'meta' in trip ? 'milesandmore' : null;
  }
  return null;
};

export type Recognized =
  | { source: SourceValue }
  /** No flights, and the source whose export steps show what to do instead. */
  | { source: null; problem: string; help?: SourceValue };

/*
 * Which source a file is from, by what is in it and never by its name. A table
 * that no app writes is someone's own spreadsheet.
 */
export const recognizeSource = (content: string): Recognized => {
  const text = content.replace(/^\uFEFF/, '').trimStart();
  const unknown: Recognized = {
    source: null,
    problem: "AirTrail can't find flights in this file",
  };
  if (isOfficeFile(text))
    return {
      source: null,
      problem: 'Save it as CSV first, then choose it again',
      help: 'csv',
    };
  if (text.startsWith('PK')) return unknown;
  if (/^[{[]/.test(text)) {
    const source = fromJson(text);
    return source ? { source } : unknown;
  }
  if (text.startsWith('BEGIN:VCALENDAR')) return { source: 'tripit' };
  if (/^Ownership\.\w+;/m.test(text)) return { source: 'aita' };

  const header = parseCsvLine(/^.*/.exec(text)![0]);
  if (AIRTRAIL_COLUMNS.every((name) => header.includes(name)))
    return {
      source: null,
      problem: "AirTrail can't read its own CSV export. Use the .json one",
      help: 'airtrail',
    };

  const names = new Set(header.map(sanitizeHeader));
  const app = APP_COLUMNS.find(([, columns]) =>
    columns.every((column) => names.has(column)),
  )?.[0];
  // The names of its columns are plain enough for an own spreadsheet.
  if (app && (app !== 'fr24' || FR24_AIRPORT.test(text)))
    return { source: app };
  const table = readTable(content);
  return table.names.length > 2 && table.rows.length
    ? { source: 'csv' }
    : unknown;
};
