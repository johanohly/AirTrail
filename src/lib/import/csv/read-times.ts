import { TZDate } from '@date-fns/tz';
import { format } from 'date-fns';

import type { TimeColumnId } from './flight-columns';
import {
  addDays,
  fullYear,
  quoted,
  readDate,
  readMonth,
  readTime,
  realDate,
  toInstant,
  type ClockTime,
  type DateOrder,
} from './read-values';

import { mapNames, FLIGHT_TIME_NAMES } from '#lib/flight/fields.ts';

const DAY_MS = 86_400_000;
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

type Instants = Record<TimeColumnId, number | null>;

/** Across the date line, a flight can land on the day before. */
const DAYS_AROUND = [-1, 0, 1, 2];

/** Each arrival time with the departure time it follows. */
const DEPARTURE_ARRIVAL_PAIRS = [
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
  const arrivalCell = (
    id: (typeof DEPARTURE_ARRIVAL_PAIRS)[number][1],
  ): TimeCell | undefined => {
    const cell = cells[id];
    if (!arrivalDate || !cell?.clock || cell.date) return cell;
    return {
      date: id === 'arrival' ? arrivalDate : null,
      clock: { ...cell.clock, addDays: 0 },
    };
  };

  type ChooseDay = (instants: number[]) => number | undefined;
  /** The time of a cell. Without a date, `chooseDay` can move it off `day`. */
  const instantOf = (
    cell: TimeCell | undefined,
    timeZone: string,
    day: string,
    chooseDay?: ChooseDay,
  ) => {
    if (!cell?.clock) return null;
    const { clock } = cell;
    if (cell.date) return toInstant(cell.date, clock, timeZone);
    const onDay = (offset: number) =>
      toInstant(addDays(day, offset), clock, timeZone);
    if (clock.addDays || !chooseDay) return onDay(0);
    return chooseDay(DAYS_AROUND.map(onDay)) ?? onDay(0);
  };
  const closestTo = (anchor: number | null): ChooseDay | undefined =>
    anchor === null
      ? undefined
      : (instants) =>
          instants.toSorted(
            (a, b) => Math.abs(a - anchor) - Math.abs(b - anchor),
          )[0];
  const firstAfter = (start: number | null): ChooseDay | undefined =>
    start === null
      ? undefined
      : (instants) => instants.find((instant) => instant >= start);

  times.departure = instantOf(cells.departure, departureZone, date);
  for (const [id] of DEPARTURE_ARRIVAL_PAIRS.slice(1))
    times[id] = instantOf(
      cells[id],
      departureZone,
      date,
      closestTo(times.departure),
    );
  for (const [startId, id] of DEPARTURE_ARRIVAL_PAIRS)
    times[id] = instantOf(
      arrivalCell(id),
      arrivalZone,
      arrivalDate ?? date,
      id !== 'arrival' && times.arrival !== null
        ? closestTo(times.arrival)
        : firstAfter(times[startId] ?? times.departure ?? times.takeoffActual),
    );

  for (const [startId, id] of DEPARTURE_ARRIVAL_PAIRS) {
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
        : format(new TZDate(times.departure, fromTz), 'yyyy-MM-dd'),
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
  /** A departure time that can have the date in front. */
  time: { name: string; text: string; order: DateOrder | null } | null;
};

type DateOrProblem = { date: string } | { problem: string };

const readDateParts = (
  day: string,
  month: string,
  year: string,
): DateOrProblem => {
  const date =
    /^\d{1,2}$/.test(day) && /^(?:\d{2}|\d{4})$/.test(year)
      ? realDate(fullYear(year), readMonth(month) ?? 0, Number(day))
      : null;
  return date
    ? { date }
    : { problem: `The date ${day}.${month}.${year} doesn't exist.` };
};

/** The date of a flight, or why it can't be read. */
export const readFlightDate = ({
  date,
  day,
  month,
  year,
  time,
}: DateCells): DateOrProblem => {
  if (date) {
    const read = readDate(date.text, date.order);
    if (read) return { date: read.date };
    return {
      problem: /\d\D+\d+\D+\d/.test(date.text)
        ? `The date ${date.text} doesn't exist.`
        : `${quoted(date.text)} isn't a date.`,
    };
  }
  if (day && month && year) return readDateParts(day, month, year);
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
