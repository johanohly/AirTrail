import { greatCircleDistance } from '#lib/utils/flight-distance.ts';

import { airportName, list } from './captions';
import { MONTHS } from './recap-year';
import type { RecapYear, RecapFlight, RecapAirport } from './types';

export type Highlight = {
  id:
    | 'new'
    | 'longest'
    | 'stay'
    | 'airport'
    | 'month'
    | 'country'
    | 'shortest'
    | 'north'
    | 'furthest';
  label: string;
  value: string;
  metric: string;
  legs: number[];
  /** Airports to name on the map. */
  places: number[];
};

type FormatDistance = (km: number) => string;
const flightIndices = (legs: RecapFlight[]) => legs.map((l) => l.i);
const airportIds = (legs: RecapFlight[]) => [
  ...new Set(
    legs.flatMap((l) => [l.from, l.to].flatMap((a) => (a ? [a.id] : []))),
  ),
];

type Route = RecapFlight & {
  from: RecapAirport;
  to: RecapAirport;
  km: number;
};
const rankedRoutes = (year: RecapYear) => {
  const routes = year.legs
    .filter(
      (flight): flight is Route =>
        !!flight.from && !!flight.to && flight.km !== null,
    )
    .sort((a, b) => b.km - a.km);

  const several =
    routes.length === year.legs.length &&
    new Set(routes.map(routeKey)).size > 1;
  return several ? routes : [];
};
const routeKey = (flight: Route) =>
  [flight.from.id, flight.to.id].sort((a, b) => a - b).join();

const newAirports = (year: RecapYear): Highlight | null => {
  if (year.fresh.length) {
    const firsts = [...new Set(year.fresh.map((s) => s.legs[0]!))];
    return {
      id: 'new',
      label: year.fresh.length === 1 ? 'New airport' : 'New airports',
      value: list(
        year.fresh.map((s) => airportName(year, s)),
        year.fresh.length > 6 ? 4 : 6,
      ),
      metric:
        year.fresh.length === 1
          ? year.fresh[0]!.countryName
          : String(year.fresh.length),
      legs: flightIndices(firsts),
      places: year.fresh.map((s) => s.id),
    };
  }

  return null;
};

const longestFlight = (
  year: RecapYear,
  routes: Route[],
  distance: FormatDistance,
): Highlight | null => {
  const longest = routes[0];
  if (longest)
    return {
      id: 'longest',
      label: 'Longest flight',
      value: `${airportName(year, longest.from)} to ${airportName(year, longest.to)}`,
      metric: distance(longest.km),
      legs: [longest.i],
      places: airportIds([longest]),
    };

  return null;
};

const longestStay = (year: RecapYear): Highlight | null => {
  const away = year.base ? year.legs.filter((l) => !year.isBase(l.to)) : [];
  const stays = away
    .flatMap((l) =>
      l.nights && l.to ? [{ leg: l, airport: l.to, nights: l.nights }] : [],
    )
    .sort((a, b) => b.nights - a.nights);
  // One of unknown length may have been the longest.
  const longer = (nights: number) =>
    away.some(
      (l) =>
        !l.connection &&
        l.nights === null &&
        (l.pause === null || l.pause + 1 > nights),
    );
  if (
    stays[0] &&
    stays[0].nights !== stays[1]?.nights &&
    !longer(stays[0].nights)
  ) {
    const { leg, airport, nights } = stays[0];
    const trip = year.trips.find((t) => t.legs.includes(leg))!;
    return {
      id: 'stay',
      label: stays.length > 1 ? 'Longest stay' : 'Stay',
      value: airportName(year, airport),
      metric: nights === 1 ? '1 night' : `${nights} nights`,
      legs: flightIndices(trip.legs),
      places: [airport.id],
    };
  }

  return null;
};

const mostUsedAirport = (year: RecapYear): Highlight | null => {
  const [first, second] = [...year.stops].sort(
    (a, b) => b.legs.length - a.legs.length,
  );
  if (
    year.legs.every((l) => l.from && l.to) &&
    first &&
    second &&
    first.legs.length > second.legs.length
  )
    return {
      id: 'airport',
      label: 'Most used airport',
      value: airportName(year, first),
      metric: `${first.legs.length} of ${year.legs.length} flights`,
      legs: flightIndices(first.legs),
      places: [first.id],
    };

  return null;
};

const busiestMonth = (year: RecapYear): Highlight | null => {
  const months = MONTHS.map((_, m) => year.legs.filter((l) => l.month === m));
  const most = Math.max(...months.map((m) => m.length));
  const top = months.flatMap((m, i) => (m.length === most ? [i] : []));
  if (
    year.legs.every((l) => l.month !== null) &&
    most > 1 &&
    top.length < 3 &&
    year.groups.length > 1
  )
    return {
      id: 'month',
      label: top.length > 1 ? 'Busiest months' : 'Busiest month',
      value: list(top.map((m) => MONTHS[m]!)),
      metric: `${most} flights${top.length > 1 ? ' each' : ''}`,
      legs: flightIndices(top.flatMap((m) => months[m]!)),
      places: airportIds(top.flatMap((m) => months[m]!)),
    };

  return null;
};

const mostAirportsInCountry = (year: RecapYear): Highlight | null => {
  const countries = new Map<string, RecapYear['stops']>();
  for (const s of year.stops)
    if (s.country)
      countries.set(s.country, [...(countries.get(s.country) ?? []), s]);
  const [widest, next] = [...countries.values()].sort(
    (a, b) => b.length - a.length,
  );
  if (widest && widest.length > 2 && widest.length > (next?.length ?? 0)) {
    const inside = new Set(widest.map((s) => s.id));
    return {
      id: 'country',
      label: 'Most airports in one country',
      value: widest[0]!.countryName,
      metric: `${widest.length} airports`,
      legs: flightIndices(
        year.legs.filter(
          (l) =>
            (l.from && inside.has(l.from.id)) || (l.to && inside.has(l.to.id)),
        ),
      ),
      places: [...inside],
    };
  }

  return null;
};

const shortestFlight = (
  year: RecapYear,
  routes: Route[],
  distance: FormatDistance,
): Highlight | null => {
  const longest = routes[0];
  const shortest = routes.at(-1);
  if (
    shortest &&
    longest &&
    year.legs.length > 8 &&
    routeKey(shortest) !== routeKey(longest)
  )
    return {
      id: 'shortest',
      label: 'Shortest flight',
      value: `${airportName(year, shortest.from)} to ${airportName(year, shortest.to)}`,
      metric: distance(shortest.km),
      legs: [shortest.i],
      places: airportIds([shortest]),
    };

  return null;
};

const furthestFromHome = (
  year: RecapYear,
  distance: FormatDistance,
  rows: (Highlight | null)[],
): Highlight | null => {
  const mentioned = new Set(rows.flatMap((row) => row?.places ?? []));
  const base = year.base;
  const furthest =
    base &&
    year.stops
      .map((stop) => ({ stop, km: greatCircleDistance(base, stop)! }))
      .sort((a, b) => b.km - a.km)[0];
  if (
    year.trips.length > 1 &&
    base &&
    furthest &&
    !mentioned.has(furthest.stop.id)
  )
    return {
      id: 'furthest',
      label: `Furthest from ${base.city}`,
      value: airportName(year, furthest.stop),
      metric: distance(furthest.km),
      legs: flightIndices(furthest.stop.legs),
      places: [furthest.stop.id],
    };

  return null;
};

const furthestNorth = (year: RecapYear): Highlight | null => {
  const north = [...year.stops].sort((a, b) => b.lat - a.lat)[0]!;
  if (year.stops.length > 8 && north.id !== year.base?.id)
    return {
      id: 'north',
      label: 'Furthest north',
      value: airportName(year, north),
      metric: `${Math.round(Math.abs(north.lat))}° ${north.lat < 0 ? 'S' : 'N'}`,
      legs: flightIndices(north.legs),
      places: [north.id],
    };

  return null;
};

export const highlights = (
  year: RecapYear,
  distance: FormatDistance,
): Highlight[] => {
  const routes = rankedRoutes(year);
  const longest = longestFlight(year, routes, distance);
  const stay = longestStay(year);
  return [
    newAirports(year),
    longest,
    stay,
    mostUsedAirport(year),
    busiestMonth(year),
    mostAirportsInCountry(year),
    shortestFlight(year, routes, distance),
    furthestFromHome(year, distance, [longest, stay]),
    furthestNorth(year),
  ]
    .filter((row) => row !== null)
    .slice(0, 5);
};
