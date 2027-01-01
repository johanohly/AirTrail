import type { TimeColumnId } from './flight-columns';
import { quoted } from './read-custom-values';
import {
  addDays,
  fullYear,
  readDate,
  readMonth,
  readTime,
  realDate,
  toInstant,
  type ClockTime,
  type DateOrder,
} from './read-values';

import { mapNames, FLIGHT_TIME_NAMES } from '#lib/flight/fields.ts';
import { parseLocalizeISO } from '#lib/utils/datetime/parse.ts';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** Longer than any flight, so one of its two times must be wrong. */
const MAX_FLIGHT_MS = 2 * DAY_MS;

/** A time cell, with the date when the cell has one too. */
type TimeCell = { clock: ClockTime | null; date: string | null };

export const readTimeCell = (
  text: string,
  order: DateOrder | null,
): TimeCell | null => {
  const clock = readTime(text);
  if (clock) return { clock, date: null };
  return readDate(text, order);
};

const localDate = (instant: number, timeZone: string) => {
  const local = parseLocalizeISO(new Date(instant).toISOString(), timeZone);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
};

type Instants = Record<TimeColumnId, number | null>;

/** Each arrival time with the departure time it follows. */
const PAIRS = [
  ['departure', 'arrival'],
  ['departureScheduled', 'arrivalScheduled'],
  ['takeoffScheduled', 'landingScheduled'],
  ['takeoffActual', 'landingActual'],
] as const;

/*
 * Dates the times of one flight. Files give a date for the departure and at
 * most one for the arrival, so a time without its own date is on the day that
 * puts it after the departure, or closest to the time it belongs with: a
 * flight scheduled for 23:50 can take off at 00:20.
 */
export const readTimes = ({
  date,
  hasDateColumn,
  arrivalDate,
  cells,
  isUtc,
  fromTz,
  toTz,
}: {
  date: string;
  /** Otherwise `date` comes from one of the time cells. */
  hasDateColumn: boolean;
  arrivalDate: string | null;
  cells: Partial<Record<TimeColumnId, TimeCell>>;
  isUtc: boolean;
  fromTz: string;
  toTz: string;
}): {
  date: string;
  times: Instants;
  problems: { id: TimeColumnId; reason: string }[];
} => {
  const times: Instants = mapNames(FLIGHT_TIME_NAMES, () => null);
  const problems: { id: TimeColumnId; reason: string }[] = [];
  const departureZone = isUtc ? 'UTC' : fromTz;
  const arrivalZone = isUtc ? 'UTC' : toTz;

  // The arrival date already says what a `+1` behind the time would.
  const arrivalCell = (id: (typeof PAIRS)[number][1]): TimeCell | undefined => {
    const cell = cells[id];
    if (!arrivalDate || !cell?.clock || cell.date) return cell;
    return {
      date: id === 'arrival' ? arrivalDate : null,
      clock: { ...cell.clock, addDays: 0 },
    };
  };

  /** The time of a cell. Without a date, `pick` chooses among `offsets`. */
  const place = (
    cell: TimeCell | undefined,
    timeZone: string,
    day: string,
    offsets: readonly number[] = [0],
    pick: (instants: number[]) => number | undefined = ([first]) => first,
  ) => {
    if (!cell?.clock) return null;
    const { clock } = cell;
    if (cell.date) return toInstant(cell.date, clock, timeZone);
    const onDay = (offset: number) =>
      toInstant(addDays(day, offset), clock, timeZone);
    if (clock.addDays) return onDay(0);
    return pick(offsets.map(onDay)) ?? onDay(0);
  };
  const closestTo = (anchor: number) => (instants: number[]) =>
    instants.toSorted((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))[0];

  times.departure = place(cells.departure, departureZone, date);
  for (const [id] of PAIRS.slice(1))
    times[id] =
      times.departure === null
        ? place(cells[id], departureZone, date)
        : place(
            cells[id],
            departureZone,
            date,
            [-1, 0, 1],
            closestTo(times.departure),
          );

  for (const [startId, id] of PAIRS) {
    const cell = arrivalCell(id);
    const day = arrivalDate ?? date;
    const start = times[startId] ?? times.departure ?? times.takeoffActual;
    if (id !== 'arrival' && times.arrival !== null)
      times[id] = place(
        cell,
        arrivalZone,
        day,
        [-1, 0, 1, 2],
        closestTo(times.arrival),
      );
    else if (start === null) times[id] = place(cell, arrivalZone, day);
    else
      // Across the date line, a flight can land on the day before.
      times[id] = place(cell, arrivalZone, day, [-1, 0, 1, 2], (instants) =>
        instants.find((instant) => instant >= start),
      );
  }

  for (const [startId, id] of PAIRS) {
    const start = times[startId];
    const end = times[id];
    if (start === null || end === null) continue;
    if (end < start) {
      times[id] = null;
      problems.push({ id, reason: 'is before the departure' });
    } else if (end - start > MAX_FLIGHT_MS) {
      times[id] = null;
      problems.push({
        id,
        reason: 'is more than two days after the departure',
      });
    }
  }

  // A flight is dated by the clocks at its departure airport.
  const dated = cells.departure;
  const isLocalDate =
    !(isUtc || dated?.clock?.zone) || Boolean(hasDateColumn && dated?.date);
  return {
    date:
      times.departure === null || isLocalDate
        ? date
        : localDate(times.departure, fromTz),
    times,
    problems,
  };
};

/** What a row says about the date of its flight, each null when empty. */
type DateCells = {
  date: { text: string; order: DateOrder | null } | null;
  day: string | null;
  month: string | null;
  year: string | null;
  /** Departure times that can have the date in front. */
  times: { name: string; text: string; order: DateOrder | null }[];
};

/** The date of a flight, or why it can't be read. */
export const readFlightDate = ({
  date,
  day,
  month,
  year,
  times,
}: DateCells): { date: string } | { problem: string } => {
  if (date) {
    const read = readDate(date.text, date.order);
    if (read) return { date: read.date };
    return {
      problem: /\d\D+\d+\D+\d/.test(date.text)
        ? `The date ${date.text} doesn't exist.`
        : `${quoted(date.text)} isn't a date.`,
    };
  }
  if (day && month && year) {
    const read =
      /^\d{1,2}$/.test(day) && /^(?:\d{2}|\d{4})$/.test(year)
        ? realDate(fullYear(year), readMonth(month) ?? 0, Number(day))
        : null;
    return read
      ? { date: read }
      : { problem: `The date ${day}.${month}.${year} doesn't exist.` };
  }
  const [time] = times;
  if (time) {
    const read = readDate(time.text, time.order);
    return read
      ? { date: read.date }
      : { problem: `${time.name}: ${quoted(time.text)} isn't a date.` };
  }
  return {
    problem: day || month || year ? "The date isn't complete." : 'No date.',
  };
};

/** Whole minutes between two moments. */
export const minutesBetween = (start: number, end: number) =>
  Math.round((end - start) / MINUTE_MS);
