import { columnFormats, dateOrders, type ColumnFormat } from './column-formats';
import {
  flightColumn,
  TIME_COLUMNS,
  type FlightColumnId,
  type TimeColumnId,
} from './flight-columns';
import { findReferences, splitRoute, type References } from './find-references';
import {
  customTarget,
  isDatedTime,
  type ColumnTarget,
  type CsvColumn,
} from './match-columns';
import {
  durationProblem,
  readCustomValue,
  type CustomField,
} from './read-custom-values';
import type { CsvRow, CsvTable } from './read-table';
import { readFlightDate, readTimeCell, readTimes } from './read-times';
import { quoted, readDate, readDuration, type DateOrder } from './read-values';
import {
  columnOptions,
  readOptionValue,
  type OptionChoices,
  type OptionColumnId,
} from './value-options';

import { airlineCodeOf } from '../airline-mapping';
import { createFlightCollector } from '../flight-collector';
import type { ImportMappings, ProcessResult, RowProblem } from '../model';

import type { FlightPassenger } from '#lib/db/types.ts';
import {
  AIRPORT_DETAIL_NAMES,
  FLIGHT_TIME_NAMES,
  mapNames,
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';
import { estimateFlightDuration } from '#lib/utils/datetime/duration.ts';
import { distanceBetween } from '#lib/utils/distance.ts';

/** What the user answered about the values of the file. */
export type CsvAnswers = {
  /** The order of dates that the file leaves open. */
  order: DateOrder | null;
  timesIn: 'local' | 'utc';
  durationUnit: 'hours' | 'minutes';
  /** The options chosen for values that aren't one, by column target. */
  choices: Record<string, OptionChoices>;
};

/** A CSV file with everything that says how to read it. */
export type CsvInput = {
  table: CsvTable;
  columns: CsvColumn[];
  fields: readonly CustomField[];
  answers: CsvAnswers;
  ownReasons: readonly string[];
};

/** The row of a flight, and what the file calls its airports and aircraft. */
type FlightRow = {
  row: number;
  from: string;
  to: string;
  airline: string | null;
  aircraft: string | null;
};
export type CsvFlights = ProcessResult & {
  rowProblems: RowProblem[];
  flightRows: FlightRow[];
};

type FormattedColumn = CsvColumn & { format: ColumnFormat };
type Cell = { name: string; text: string; format: ColumnFormat };

/** The columns of a file by what they mean, and the cells in them. */
const columnReader = ({ table, columns, fields, answers }: CsvInput) => {
  const { orders } = dateOrders(columns, fields, answers.order);
  const formats = columnFormats(columns, table.separator, orders);
  const formatted = columns.map((column): FormattedColumn => ({
    ...column,
    format: formats.get(column.index)!,
  }));
  const byTarget = new Map(formatted.map((column) => [column.target, column]));

  const cellIn = (
    { cells }: CsvRow,
    column: FormattedColumn | undefined,
  ): Cell | null => {
    const text = column && cells[column.index];
    return text ? { name: column.name, text, format: column.format } : null;
  };
  const cell = (row: CsvRow, target: ColumnTarget) =>
    cellIn(row, byTarget.get(target));

  const datedTimes = formatted.filter(isDatedTime);
  const notes = formatted.filter(({ target }) => target === 'note');
  return {
    cell,
    valuesOf: (target: ColumnTarget) => byTarget.get(target)?.values ?? [],
    datedTime: (row: CsvRow) =>
      cellIn(
        row,
        datedTimes.find(({ index }) => row.cells[index]),
      ),
    notes: (row: CsvRow) =>
      notes.flatMap((column) => cellIn(row, column) ?? []),
    hasSeveralNotes: notes.length > 1,
    /** What the row calls its airports, in two columns or in one. */
    airports: (row: CsvRow) => {
      const [from, to] = splitRoute(cell(row, 'route')?.text ?? '') ?? [];
      return {
        from: cell(row, 'from')?.text ?? from,
        to: cell(row, 'to')?.text ?? to,
      };
    },
  };
};
type ColumnReader = ReturnType<typeof columnReader>;

/** Names something a row can't keep, without the rest of the row. */
type LeaveOut = (name: string, problem: string) => void;

const readCustomFields = (
  { fields, answers }: CsvInput,
  cellOf: (target: ColumnTarget) => Cell | null,
  references: References,
  leaveOut: LeaveOut,
) => {
  const values: Record<CustomField['entityType'], Record<string, unknown>> = {
    flight: {},
    flight_passenger: {},
  };
  const byType = new Map<string, References[keyof References]>([
    ['airport', references.airports],
    ['airline', references.airlines],
    ['aircraft', references.aircraft],
  ]);
  for (const field of fields) {
    const target = customTarget(field);
    const cell = cellOf(target);
    if (!cell) continue;
    const { value, problems } = readCustomValue(field, cell.text, {
      format: cell.format,
      durationUnit: answers.durationUnit,
      choices: answers.choices[target],
      findEntity: (type, text) => byType.get(type)?.get(text) ?? null,
    });
    for (const problem of problems) leaveOut(cell.name, problem);
    if (value !== null) values[field.entityType][field.key] = value;
  }
  return values;
};

/** An object for spreading that leaves the key out when there are no values. */
const customFieldsIn = (customFields: Record<string, unknown>) =>
  Object.keys(customFields).length ? { customFields } : {};

/** Why a whole row can't become a flight. */
class UnreadableRow extends Error {}

/** What a row calls its two airports. */
const readAirportNames = (
  reader: ColumnReader,
  row: CsvRow,
  hasDate: boolean,
) => {
  const { from, to } = reader.airports(row);
  if (from && to) return { from, to };
  if (from) throw new UnreadableRow('No arrival airport.');
  if (to) throw new UnreadableRow('No departure airport.');
  const route = reader.cell(row, 'route');
  if (route)
    throw new UnreadableRow(`${quoted(route.text)} isn't two airports.`);
  throw new UnreadableRow(
    hasDate
      ? 'No departure or arrival airport.'
      : 'No departure or arrival airport. It looks like a row with totals.',
  );
};

/** The note of a row, with the names of the columns if there are several. */
const readNote = (reader: ColumnReader, row: CsvRow, leaveOut: LeaveOut) => {
  let note = '';
  for (const { name, text } of reader.notes(row)) {
    const part = reader.hasSeveralNotes ? `${name}: ${text}` : text;
    const longer = note ? `${note}\n${part}` : part;
    if (longer.length <= MAX_NOTE_LENGTH) note = longer;
    else
      leaveOut(
        name,
        `the note would be longer than ${MAX_NOTE_LENGTH} characters`,
      );
  }
  return note || null;
};

const readRow = (
  input: CsvInput,
  reader: ColumnReader,
  references: References,
  row: CsvRow,
  leaveOut: LeaveOut,
) => {
  const { table, answers, ownReasons } = input;
  const cellOf = (target: ColumnTarget) => reader.cell(row, target);
  const textOf = (id: FlightColumnId) => cellOf(id)?.text ?? null;
  const shortText = (id: FlightColumnId, max = MAX_FLIGHT_TEXT_LENGTH) => {
    const cell = cellOf(id);
    if (!cell || cell.text.length <= max) return cell?.text ?? null;
    leaveOut(
      cell.name,
      `${quoted(cell.text)} is longer than ${max} characters`,
    );
    return null;
  };
  const option = (id: OptionColumnId) => {
    const cell = cellOf(id);
    if (!cell) return null;
    const { value, problem } = readOptionValue(
      cell.text,
      columnOptions(id, ownReasons),
      answers.choices[id],
    );
    if (problem) leaveOut(cell.name, problem);
    return value;
  };

  if (row.shifted)
    throw new UnreadableRow(
      `It has more values than there are columns. Put text that contains “${table.separator}” in quotes.`,
    );
  const dateCell = cellOf('date');
  const timeCell = reader.datedTime(row);
  const day = readFlightDate({
    date: dateCell && { ...dateCell, order: dateCell.format.order },
    day: textOf('day'),
    month: textOf('month'),
    year: textOf('year'),
    time: timeCell && { ...timeCell, order: timeCell.format.order },
  });
  const names = readAirportNames(reader, row, 'date' in day);
  if ('problem' in day) throw new UnreadableRow(day.problem);

  const from = references.airports.get(names.from) ?? null;
  const to = references.airports.get(names.to) ?? null;

  const timeCells: Parameters<typeof readTimes>[0]['cells'] = {};
  for (const id of Object.keys(TIME_COLUMNS) as TimeColumnId[]) {
    const cell = cellOf(id);
    if (!cell) continue;
    const time = readTimeCell(cell.text, cell.format.order);
    if (time) timeCells[id] = time;
    else leaveOut(cell.name, `${quoted(cell.text)} isn't a time`);
  }
  const arrivalDateCell = cellOf('arrivalDate');
  const arrivalDate =
    arrivalDateCell &&
    readDate(arrivalDateCell.text, arrivalDateCell.format.order);
  if (arrivalDateCell && !arrivalDate)
    leaveOut(
      arrivalDateCell.name,
      `${quoted(arrivalDateCell.text)} isn't a date`,
    );
  const { date, times, problems } = readTimes({
    date: day.date,
    hasDateColumn: dateCell !== null || textOf('day') !== null,
    arrivalDate: arrivalDate?.date ?? null,
    cells: timeCells,
    isUtc: answers.timesIn === 'utc',
    fromTz: from?.tz ?? 'UTC',
    toTz: to?.tz ?? 'UTC',
  });
  for (const { id, reason } of problems)
    leaveOut(
      cellOf(id)?.name ?? flightColumn(id).label,
      `${quoted(textOf(id) ?? '')} ${reason}`,
    );

  const readFlightDuration = () => {
    if (times.departure !== null && times.arrival !== null)
      return Math.round((times.arrival - times.departure) / 60_000) * 60;
    const cell = cellOf('duration');
    if (cell) {
      const minutes = readDuration(cell.text, cell.format);
      if (typeof minutes === 'number') return minutes * 60;
      leaveOut(cell.name, durationProblem(cell.text, minutes));
    }
    // Nothing says how long a round trip took.
    if (!from || !to || from.id === to.id) return null;
    return estimateFlightDuration(
      distanceBetween([from.lon, from.lat], [to.lon, to.lat]) / 1000,
    );
  };

  const flightNumber = shortText('flightNumber');
  const airline = textOf('airline') ?? airlineCodeOf(flightNumber);
  const aircraft = textOf('aircraft');
  const custom = readCustomFields(input, cellOf, references, leaveOut);
  return {
    flightRow: {
      row: row.row,
      from: names.from,
      to: names.to,
      airline,
      aircraft,
    } satisfies FlightRow,
    flight: {
      date,
      from,
      to,
      ...mapNames(FLIGHT_TIME_NAMES, (name) =>
        times[name] === null ? null : new Date(times[name]),
      ),
      ...mapNames(AIRPORT_DETAIL_NAMES, (name) => shortText(name)),
      duration: readFlightDuration(),
      flightNumber,
      airline: references.airlines.get(airline ?? '') ?? null,
      aircraft: references.aircraft.get(aircraft ?? '') ?? null,
      aircraftReg: shortText('aircraftReg'),
      note: readNote(reader, row, leaveOut),
      ...customFieldsIn(custom.flight),
      passenger: {
        seat: option('seat') as FlightPassenger['seat'],
        seatNumber: shortText('seatNumber', MAX_SEAT_NUMBER_LENGTH),
        seatClass: option('seatClass') as FlightPassenger['seatClass'],
        flightReason: option('flightReason'),
        ...customFieldsIn(custom.flight_passenger),
      },
    },
  };
};

/** The flights of a CSV file, and every row and value that can't be read. */
export const readFlights = async (
  input: CsvInput,
  mappings: Partial<ImportMappings> = {},
): Promise<CsvFlights> => {
  const { table, fields } = input;
  const reader = columnReader(input);
  const entityTexts = (type: CustomField['fieldType']) =>
    fields
      .filter(({ fieldType }) => fieldType === type)
      .flatMap((field) => reader.valuesOf(customTarget(field)));
  const references = await findReferences(
    {
      airports: [
        ...table.rows.flatMap((row) => {
          const { from, to } = reader.airports(row);
          return [from, to].filter((text) => text !== undefined);
        }),
        ...entityTexts('airport'),
      ],
      airlines: [
        ...reader.valuesOf('airline'),
        ...reader
          .valuesOf('flightNumber')
          .flatMap((text) => airlineCodeOf(text) ?? []),
        ...entityTexts('airline'),
      ],
      aircraft: [...reader.valuesOf('aircraft'), ...entityTexts('aircraft')],
    },
    mappings,
  );

  const collector = createFlightCollector();
  const rowProblems: RowProblem[] = [];
  const flightRows: FlightRow[] = [];
  for (const row of table.rows) {
    try {
      const { flight, flightRow } = readRow(
        input,
        reader,
        references,
        row,
        (name, problem) =>
          rowProblems.push({
            row: row.row,
            message: `${name}: ${problem}. The flight is imported without it.`,
            skipped: false,
          }),
      );
      collector.add(flight, flightRow);
      flightRows.push(flightRow);
    } catch (error) {
      if (!(error instanceof UnreadableRow)) throw error;
      rowProblems.push({
        row: row.row,
        message: error.message,
        skipped: true,
      });
    }
  }
  return { ...collector.result(), rowProblems, flightRows };
};
