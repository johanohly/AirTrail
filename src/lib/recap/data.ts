import { differenceInCalendarDays, getDayOfYear } from 'date-fns';

import type { Airport } from '#lib/db/types.ts';
import type { FlightData } from '#lib/utils/data/data.ts';
import { orderNewestFirst } from '#lib/utils/data/flight-order.ts';
import { isCompletedFlight } from '#lib/utils/data/flight-timeline.ts';
import { greatCircleDistance } from '#lib/utils/flight-distance.ts';
import {
  convertDistance,
  distanceUnitLabel,
} from '#lib/utils/preferences/index.ts';
import type { Preferences } from '#lib/zod/user.ts';

export const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month).toLocaleString('en', { month: 'long' }),
);

export type Place = Pick<Airport, 'id' | 'lat' | 'lon' | 'country'> & {
  code: string;
  city: string;
  countryName: string;
};

export type Leg = {
  i: number;
  id: number;
  from: Place | null;
  to: Place | null;
  km: number | null;
  minutes: number | null;
  month: number | null;
  dayOfYear: number | null;
  /** Days until the next departure, wherever that was from. */
  pause: number | null;
  connection: boolean;
  /** The log shows a visit here, rather than a change of planes. */
  stayed: boolean;
  nights: number | null;
};

export type Stop = Place & { first: boolean; legs: Leg[] };
export type Trip = {
  legs: Leg[];
  dest: Place | null;
  via: Place[];
  nights: number | null;
  /** The way home from a trip that began last year. */
  homecoming: boolean;
};

export type Year = {
  label: number;
  flights: FlightData[];
  legs: Leg[];
  stops: Stop[];
  fresh: Stop[];
  /** Every trip in the year. Empty where the log doesn't tell them apart. */
  trips: Trip[];
  /** What the timeline and the replay go through: the trips, or months. */
  groups: Trip[];
  groupedByMonth: boolean;
  base: Place | null;
  isBase: (place: Place | null) => boolean;
  newCountries: number;
};

const regions = new Intl.DisplayNames('en', { type: 'region' });

const place = (airport: Airport | null): Place | null => {
  if (!airport) return null;
  const { id, lat, lon, country, municipality, name } = airport;
  const code = airport.iata || airport.icao;
  const city =
    (municipality || name)
      .split(/[(,]/)[0]!
      .replace(/ (International )?Airport$/, '')
      .trim() || code;
  return {
    id,
    lat,
    lon,
    country,
    code,
    city,
    countryName: /^[A-Z]{2}$/.test(country)
      ? (regions.of(country) ?? country)
      : country,
  };
};

/** The passenger's completed flights, oldest first. */
export const completedLog = (
  flights: FlightData[],
  userId: string,
  now: Date,
) =>
  orderNewestFirst(
    flights.filter(
      (f) =>
        f.date &&
        f.passengers.some((p) => p.userId === userId) &&
        isCompletedFlight(f.raw, now),
    ),
    (f) => f.raw,
  ).reverse();

export const yearsIn = (log: FlightData[]) =>
  [...new Set(log.map((f) => f.date!.getFullYear()))].sort((a, b) => b - a);

const DAY = 86_400_000;

/** Days until the next departure, whole ones where either time is unknown. */
const daysBetween = (flight: FlightData, next?: FlightData) => {
  if (!next) return null;
  if (flight.arrival && next.departure)
    return (+next.departure - +flight.arrival) / DAY;
  if (flight.datePrecision !== 'day' || next.datePrecision !== 'day')
    return null;
  return (Date.parse(next.raw.date) - Date.parse(flight.raw.date)) / DAY;
};

/*
 * What the log shows about the time after a landing. Leaving the same airport
 * within a day is a connection, unless it is to go back the way you came.
 */
const ground = (flight: FlightData, next?: FlightData) => {
  const pause = daysBetween(flight, next);
  const unknown = { pause, connection: false, stayed: false, nights: null };
  if (!flight.to || !next?.from || (pause !== null && pause < 0))
    return unknown;
  if (next.from.id !== flight.to.id) return { ...unknown, stayed: true };
  const back = !!next.to && next.to.id === flight.from?.id;
  if (flight.arrival && next.departure) {
    const stayed = back || pause! >= 1;
    return {
      pause,
      connection: !stayed,
      stayed,
      nights: stayed
        ? differenceInCalendarDays(next.departure, flight.arrival)
        : null,
    };
  }
  return {
    ...unknown,
    connection: pause === 0 && !back,
    // A flight over the date line can land two days after it left.
    stayed: back || (pause ?? 0) > 2,
  };
};

const makeLeg = (flight: FlightData, i: number, next?: FlightData): Leg => {
  const {
    id,
    from,
    to,
    distance,
    duration,
    departure,
    arrival,
    datePrecision,
  } = flight;
  const elapsed = arrival && departure ? (+arrival - +departure) / 1000 : null;
  const seconds = duration ?? elapsed;
  return {
    id,
    i,
    from: place(from),
    to: place(to),
    km: distance,
    minutes: seconds && seconds > 0 ? seconds / 60 : null,
    month: datePrecision === 'year' ? null : flight.date!.getMonth(),
    dayOfYear: datePrecision === 'day' ? getDayOfYear(flight.date!) - 1 : null,
    ...ground(flight, next),
  };
};

/** Airports this close serve the same home, such as Heathrow and Gatwick. */
const NEAR_KM = 100;
const near = (a: Place | null, b: Place) =>
  !!a && (a.id === b.id || greatCircleDistance(a, b)! < NEAR_KM);

/** How often the log shows someone on the ground around each airport. */
const groundPeriods = (legs: Leg[]) => {
  const areas: { place: Place; count: number; days: number }[] = [];
  const add = (place: Place | null, days = 0) => {
    if (!place) return;
    let area = areas.find((a) => near(place, a.place));
    if (!area) areas.push((area = { place, count: 0, days: 0 }));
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

type Area = ReturnType<typeof groundPeriods>[number];
const ahead = (a: Area, b?: Area) =>
  !b || a.count > b.count || (a.count === b.count && a.days > b.days);

/*
 * Home is where the log keeps coming back to. The year's first airport isn't
 * enough: a year can begin on the way home from Christmas. Where the year or
 * the one before it leaves room for another answer, there is none.
 */
const findHome = (legs: Leg[], lastYear: Leg[]) => {
  const [top, ...rest] = groundPeriods(legs);
  if (!top || top.count < 2) return null;
  const rivals = rest.filter((a) => a.count >= top.count - 1);
  if (!rivals.length) return top.place;
  const [first, second] = groundPeriods([...lastYear, ...legs]);
  const settled = ahead(first!, second)
    ? [top, ...rivals].find((a) => near(a.place, first!.place))
    : null;
  if (!settled || settled.count < top.count) return null;
  // Half a year in one place is no trip.
  if (
    rivals.some((a) => a !== settled && a.days > 183 && a.days > settled.days)
  )
    return null;
  return settled.place;
};

const asTrip = (legs: Leg[], homecoming: boolean, home: Place): Trip => {
  const start = legs[0]!.from;
  const away = legs.filter(
    (l, i) =>
      i < legs.length - 1 ||
      !l.to ||
      !(near(l.to, home) || l.to.id === start?.id),
  );
  // The log can end while someone is still there.
  const pauseOf = (l: Leg) => l.pause ?? (l === legs.at(-1) ? Infinity : -1);
  const [first, second] = away.toSorted((a, b) => pauseOf(b) - pauseOf(a));
  const complete = away.every(
    (l) => l.to && (l.pause !== null || l === legs.at(-1)),
  );
  const dest = homecoming
    ? null
    : away.length < 2
      ? (first ?? legs[0]!).to
      : complete && first!.pause !== second!.pause
        ? first!.to
        : null;
  const via = new Map<number, Place>();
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

const findTrips = (legs: Leg[], home: Place): Trip[] | null => {
  const runs: Leg[][] = [];
  let run: Leg[] = [];
  legs.forEach((leg, i) => {
    run.push(leg);
    const next = legs[i + 1];
    const landed =
      leg.to?.id === home.id || (near(leg.to, home) && !near(leg.from, home));
    if (
      landed ||
      !next ||
      (next.from?.id !== leg.to?.id && near(next.from, home))
    ) {
      runs.push(run);
      run = [];
    }
  });
  const trips: Trip[] = [];
  for (const [i, legs] of runs.entries()) {
    const start = legs[0]!.from;
    const last = legs.at(-1)!.to;
    const fromHome = near(start, home);
    const loop = !!start && last?.id === start.id;
    if (!(fromHome && near(last, home))) {
      // A run that keeps coming back somewhere else is about another home.
      const seen = [start, ...legs.map((l) => l.to)].map((a) => a?.id);
      if (new Set(seen).size < seen.length - Number(loop)) return null;
    }
    if (!i && !fromHome && !loop && !near(last, home)) return null;
    if (legs.length > MOST) return null;
    trips.push(asTrip(legs, !i && !fromHome && near(last, home), home));
  }
  return trips;
};

/** More trips than this in a row are too close together to pick from. */
const MOST = 12;

const groupYear = (legs: Leg[], lastYear: Leg[]) => {
  // The order of flights without a day is the order they were entered in.
  const dated = legs.every((l) => l.dayOfYear !== null);
  const home = dated ? findHome(legs, lastYear) : null;
  const trips = home && findTrips(legs, home);
  if (trips && trips.length <= MOST)
    return { base: home, trips, groups: trips, groupedByMonth: false };

  const months: Leg[][] = [];
  for (const leg of legs) {
    const current = months.at(-1);
    if (current && current[0]!.month === leg.month) current.push(leg);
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

export const buildYear = (log: FlightData[], label: number): Year | null => {
  const inYear = (f: FlightData, y: number) => f.date!.getFullYear() === y;
  const flights = log.filter((f) => inYear(f, label));
  if (!flights.length) return null;
  const known = new Set<number>();
  const countries = new Set<string>();
  // Where the log begins you had been before, however you got there.
  if (log[0]?.from) known.add(log[0].from.id);
  for (const flight of log) {
    if (flight.date!.getFullYear() >= label) continue;
    for (const airport of [flight.from, flight.to]) {
      if (!airport) continue;
      known.add(airport.id);
      countries.add(airport.country);
    }
  }
  const next = new Map(log.map((f, i) => [f, log[i + 1]]));
  const toLegs = (flights: FlightData[]) =>
    flights.map((f, i) => makeLeg(f, i, next.get(f)));
  const legs = toLegs(flights);
  const byId = new Map<number, Stop>();
  for (const leg of legs) {
    for (const airport of [leg.from, leg.to]) {
      if (!airport) continue;
      const stop: Stop = byId.get(airport.id) ?? {
        ...airport,
        first: !known.has(airport.id),
        legs: [],
      };
      if (stop.legs.at(-1) !== leg) stop.legs.push(leg);
      byId.set(stop.id, stop);
    }
  }
  const stops = [...byId.values()];
  const grouped = groupYear(
    legs,
    toLegs(log.filter((f) => inYear(f, label - 1))),
  );
  const { base } = grouped;
  const newCountries = new Set(
    base
      ? legs.flatMap(({ stayed, to }) =>
          stayed && to!.country && !countries.has(to!.country)
            ? [to!.country]
            : [],
        )
      : [],
  );
  if (base) newCountries.delete(base.country);
  return {
    label,
    flights,
    legs,
    stops,
    fresh: stops.filter((s) => s.first),
    ...grouped,
    isBase: (place) => !!base && near(place, base),
    newCountries: newCountries.size,
  };
};

export const totals = (
  year: Year,
  prefs: Pick<Preferences, 'distanceUnit'>,
  landed = year.legs.length,
) => {
  const legs = year.legs.slice(0, landed);
  const stats = [
    { value: legs.length, label: legs.length === 1 ? 'flight' : 'flights' },
  ];
  if (year.legs.every((l) => l.km !== null)) {
    const km = legs.reduce((sum, l) => sum + l.km!, 0);
    stats.push({
      value: Math.round(convertDistance(km, prefs)),
      label: distanceUnitLabel(prefs),
    });
  }
  if (year.legs.every((l) => l.minutes !== null)) {
    const minutes = legs.reduce((sum, l) => sum + l.minutes!, 0);
    const hours = Math.round(minutes / 60);
    stats.push(
      minutes && !hours
        ? { value: Math.round(minutes), label: 'min in the air' }
        : {
            value: hours,
            label: hours === 1 ? 'hour in the air' : 'hours in the air',
          },
    );
  } else if (year.stops.length) {
    const value = year.stops.filter((s) => s.legs[0]!.i < landed).length;
    stats.push({ value, label: value === 1 ? 'airport' : 'airports' });
  }
  return stats;
};
