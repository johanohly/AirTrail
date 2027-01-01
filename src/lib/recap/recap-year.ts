import { differenceInCalendarDays, getDayOfYear } from 'date-fns';

import type { Airport } from '#lib/db/types.ts';
import type { FlightData } from '#lib/utils/data/data.ts';
import { orderNewestFirst } from '#lib/flight/order.ts';
import {
  isCompletedFlight,
  resolveFlightTimeline,
} from '#lib/flight/timeline.ts';

import { airportCity } from './airport-city';
import { groupTrips, sameArea } from './trips';
import type { RecapYear, RecapAirport, RecapFlight, RecapStop } from './types';

export const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month).toLocaleString('en', { month: 'long' }),
);

const regions = new Intl.DisplayNames('en', { type: 'region' });

const recapAirport = (airport: Airport | null): RecapAirport | null => {
  if (!airport) return null;
  const { id, lat, lon, country } = airport;
  const code = airport.iata || airport.icao;
  const city = airportCity(airport);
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

/** The year asked for, or the latest one if it has no flights. */
export const yearOrLatest = (years: number[], label: number) =>
  years.includes(label) ? label : (years[0] ?? label);

const DAY = 86_400_000;

/** The stop between two flights, on their actual times or else the schedule. */
const stopBetween = (flight: FlightData, next: FlightData) => {
  if (flight.datePrecision !== 'day' || next.datePrecision !== 'day')
    return null;
  const { effectiveArrival: arrival } = resolveFlightTimeline(flight.raw);
  const { effectiveDeparture: departure } = resolveFlightTimeline(next.raw);
  if (!arrival || !departure) return null;
  // A late arrival against the next flight's schedule only says that the next
  // one left late too, not when.
  const recorded = flight.arrival && next.departure;
  return recorded || departure >= arrival ? { arrival, departure } : null;
};

/** Days until the next departure, whole ones where either time is unknown. */
const daysBetween = (flight: FlightData, next?: FlightData) => {
  if (!next) return null;
  const stop = stopBetween(flight, next);
  if (stop) return (+stop.departure - +stop.arrival) / DAY;
  if (flight.datePrecision !== 'day' || next.datePrecision !== 'day')
    return null;
  return (Date.parse(next.raw.date) - Date.parse(flight.raw.date)) / DAY;
};

/*
 * What the log shows about the time after a landing. Leaving the same airport
 * within a day is a connection, unless it is to go back the way you came.
 */
const classifyStay = (flight: FlightData, next?: FlightData) => {
  const pause = daysBetween(flight, next);
  const unknown = { pause, connection: false, stayed: false, nights: null };
  if (!flight.to || !next?.from || (pause !== null && pause < 0))
    return unknown;
  if (next.from.id !== flight.to.id) return { ...unknown, stayed: true };
  const back = !!next.to && next.to.id === flight.from?.id;
  const stop = stopBetween(flight, next);
  if (stop) {
    const stayed = back || pause! >= 1;
    return {
      pause,
      connection: !stayed,
      stayed,
      nights: stayed
        ? differenceInCalendarDays(stop.departure, stop.arrival)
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

const recapFlight = (
  flight: FlightData,
  i: number,
  next?: FlightData,
): RecapFlight => {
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
    from: recapAirport(from),
    to: recapAirport(to),
    km: distance,
    minutes: seconds && seconds > 0 ? seconds / 60 : null,
    month: datePrecision === 'year' ? null : flight.date!.getMonth(),
    dayOfYear: datePrecision === 'day' ? getDayOfYear(flight.date!) - 1 : null,
    ...classifyStay(flight, next),
  };
};

const priorVisits = (log: FlightData[], label: number) => {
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
  return { known, countries };
};
const collectStops = (legs: RecapFlight[], known: Set<number>) => {
  const byId = new Map<number, RecapStop>();
  for (const leg of legs) {
    for (const airport of [leg.from, leg.to]) {
      if (!airport) continue;
      const stop: RecapStop = byId.get(airport.id) ?? {
        ...airport,
        first: !known.has(airport.id),
        legs: [],
      };
      if (stop.legs.at(-1) !== leg) stop.legs.push(leg);
      byId.set(stop.id, stop);
    }
  }
  return [...byId.values()];
};
export const buildYear = (
  log: FlightData[],
  label: number,
): RecapYear | null => {
  const inYear = (f: FlightData, y: number) => f.date!.getFullYear() === y;
  const flights = log.filter((f) => inYear(f, label));
  if (!flights.length) return null;
  const { known, countries } = priorVisits(log, label);
  const next = new Map(log.map((f, i) => [f, log[i + 1]]));
  const toLegs = (flights: FlightData[]) =>
    flights.map((f, i) => recapFlight(f, i, next.get(f)));
  const legs = toLegs(flights);
  const stops = collectStops(legs, known);
  const grouped = groupTrips(
    legs,
    toLegs(log.filter((f) => inYear(f, label - 1))),
  );
  const { base } = grouped;

  const newCountries = new Set<string>();
  if (base) {
    for (const { stayed, to } of legs) {
      if (stayed && to?.country && !countries.has(to.country))
        newCountries.add(to.country);
    }
    newCountries.delete(base.country);
  }
  return {
    label,
    flights,
    legs,
    stops,
    fresh: stops.filter((s) => s.first),
    ...grouped,
    isBase: (airport) => !!base && sameArea(airport, base),
    newCountries: newCountries.size,
  };
};
