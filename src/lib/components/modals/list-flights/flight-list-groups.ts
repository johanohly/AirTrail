import type { Flight } from '#lib/db/types.ts';
import { distanceBetween, type FlightData } from '#lib/utils/index.ts';
import { orderNewestFirst } from '#lib/utils/data/flight-order.ts';
import {
  isCompletedFlight,
  resolveFlightTimeline,
} from '#lib/utils/data/flight-timeline.ts';

/** Ground time under which two legs still read as one trip rather than two. */
export const MAX_LAYOVER_HOURS = 12;

const MAX_LAYOVER_MS = MAX_LAYOVER_HOURS * 60 * 60 * 1000;

/**
 * How far apart the arrival and departure airports may be for a stop to still
 * count as a layover, so that self-transfers such as Gatwick to Heathrow group.
 */
export const MAX_TRANSFER_KM = 100;

/** Bucket for flights that only have a placeholder date. */
const UNDATED_YEAR = 0;

/** A run of legs connected by a layover, drawn as one uninterrupted block. */
export type LayoverGroup<T> = {
  key: string;
  /** The last upcoming flight sits directly above this group. */
  startsPastSection: boolean;
  flights: T[];
};

export type FlightListYear<T> = {
  /** `UNDATED_YEAR` for flights without a date. */
  year: number;
  groups: LayoverGroup<T>[];
};

/** One layover group as the windowed list renders it, with what sits above it. */
export type FlightListBlock<T> = LayoverGroup<T> & {
  /** Position in the whole list. */
  index: number;
  year: number;
  /** The first group of its year, so the year's heading sits above it. */
  startsYear: boolean;
};

export type FlightListYearSummary = {
  year: number;
  flights: number;
  /** Index of the year's first block. */
  firstBlock: number;
};

/** Newest first, in the order every flight list in the app shares. */
export const sortByDepartureDesc = <T extends { raw: Flight }>(
  flights: readonly T[],
): T[] => orderNewestFirst(flights, (flight) => flight.raw);

/**
 * True when `later` leaves from where `earlier` landed, or from an airport
 * close enough to transfer to by road or rail, soon enough to be a layover.
 * Both times must be known: a same-day pair without times is just as likely to
 * be two unrelated flights.
 */
const isLayover = (earlier: FlightData, later: FlightData) => {
  const { to } = earlier;
  const { from } = later;
  if (!to || !from) return false;
  if (
    to.id !== from.id &&
    distanceBetween([to.lon, to.lat], [from.lon, from.lat]) / 1000 >
      MAX_TRANSFER_KM
  ) {
    return false;
  }

  const { effectiveArrival } = resolveFlightTimeline(earlier.raw);
  const { effectiveDeparture } = resolveFlightTimeline(later.raw);
  if (!effectiveArrival || !effectiveDeparture) return false;

  const gap = effectiveDeparture.getTime() - effectiveArrival.getTime();
  return gap >= 0 && gap < MAX_LAYOVER_MS;
};

/** Id of the first flight that has already happened, if upcoming ones precede it. */
const findPastSectionStart = (flights: FlightData[], now: Date) => {
  let seenUpcoming = false;

  for (const flight of flights) {
    if (!isCompletedFlight(flight.raw, now)) {
      seenUpcoming = true;
    } else if (seenUpcoming) {
      return flight.id;
    }
  }

  return null;
};

const groupByLayover = <T extends FlightData>(
  flights: T[],
  pastSectionStart: number | null,
): LayoverGroup<T>[] => {
  const groups: LayoverGroup<T>[] = [];

  for (const flight of flights) {
    const startsPastSection = flight.id === pastSectionStart;
    const openGroup = groups.at(-1);
    // Newest first, so the flight already in the group is the later leg.
    const laterLeg = openGroup?.flights.at(-1);

    // The upcoming/past boundary always breaks the run, so that a group never
    // straddles the divider drawn between the two sections.
    if (
      openGroup &&
      laterLeg &&
      !startsPastSection &&
      isLayover(flight, laterLeg)
    ) {
      openGroup.flights.push(flight);
      continue;
    }

    groups.push({
      key: `layover-group-${flight.id}`,
      startsPastSection,
      flights: [flight],
    });
  }

  return groups;
};

/**
 * Render model for the flight list: years newest first, each split into layover
 * groups, with the upcoming/past boundary marked on the group that follows it.
 * `flights` must already be sorted newest first.
 */
export const buildFlightListYears = <T extends FlightData>(
  flights: T[],
  now: Date,
): FlightListYear<T>[] => {
  const byYear = new Map<number, T[]>();

  for (const flight of flights) {
    const year = flight.date?.getFullYear() ?? UNDATED_YEAR;
    const bucket = byYear.get(year);
    if (bucket) bucket.push(flight);
    else byYear.set(year, [flight]);
  }

  const years = [...byYear.entries()].sort(([a], [b]) => b - a);
  // Undated flights sink to the bottom, so the boundary has to be resolved on
  // the rendered order instead of the incoming one.
  const pastSectionStart = findPastSectionStart(
    years.flatMap(([, yearFlights]) => yearFlights),
    now,
  );

  return years.map(([year, yearFlights]) => ({
    year,
    groups: groupByLayover(yearFlights, pastSectionStart),
  }));
};

export const formatListYear = (year: number) =>
  year === UNDATED_YEAR ? 'No date' : `${year}`;

export const describeListYear = ({ year, flights }: FlightListYearSummary) =>
  `${formatListYear(year)} · ${flights} ${flights === 1 ? 'flight' : 'flights'}`;

/** Flattens the years into the blocks the list renders, plus a year index. */
export const flattenFlightListYears = <T>(years: FlightListYear<T>[]) => {
  const blocks: FlightListBlock<T>[] = [];
  const summaries: FlightListYearSummary[] = [];

  for (const { year, groups } of years) {
    summaries.push({
      year,
      flights: groups.reduce((sum, group) => sum + group.flights.length, 0),
      firstBlock: blocks.length,
    });
    groups.forEach((group, index) =>
      blocks.push({
        ...group,
        index: blocks.length,
        year,
        startsYear: index === 0,
      }),
    );
  }

  return { blocks, years: summaries };
};
