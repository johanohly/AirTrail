import type { Airport } from '#lib/db/types.ts';
import { flightPath, type Point } from '#lib/map/flight-path.ts';

export type MapFlight = {
  from: Airport;
  to: Airport;
  /** In AirTrail already, in the file, or just added from it. */
  state: 'own' | 'new' | 'added';
  /** Not in the year the user looks at. */
  isQuiet: boolean;
};
export type MapRoute = MapFlight & { points: Point[] };

const IMPORTANCE = { own: 0, new: 1, added: 2 };
const isMoreImportant = (a: MapFlight, b: MapFlight) =>
  a.isQuiet === b.isQuiet
    ? IMPORTANCE[a.state] > IMPORTANCE[b.state]
    : !a.isQuiet;

/*
 * One line for every route, drawn as the flight on it that matters most. The
 * curves stay in `paths`, as an import draws the same routes again and again.
 */
export const mapRoutes = (
  flights: readonly MapFlight[],
  paths: Map<string, Point[]>,
): MapRoute[] => {
  const routes = new Map<string, MapFlight>();
  for (const flight of flights) {
    const { from, to } = flight;
    const key = from.id < to.id ? `${from.id}-${to.id}` : `${to.id}-${from.id}`;
    const other = routes.get(key);
    if (!other || isMoreImportant(flight, other)) routes.set(key, flight);
  }
  return [...routes].map(([key, flight]) => {
    let points = paths.get(key);
    if (!points) {
      points = flightPath(flight).points;
      paths.set(key, points);
    }
    return { ...flight, points };
  });
};

const collection = <Geometry>(
  features: { geometry: Geometry; properties: object }[],
) => ({
  type: 'FeatureCollection' as const,
  features: features.map((feature) => ({
    type: 'Feature' as const,
    ...feature,
  })),
});

export const routeLines = (routes: readonly MapRoute[]) =>
  collection(
    routes.map(({ points, state, isQuiet }) => ({
      properties: { state, isQuiet },
      geometry: { type: 'LineString' as const, coordinates: points },
    })),
  );

export const routeEnds = (routes: readonly MapRoute[]) =>
  collection(
    routes.flatMap(({ from, to, state, isQuiet }) =>
      [from, to].map(({ lon, lat }) => ({
        properties: { state, isQuiet },
        geometry: { type: 'Point' as const, coordinates: [lon, lat] },
      })),
    ),
  );

export type Bounds = [west: number, south: number, east: number, north: number];

/** What the map should show: the flights of the file, or else the others. */
export const boundsOf = (routes: readonly MapRoute[]): Bounds | null => {
  const lit = routes.filter(({ isQuiet }) => !isQuiet);
  const fromFile = lit.filter(({ state }) => state !== 'own');
  const shown = fromFile.length ? fromFile : lit;
  if (!shown.length) return null;
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of shown)
    for (const [lon, lat] of points) {
      bounds[0] = Math.min(bounds[0], lon);
      bounds[1] = Math.min(bounds[1], lat);
      bounds[2] = Math.max(bounds[2], lon);
      bounds[3] = Math.max(bounds[3], lat);
    }
  return bounds;
};
