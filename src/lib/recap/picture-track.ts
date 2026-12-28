type Point = [number, number];

// About a kilometre. The picture is 1080 pixels wide, so a track drawn at
// this detail still looks the same while staying small enough to compare.
const TOLERANCE = 0.01;
const round = (n: number) => Math.round(n * 1000) / 1000;

const offset = ([x, y]: Point, [ax, ay]: Point, [bx, by]: Point) => {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length))
    : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
};

/**
 * A recorded track as the picture draws it: only longitude and latitude, with
 * the points a picture can't show left out. Times and altitudes stay behind.
 */
export const pictureTrack = (
  coordinates: readonly (readonly number[])[],
): Point[] | null => {
  // Longitudes keep counting past the date line, so no step spans the globe.
  let shift = 0;
  const points = coordinates.map((c, i): Point => {
    const step = i ? c[0]! - coordinates[i - 1]![0]! : 0;
    if (step > 180) shift -= 360;
    if (step < -180) shift += 360;
    return [c[0]! + shift, c[1]!];
  });
  if (points.length < 2) return null;

  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const spans: [number, number][] = [[0, points.length - 1]];
  while (spans.length) {
    const [start, end] = spans.pop()!;
    let worst = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = offset(points[i]!, points[start]!, points[end]!);
      if (d > worst) [worst, index] = [d, i];
    }
    if (worst > TOLERANCE) {
      keep[index] = 1;
      spans.push([start, index], [index, end]);
    }
  }
  return points.flatMap((p, i): Point[] =>
    keep[i] ? [[round(p[0]), round(p[1])]] : [],
  );
};
