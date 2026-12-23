import { geoDistance, geoInterpolate } from 'd3-geo';

import type { Place, Year as LogYear } from '#lib/recap/data.ts';
import { getSolarPosition } from '#lib/map/time-of-day.ts';

export type Stop = Place & { first: boolean; transit: boolean };
export type Leg = {
  i: number;
  from: Place | null;
  to: Place | null;
  km: number | null;
  month: number | null;
  sky: { minutes: number; elevations: number[] } | null;
};
export type Year = {
  label: number;
  base: Place | null;
  stops: Stop[];
  legs: Leg[];
  fresh: Stop[];
};

const position = ({ lon, lat }: Place): [number, number] => [lon, lat];

export const furthestFrom = (start: Place, stops: Stop[]) =>
  stops
    .filter((s) => s.id !== start.id)
    .toSorted(
      (a, b) =>
        geoDistance(position(start), position(b)) -
        geoDistance(position(start), position(a)),
    )[0];

const skyFor = (year: LogYear, leg: LogYear['legs'][number]) => {
  const { from, to, minutes, dayOfYear } = leg;
  const departure = year.flights[leg.i]!.departure;
  if (!departure || !from || !to || !minutes || dayOfYear === null) return null;
  const interpolate = geoInterpolate(position(from), position(to));
  const n = year.legs.length > 100 ? 8 : 20;
  const elevations = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const sun = getSolarPosition(new Date(+departure + minutes * 60_000 * t));
    return Math.round(
      90 -
        (geoDistance(interpolate(t), [
          sun.subsolarLongitude,
          sun.subsolarLatitude,
        ]) *
          180) /
          Math.PI,
    );
  });
  return { minutes, elevations };
};

// Only this projection reaches the page renderer, including when sharing.
export const passportYear = (year: LogYear): Year => {
  const stops = year.stops.map(
    ({ id, code, city, country, countryName, lat, lon, first, legs }) => ({
      id,
      code,
      city,
      country,
      countryName,
      lat,
      lon,
      first,
      transit: legs.every((leg) => {
        if (leg.to?.id === id && !leg.connection) return false;
        if (leg.from?.id !== id) return true;
        const previous = year.legs[leg.i - 1];
        return previous?.to?.id === id && previous.connection;
      }),
    }),
  );
  const places = new Map(stops.map((s) => [s.id, s]));
  const legs = year.legs.map((leg) => ({
    i: leg.i,
    from: leg.from && places.get(leg.from.id)!,
    to: leg.to && places.get(leg.to.id)!,
    km: leg.km,
    month: leg.month,
    sky: skyFor(year, leg),
  }));
  return {
    label: year.label,
    base: year.base ? (places.get(year.base.id) ?? null) : null,
    stops,
    legs,
    fresh: stops.filter((s) => s.first),
  };
};
