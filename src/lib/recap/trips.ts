import { greatCircleDistance } from '#lib/utils/flight-distance.ts';

import type { RecapAirport, RecapFlight, RecapTrip } from './types';

/** Airports this close serve the same home, such as Heathrow and Gatwick. */
const NEAR_KM = 100;
export const sameArea = (a: RecapAirport | null, b: RecapAirport) =>
  !!a && (a.id === b.id || greatCircleDistance(a, b)! < NEAR_KM);

/** How often the log shows someone on the ground around each airport. */
const visitsByArea = (legs: RecapFlight[]) => {
  const areas: { place: RecapAirport; count: number; days: number }[] = [];
  const add = (place: RecapAirport | null, days = 0) => {
    if (!place) return;
    let area = areas.find((a) => sameArea(place, a.place));
    if (!area) {
      area = { place, count: 0, days: 0 };
      areas.push(area);
    }
    area.count += 1;
    area.days += days;
  };
  legs.forEach((leg, i) => {
    const before = legs[i - 1];
    if (!before || (leg.from && before.to?.id !== leg.from.id)) add(leg.from);
    const here = leg.to && leg.to.id === legs[i + 1]?.from?.id;
    if (!leg.connection) add(leg.to, here ? (leg.pause ?? 0) : 0);
  });
  return areas.sort((a, b) => b.count - a.count || b.days - a.days);
};

type Area = ReturnType<typeof visitsByArea>[number];
const moreVisits = (a: Area, b?: Area) =>
  !b || a.count > b.count || (a.count === b.count && a.days > b.days);

/*
 * Home is where the log keeps coming back to. The year's first airport isn't
 * enough: a year can begin on the way home from Christmas. Where the year or
 * the one before it leaves room for another answer, there is none.
 */
const findHome = (legs: RecapFlight[], lastYear: RecapFlight[]) => {
  const [top, ...otherAreas] = visitsByArea(legs);
  if (!top || top.count < 2) return null;
  const rivals = otherAreas.filter((a) => a.count >= top.count - 1);
  if (!rivals.length) return top.place;
  const [first, second] = visitsByArea([...lastYear, ...legs]);
  const settled = moreVisits(first!, second)
    ? [top, ...rivals].find((a) => sameArea(a.place, first!.place))
    : null;
  if (!settled || settled.count < top.count) return null;
  // Half a year in one place is no trip.
  if (
    rivals.some((a) => a !== settled && a.days > 183 && a.days > settled.days)
  )
    return null;
  return settled.place;
};

const destination = (away: RecapFlight[], legs: RecapFlight[]) => {
  if (away.length < 2) return (away[0] ?? legs[0]!).to;
  const last = legs.at(-1);
  if (away.some((leg) => !leg.to || (leg.pause === null && leg !== last)))
    return null;
  // The log can end while someone is still there.
  const pause = (leg: RecapFlight) => leg.pause ?? Infinity;
  const [first, second] = away.toSorted((a, b) => pause(b) - pause(a));
  return first!.pause === second!.pause ? null : first!.to;
};

const buildTrip = (
  legs: RecapFlight[],
  homecoming: boolean,
  home: RecapAirport,
): RecapTrip => {
  const start = legs[0]!.from;
  const away = legs.filter(
    (l, i) =>
      i < legs.length - 1 ||
      !l.to ||
      !(sameArea(l.to, home) || l.to.id === start?.id),
  );
  const dest = homecoming ? null : destination(away, legs);
  const via = new Map<number, RecapAirport>();
  if (dest)
    for (const { to } of away) if (to && to.id !== dest.id) via.set(to.id, to);
  const known = away.every((l) => l.connection || l.nights !== null);
  return {
    legs,
    dest,
    via: [...via.values()],
    nights:
      known && !homecoming
        ? away.reduce((sum, l) => sum + (l.nights ?? 0), 0) || null
        : null,
    homecoming,
  };
};

const splitAtHome = (legs: RecapFlight[], home: RecapAirport) => {
  const runs: RecapFlight[][] = [];
  let run: RecapFlight[] = [];
  legs.forEach((leg, i) => {
    run.push(leg);
    const next = legs[i + 1];
    const landed =
      leg.to?.id === home.id ||
      (sameArea(leg.to, home) && !sameArea(leg.from, home));
    if (
      landed ||
      !next ||
      (next.from?.id !== leg.to?.id && sameArea(next.from, home))
    ) {
      runs.push(run);
      run = [];
    }
  });
  return runs;
};

const findTrips = (
  legs: RecapFlight[],
  home: RecapAirport,
): RecapTrip[] | null => {
  const runs = splitAtHome(legs, home);
  const trips: RecapTrip[] = [];
  for (const [i, legs] of runs.entries()) {
    const start = legs[0]!.from;
    const last = legs.at(-1)!.to;
    const fromHome = sameArea(start, home);
    const loop = !!start && last?.id === start.id;
    if (!(fromHome && sameArea(last, home))) {
      // A run that keeps coming back somewhere else is about another home.
      const seen = [start, ...legs.map((l) => l.to)].map((a) => a?.id);
      if (new Set(seen).size < seen.length - Number(loop)) return null;
    }
    if (!i && !fromHome && !loop && !sameArea(last, home)) return null;
    if (legs.length > MAX_GROUP_SIZE) return null;
    trips.push(buildTrip(legs, !i && !fromHome && sameArea(last, home), home));
  }
  return trips;
};

/** More trips than this in a row are too close together to pick from. */
const MAX_GROUP_SIZE = 12;

export const groupTrips = (legs: RecapFlight[], lastYear: RecapFlight[]) => {
  // The order of flights without a day is the order they were entered in.
  const dated = legs.every((l) => l.dayOfYear !== null);
  const home = dated ? findHome(legs, lastYear) : null;
  const trips = home && findTrips(legs, home);
  if (trips && trips.length <= MAX_GROUP_SIZE)
    return { base: home, trips, groups: trips, groupedByMonth: false };

  const months: RecapFlight[][] = [];
  for (const leg of legs) {
    const current = months.at(-1);
    if (current?.[0]!.month === leg.month) current.push(leg);
    else months.push([leg]);
  }
  return {
    base: trips ? home : null,
    trips: trips ?? [],
    groups: months.map((legs) => ({
      legs,
      dest: null,
      via: [],
      nights: null,
      homecoming: false,
    })),
    groupedByMonth: true,
  };
};
