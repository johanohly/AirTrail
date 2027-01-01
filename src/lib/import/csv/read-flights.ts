import {
  flightColumn,
  TIME_COLUMNS,
  type FlightColumnId,
  type TimeColumnId,
} from './flight-columns';
import {
  findAircraft,
  findAirline,
  findAirport,
  findAll,
} from './find-references';
import {
  customTarget,
  findCustomField,
  isDatedTime,
  type CsvColumn,
} from './match-columns';
import { columnStyles, dateOrders } from './open-questions';
import {
  durationProblem,
  quoted,
  readCustomValue,
  readOptionValue,
  type CustomField,
  type OptionChoices,
} from './read-custom-values';
import type { CsvRow, CsvTable } from './read-table';
import { minutesBetween, readTimeCell, readTimes } from './read-times';
import {
  fullYear,
  readDate,
  readDuration,
  readMonth,
  realDate,
  type DateOrder,
} from './read-values';
import { columnOptions, type OptionColumnId } from './value-options';

import { airlineCodeOf } from '../airline-mapping';
import { createFlightCollector } from '../flight-collector';
import type { ImportMappings, ProcessResult, RowProblem } from '../model';

import type {
  Aircraft,
  Airline,
  Airport,
  FlightPassenger,
} from '#lib/db/types.ts';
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
  clock: 'local' | 'utc';
  durationUnit: 'hours' | 'minutes';
  /** The options chosen for values that aren't one, by column target. */
  choices: Record<string, OptionChoices>;
};

/** A CSV file with everything that says how to read it. */
export type CsvSource = {
  table: CsvTable;
  columns: CsvColumn[];
  fields: readonly CustomField[];
  answers: CsvAnswers;
  ownReasons: readonly string[];
};

export type CsvFlights = ProcessResult & {
  rowProblems: RowProblem[];
  /** The spreadsheet row of each flight. */
  rows: number[];
};

const ROUTE_SEPARATORS = [/\s+[-–—/]\s+|\s*(?:→|>)\s*/, /\s*[-–—/]\s*/, /\s+/];

/** The two airports of `LSZB-LSZS`, or null when it holds more or fewer. */
export const splitRoute = (text: string): [string, string] | null => {
  for (const separator of ROUTE_SEPARATORS) {
    const [from, to, ...more] = text.split(separator).filter(Boolean);
    if (from && to && !more.length) return [from, to];
  }
  return null;
};

/** The flights of a CSV file, and every row and value that can't be read. */
export const readFlights = async (
  { table, columns, fields, answers, ownReasons }: CsvSource,
  mappings: Partial<ImportMappings> = {},
  {
    airlineFromFlightNumber = true,
  }: { airlineFromFlightNumber?: boolean } = {},
): Promise<CsvFlights> => {
  const { orders } = dateOrders(columns, fields, answers.order);
  const styles = columnStyles(columns, table.separator, orders);
  const byTarget = new Map(
    columns.flatMap((column) =>
      column.target ? [[column.target as string, column] as const] : [],
    ),
  );
  const noteColumns = columns.filter(({ target }) => target === 'note');
  const customColumns = fields.flatMap((field) => {
    const column = byTarget.get(customTarget(field));
    return column ? [{ field, column }] : [];
  });
  const timeColumns = columns.flatMap((column) =>
    column.target && column.target in TIME_COLUMNS
      ? [{ id: column.target as TimeColumnId, column }]
      : [],
  );
  const datedTimes = columns.filter(isDatedTime);

  const cellOf = ({ cells }: CsvRow, id: FlightColumnId) => {
    const column = byTarget.get(id);
    return column ? (cells[column.index] ?? '') : '';
  };
  const airportsOf = (row: CsvRow) => {
    const route = cellOf(row, 'route');
    const [from = '', to = ''] = (route && splitRoute(route)) || [];
    return {
      from: cellOf(row, 'from') || from,
      to: cellOf(row, 'to') || to,
    };
  };

  const entityTexts = (type: string) =>
    customColumns.flatMap(({ field, column }) =>
      field.fieldType === type ? column.values : [],
    );
  const valuesOf = (id: FlightColumnId) => byTarget.get(id)?.values ?? [];
  const mapped =
    <Value>(
      mapping: Record<string, Value> | undefined,
      find: (text: string) => Promise<Value | null>,
    ) =>
    async (text: string) =>
      mapping && Object.hasOwn(mapping, text) ? mapping[text]! : find(text);
  const flightNumberCodes = airlineFromFlightNumber
    ? valuesOf('flightNumber').flatMap((text) => airlineCodeOf(text) ?? [])
    : [];
  const [airports, airlines, aircraft] = await Promise.all([
    findAll<Airport>(
      [
        ...table.rows.flatMap((row) => Object.values(airportsOf(row))),
        ...entityTexts('airport'),
      ].filter(Boolean),
      mapped(mappings.airports, findAirport),
    ),
    findAll<Airline>(
      [...valuesOf('airline'), ...flightNumberCodes, ...entityTexts('airline')],
      mapped(mappings.airlines, findAirline),
    ),
    findAll<Aircraft>(
      [...valuesOf('aircraft'), ...entityTexts('aircraft')],
      mapped(mappings.aircraft, findAircraft),
    ),
  ]);
  const findEntity = (type: string, text: string) =>
    (type === 'airport' ? airports : type === 'airline' ? airlines : aircraft) //
      .get(text) ?? null;

  const collector = createFlightCollector();
  const rowProblems: RowProblem[] = [];
  const rows: number[] = [];

  /** The date in the file, or why it can't be read. */
  const dateOf = (row: CsvRow): { date: string } | { problem: string } => {
    const text = cellOf(row, 'date');
    if (text) {
      const date = readDate(
        text,
        styles.get(byTarget.get('date')!.index)!.order,
      );
      if (date) return { date: date.date };
      return {
        problem: /\d\D+\d+\D+\d/.test(text)
          ? `The date ${text} doesn't exist.`
          : `${quoted(text)} isn't a date.`,
      };
    }
    const day = cellOf(row, 'day');
    const month = cellOf(row, 'month');
    const year = cellOf(row, 'year');
    if (day && month && year) {
      const date =
        /^\d{1,2}$/.test(day) && /^(?:\d{2}|\d{4})$/.test(year)
          ? realDate(fullYear(year), readMonth(month) ?? 0, Number(day))
          : null;
      return date
        ? { date }
        : {
            problem: `The date ${day}.${month}.${year} doesn't exist.`,
          };
    }
    for (const column of datedTimes) {
      const text = row.cells[column.index];
      if (!text) continue;
      const date = readDate(text, styles.get(column.index)!.order);
      if (date) return { date: date.date };
      return { problem: `${column.name}: ${quoted(text)} isn't a date.` };
    }
    return {
      problem: day || month || year ? "The date isn't complete." : 'No date.',
    };
  };

  const readRow = (row: CsvRow) => {
    const skip = (message: string) => {
      rowProblems.push({ row: row.row, message, skipped: true });
    };
    const leaveOut = (name: string, problem: string) => {
      rowProblems.push({
        row: row.row,
        message: `${name}: ${problem}. The flight is imported without it.`,
        skipped: false,
      });
    };
    const nameOf = (id: FlightColumnId) =>
      byTarget.get(id)?.name ?? flightColumn(id).label;
    const textOf = (id: FlightColumnId, max = MAX_FLIGHT_TEXT_LENGTH) => {
      const text = cellOf(row, id);
      if (text.length <= max) return text || null;
      leaveOut(nameOf(id), `${quoted(text)} is longer than ${max} characters`);
      return null;
    };
    const optionOf = (id: OptionColumnId) => {
      const text = cellOf(row, id);
      if (!text) return null;
      const { value, problem } = readOptionValue(
        text,
        columnOptions(id, ownReasons),
        answers.choices[id],
      );
      if (problem) leaveOut(nameOf(id), problem);
      return value;
    };

    if (row.shifted)
      return skip(
        `It has more values than there are columns. Put text that contains “${table.separator}” in quotes.`,
      );
    const names = airportsOf(row);
    const day = dateOf(row);
    if (!names.from || !names.to) {
      const route = cellOf(row, 'route');
      if (route && !names.from && !names.to)
        return skip(`${quoted(route)} isn't two airports.`);
      if (!names.from && !names.to)
        return skip(
          'date' in day
            ? 'No departure or arrival airport.'
            : 'No departure or arrival airport. It looks like a row with totals.',
        );
      return skip(names.from ? 'No arrival airport.' : 'No departure airport.');
    }
    if ('problem' in day) return skip(day.problem);

    const from = airports.get(names.from) ?? null;
    const to = airports.get(names.to) ?? null;

    const cells: Parameters<typeof readTimes>[0]['cells'] = {};
    for (const { id, column } of timeColumns) {
      const text = row.cells[column.index];
      if (!text) continue;
      const cell = readTimeCell(text, styles.get(column.index)!.order);
      if (cell) cells[id] = cell;
      else leaveOut(column.name, `${quoted(text)} isn't a time`);
    }
    const arrivalDateText = cellOf(row, 'arrivalDate');
    const arrivalDate = arrivalDateText
      ? (readDate(
          arrivalDateText,
          styles.get(byTarget.get('arrivalDate')!.index)!.order,
        )?.date ?? null)
      : null;
    if (arrivalDateText && !arrivalDate)
      leaveOut(
        nameOf('arrivalDate'),
        `${quoted(arrivalDateText)} isn't a date`,
      );
    const { date, times, problems } = readTimes({
      date: day.date,
      hasDateColumn: Boolean(cellOf(row, 'date') || cellOf(row, 'day')),
      arrivalDate,
      cells,
      isUtc: answers.clock === 'utc',
      fromTz: from?.tz ?? 'UTC',
      toTz: to?.tz ?? 'UTC',
    });
    for (const { id, reason } of problems)
      leaveOut(nameOf(id), `${quoted(cellOf(row, id))} ${reason}`);

    const durationOf = () => {
      if (times.departure !== null && times.arrival !== null)
        return minutesBetween(times.departure, times.arrival) * 60;
      const text = cellOf(row, 'duration');
      if (text) {
        const { durations } = styles.get(byTarget.get('duration')!.index)!;
        const minutes = readDuration(text, durations);
        if (typeof minutes === 'number') return minutes * 60;
        leaveOut(nameOf('duration'), durationProblem(text, minutes));
      }
      // Nothing says how long a round trip took.
      if (!from || !to || from.id === to.id) return null;
      return estimateFlightDuration(
        distanceBetween([from.lon, from.lat], [to.lon, to.lat]) / 1000,
      );
    };

    const noteOf = () => {
      let note = '';
      for (const { index, name } of noteColumns) {
        const text = row.cells[index];
        if (!text) continue;
        const part = noteColumns.length > 1 ? `${name}: ${text}` : text;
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

    const customFields: Record<string, unknown> = {};
    const passengerFields: Record<string, unknown> = {};
    for (const { field, column } of customColumns) {
      const text = row.cells[column.index];
      if (!text) continue;
      const { value, problems } = readCustomValue(field, text, {
        style: styles.get(column.index)!,
        durationUnit: answers.durationUnit,
        choices: answers.choices[customTarget(field)],
        findEntity,
      });
      for (const problem of problems) leaveOut(column.name, problem);
      if (value === null) continue;
      const owner =
        field.entityType === 'flight' ? customFields : passengerFields;
      owner[field.key] = value;
    }

    const flightNumber = textOf('flightNumber');
    const airlineCode =
      cellOf(row, 'airline') ||
      (airlineFromFlightNumber ? airlineCodeOf(flightNumber) : null);
    const aircraftCode = cellOf(row, 'aircraft');
    collector.add(
      {
        date,
        from,
        to,
        ...mapNames(FLIGHT_TIME_NAMES, (name) =>
          times[name] === null ? null : new Date(times[name]),
        ),
        ...mapNames(AIRPORT_DETAIL_NAMES, (name) => textOf(name)),
        duration: durationOf(),
        flightNumber,
        airline: airlines.get(airlineCode ?? '') ?? null,
        aircraft: aircraft.get(aircraftCode) ?? null,
        aircraftReg: textOf('aircraftReg'),
        note: noteOf(),
        ...(Object.keys(customFields).length ? { customFields } : {}),
        passenger: {
          seat: optionOf('seat') as FlightPassenger['seat'],
          seatNumber: textOf('seatNumber', MAX_SEAT_NUMBER_LENGTH),
          seatClass: optionOf('seatClass') as FlightPassenger['seatClass'],
          flightReason: optionOf('flightReason'),
          ...(Object.keys(passengerFields).length
            ? { customFields: passengerFields }
            : {}),
        },
      },
      {
        from: names.from,
        to: names.to,
        airline: airlineCode,
        aircraft: aircraftCode,
      },
    );
    rows.push(row.row);
  };

  for (const row of table.rows) readRow(row);
  return { ...collector.result(), rowProblems, rows };
};
