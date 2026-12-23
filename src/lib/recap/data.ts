import { differenceInCalendarDays, getDayOfYear } from 'date-fns';

import type { Airport } from '#lib/db/types.ts';
import type { FlightData } from '#lib/utils/data/data.ts';
import { orderNewestFirst } from '#lib/utils/data/flight-order.ts';
import { isCompletedFlight } from '#lib/utils/data/flight-timeline.ts';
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
  nights: number | null;
};

export type Stop = Place & { first: boolean; legs: Leg[] };
export type Trip = {
  legs: Leg[];
  dest: Place | null;
  via: Place[];
  nights: number | null;
};

export type Year = {
  label: number;
  flights: FlightData[];
  legs: Leg[];
  stops: Stop[];
  fresh: Stop[];
  trips: Trip[];
  groupedByMonth: boolean;
  base: Place | null;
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

export const completedLog = (
  flights: FlightData[],
  userId: string,
  now: Date,
) =>
  flights.filter(
    (f) =>
      f.date &&
      f.passengers.some((p) => p.userId === userId) &&
      isCompletedFlight(f.raw, now),
  );

export const yearsIn = (log: FlightData[]) =>
  [...new Set(log.map((f) => f.date!.getFullYear()))].sort((a, b) => b - a);

const stay = (flight: FlightData, next?: FlightData) => {
  if (
    !flight.to ||
    !next ||
    flight.to.id !== next.from?.id ||
    !flight.arrival ||
    !next.departure ||
    +next.departure - +flight.arrival < 86_400_000
  )
    return null;
  return differenceInCalendarDays(next.departure, flight.arrival);
};

const makeLeg = (flight: FlightData, i: number, flights: FlightData[]): Leg => {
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
    nights: stay(flight, flights[i + 1]),
  };
};

const groupTrips = (legs: Leg[]) => {
  const base = legs[0]!.from;
  const groups: Leg[][] = [];
  let start = 0;
  let connected = !!base;
  for (const leg of legs) {
    if (
      !leg.to ||
      !leg.from ||
      leg.dayOfYear === null ||
      (leg.i && legs[leg.i - 1]!.to?.id !== leg.from.id)
    )
      connected = false;
    if (leg.to?.id === base?.id) {
      groups.push(legs.slice(start, leg.i + 1));
      start = leg.i + 1;
    }
  }

  // A return to the first airport bounds a trip only on a continuous itinerary.
  // Group long runs and incomplete itineraries by what is known of the date.
  if (
    !connected ||
    start !== legs.length ||
    groups.length > 12 ||
    groups.some(
      (g) =>
        g.length > 8 ||
        (g.length > 2 && !g.slice(0, -1).some((leg) => leg.nights)),
    )
  ) {
    const months: Leg[][] = [];
    for (const leg of legs) {
      const current = months.at(-1);
      if (current && current[0]!.month === leg.month) current.push(leg);
      else months.push([leg]);
    }
    return {
      base: null,
      groupedByMonth: true,
      trips: months.map((legs) => ({
        legs,
        dest: null,
        via: [],
        nights: null,
      })),
    };
  }
  const trips = groups.map((legs) => {
    const away = legs.slice(0, -1);
    const stay = away.toSorted((a, b) => (b.nights ?? 0) - (a.nights ?? 0))[0];
    const dest = (stay ?? legs[0]!).to;
    const via = new Map<number, Place>();
    for (const leg of away)
      if (leg.to && leg.to.id !== dest?.id) via.set(leg.to.id, leg.to);
    return {
      legs,
      dest,
      via: [...via.values()],
      nights: stay?.nights ?? null,
    };
  });
  return { trips, base, groupedByMonth: false };
};

export const buildYear = (log: FlightData[], label: number): Year | null => {
  const flights = orderNewestFirst(
    log.filter((f) => f.date!.getFullYear() === label),
    (f) => f.raw,
  ).reverse();
  if (!flights.length) return null;
  const known = new Set<number>();
  const countries = new Set<string>();
  for (const flight of log) {
    if (flight.date!.getFullYear() >= label) continue;
    for (const airport of [flight.from, flight.to]) {
      if (!airport) continue;
      known.add(airport.id);
      countries.add(airport.country);
    }
  }
  const legs = flights.map(makeLeg);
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
  const groups = groupTrips(legs);
  const destinations = new Set<string>();
  for (const leg of legs) {
    if (
      leg.nights &&
      leg.to?.country &&
      leg.to.country !== groups.base?.country &&
      !countries.has(leg.to.country)
    )
      destinations.add(leg.to.country);
  }
  return {
    label,
    flights,
    legs,
    stops,
    fresh: stops.filter((s) => s.first),
    ...groups,
    newCountries: destinations.size,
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
