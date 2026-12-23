import { geoDistance, geoInterpolate } from 'd3-geo';

import type { FitRoute } from '#lib/map/fit-geometry.ts';

type Point = [number, number];

export type Path = {
  points: Point[];
  /** Share of the way covered at each point. */
  at: number[];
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

/** The line the map draws for a flight: its recorded track or a great circle. */
export const flightPath = (
  flight: FitRoute,
  track?: readonly (readonly number[])[],
): Path => {
  const from: Point = [flight.from.lon, flight.from.lat];
  const to: Point = [flight.to.lon, flight.to.lat];
  const along = geoInterpolate(from, to);
  const points = unwrap(
    track
      ? track.map((c): Point => [c[0]!, c[1]!])
      : Array.from({ length: 97 }, (_, i) => along(i / 96)),
  );
  let sum = 0;
  const run = points.map((p, i) =>
    i ? (sum += geoDistance(points[i - 1]!, p)) : 0,
  );
  return { points, at: run.map((d) => (sum ? d / sum : 0)) };
};

/** The first part of a path, with the exact end point added. */
export const partOf = (path: Path, t: number): Point[] => {
  const next = path.at.findIndex((a) => a >= t);
  if (next <= 0) return [path.points[0]!, path.points[0]!];
  const a = path.points[next - 1]!;
  const b = path.points[next]!;
  const span = path.at[next]! - path.at[next - 1]!;
  const k = span ? (t - path.at[next - 1]!) / span : 1;
  return [
    ...path.points.slice(0, next),
    [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
  ];
};
