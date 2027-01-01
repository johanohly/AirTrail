import type { TimeColumnId } from './flight-columns';
import {
  readDate,
  readTime,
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
export type TimeCell = { clock: ClockTime | null; date: string | null };

export const readTimeCell = (
  text: string,
  order: DateOrder | null,
): TimeCell | null => {
  const clock = readTime(text);
  if (clock) return { clock, date: null };
  return readDate(text, order);
};

const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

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

  /** The time on the day, near `day`, that `pick` prefers. */
  const place = (
    id: TimeColumnId,
    timeZone: string,
    day: string,
    pick: ((instants: number[]) => number | undefined) | null,
  ) => {
    const cell = cells[id];
    if (!cell?.clock) return null;
    const { clock } = cell;
    if (cell.date) return toInstant(cell.date, clock, timeZone);
    if (!pick || clock.addDays) return toInstant(day, clock, timeZone);
    const days = [-1, 0, 1, 2].map((offset) =>
      toInstant(addDays(day, offset), clock, timeZone),
    );
    return pick(days) ?? toInstant(day, clock, timeZone);
  };
  const closestTo = (anchor: number) => (instants: number[]) =>
    instants.toSorted((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))[0];
  /** The first time on or after the date of the file that isn't too early. */
  const firstAfter = (start: number) => (instants: number[]) =>
    instants.slice(1).find((instant) => instant >= start);

  times.departure = place('departure', departureZone, date, null);
  for (const [id] of PAIRS.slice(1))
    times[id] = place(
      id,
      departureZone,
      date,
      times.departure === null ? null : closestTo(times.departure),
    );

  // The column with the arrival date already says what a `+1` would.
  if (arrivalDate && cells.arrival?.clock && !cells.arrival.date)
    cells = {
      ...cells,
      arrival: {
        date: arrivalDate,
        clock: { ...cells.arrival.clock, addDays: 0 },
      },
    };
  for (const [startId, id] of PAIRS) {
    const start = times[startId] ?? times.departure ?? times.takeoffActual;
    let pick = start === null ? null : firstAfter(start);
    if (id !== 'arrival' && times.arrival !== null)
      pick = closestTo(times.arrival);
    times[id] = place(id, arrivalZone, arrivalDate ?? date, pick);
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

/** Whole minutes between two moments. */
export const minutesBetween = (start: number, end: number) =>
  Math.round((end - start) / MINUTE_MS);
