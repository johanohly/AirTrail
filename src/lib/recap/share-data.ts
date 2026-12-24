import type { Preferences } from '#lib/zod/user.ts';

import { totals } from './totals';
import type { RecapYear } from './types';

const mapData = (year: RecapYear) => {
  const stops = year.stops.map(
    ({ id, code, city, lat, lon, countryName, first, legs }) => ({
      id,
      code,
      city,
      lat,
      lon,
      countryName,
      first,
      uses: legs.length,
    }),
  );
  const byId = new Map(stops.map((s) => [s.id, s]));
  const routes = year.legs.map(({ from, to }) => ({
    from: from && byId.get(from.id)!,
    to: to && byId.get(to.id)!,
  }));
  const fresh = stops.filter((s) => s.first).map((s) => s.id);
  const named = [...new Set([...fresh, ...stops.map((s) => s.id)])];
  return { stops, routes, fresh, named };
};

export type YearMapData = ReturnType<typeof mapData>;

// Only this projection crosses into the image renderer. Route indices are
// positions in the year, so neither database flight ids nor tracks are needed.
export const shareData = (
  year: RecapYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
) => ({
  label: year.label,
  geometry: mapData(year),
  stats: totals(year, prefs),
});
export type ShareData = ReturnType<typeof shareData>;
