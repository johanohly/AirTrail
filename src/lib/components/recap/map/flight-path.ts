import { geoDistance, geoInterpolate } from 'd3-geo';

import type { FitRoute } from '#lib/map/fit-geometry.ts';
import { prepareFlightTrackDisplaySegments } from '#lib/map/flight-track-display-geometry.ts';
import type { YearMapData } from '#lib/recap/map-data.ts';
import type { FlightTrackCoordinate } from '#lib/track/schema.ts';

export type Point = [number, number];

type Path = {
  points: Point[];
  /** Share of the way covered at each point. */
  progress: number[];
};

/** Keeps a line whole where it crosses the date line. */
const unwrap = (points: Point[]) => {
  let shift = 0;
  return points.map((p, i): Point => {
    const step = i ? p[0] - points[i - 1]![0] : 0;
    if (step > 180) shift -= 360;
    if (step < -180) shift += 360;
    return [p[0] + shift, p[1]];
  });
};

// A track only keeps the points a great circle between its neighbours misses,
// so the curve has to be put back, most visibly over an ocean.
const trackPoints = (track: FlightTrackCoordinate[]): Point[] => [
  [track[0]![0], track[0]![1]],
  ...prepareFlightTrackDisplaySegments(track).flatMap(
    ({ subdivisionDepth, coordinateAt }) => {
      const steps = 2 ** subdivisionDepth;
      return Array.from({ length: steps }, (_, i): Point => {
        const [lon, lat] = coordinateAt((i + 1) / steps);
        return [lon, lat];
      });
    },
  ),
];

/** The line the map draws for a flight: its recorded track or a great circle. */
export const flightPath = (
  flight: FitRoute,
  track?: FlightTrackCoordinate[],
): Path => {
  const from: Point = [flight.from.lon, flight.from.lat];
  const to: Point = [flight.to.lon, flight.to.lat];
  const along = geoInterpolate(from, to);
  const points = unwrap(
    track
      ? trackPoints(track)
      : Array.from({ length: 97 }, (_, i) => along(i / 96)),
  );
  let sum = 0;
  const run = points.map((point, index) => {
    if (index) sum += geoDistance(points[index - 1]!, point);
    return sum;
  });
  return { points, progress: run.map((d) => (sum ? d / sum : 0)) };
};

/** Points spread evenly along a path, however unevenly it was recorded. */
export const spreadAlong = ({ points, progress }: Path, count: number) => {
  let next = 1;
  return Array.from({ length: count }, (_, i): Point => {
    const t = i / count;
    while (next < points.length - 1 && progress[next]! < t) next += 1;
    const a = points[next - 1]!;
    const b = points[next]!;
    const span = progress[next]! - progress[next - 1]!;
    const k = span ? (t - progress[next - 1]!) / span : 0;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  });
};

/** The first part of a path, with the exact end point added. */
export const partOf = (path: Path, t: number): Point[] => {
  const next = path.progress.findIndex((a) => a >= t);
  if (next <= 0) return [path.points[0]!, path.points[0]!];
  const a = path.points[next - 1]!;
  const b = path.points[next]!;
  const span = path.progress[next]! - path.progress[next - 1]!;
  const k = span ? (t - path.progress[next - 1]!) / span : 1;
  return [
    ...path.points.slice(0, next),
    [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
  ];
};

export const flightPaths = (
  geometry: YearMapData,
  trackFor?: (index: number) => FlightTrackCoordinate[] | undefined,
) =>
  geometry.routes.map(({ from, to }, index) => {
    const track = trackFor?.(index);
    const route = from && to ? { from, to } : null;
    return { route, track, path: route ? flightPath(route, track) : null };
  });
export type FlightPaths = ReturnType<typeof flightPaths>;

export const routeLines = (routes: FlightPaths, ids: number[]) => ({
  type: 'FeatureCollection' as const,
  features: ids.flatMap((id) => {
    const path = routes[id]?.path;
    return path
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: {
              type: 'LineString' as const,
              coordinates: path.points,
            },
          },
        ]
      : [];
  }),
});
