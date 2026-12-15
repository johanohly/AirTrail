// [west, south, east, north]; west > east when a country crosses the
// antimeridian.
export type CountryBox = [number, number, number, number];

export type CountryFit =
  | { bounds: [[number, number], [number, number]] }
  | { center: [number, number] };

const span = ([west, , east]: CountryBox) =>
  west <= east ? east - west : east + 360 - west;

const DEGREES = Math.PI / 180;

const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/*
 * Where the visited countries map should look. The globe camera fits a box by
 * its corners, the short way round, so a box wider than half the world would
 * end up framing the opposite side. Those get a center instead.
 */
export const countryFit = (boxes: CountryBox[]): CountryFit | null => {
  // Antarctica circles the pole, so its longitudes say nothing about where to
  // look.
  const placed = boxes.filter((box) => span(box) <= 180);
  if (!placed.length) return null;

  // Split boxes at the antimeridian so overlaps on either side merge.
  const arcs: [number, number][] = [];
  for (const [west, , east] of placed) {
    if (west <= east) arcs.push([west, east]);
    else arcs.push([west, 180], [-180, east]);
  }
  arcs.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of arcs) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  // The view covers the visited longitudes except for the widest empty gap.
  let west = merged[0]![0];
  let east = merged.at(-1)![1];
  let largestGap = west + 360 - east;
  for (let i = 1; i < merged.length; i++) {
    const gap = merged[i]![0] - merged[i - 1]![1];
    if (gap > largestGap) {
      largestGap = gap;
      west = merged[i]![0];
      east = merged[i - 1]![1] + 360;
    }
  }

  const south = Math.min(...placed.map((box) => box[1]));
  const north = Math.max(...placed.map((box) => box[3]));

  if (east - west <= 180) {
    return {
      bounds: [
        [wrap(west), south],
        [wrap(east), north],
      ],
    };
  }
  // Countries spread round the world have no gap worth framing, so face the
  // average direction of their centers. A few far-flung territories, like
  // France's Réunion, then don't drag the view away from where most are.
  let x = 0;
  let y = 0;
  let z = 0;
  for (const box of placed) {
    const longitude = (box[0] + span(box) / 2) * DEGREES;
    const latitude = ((box[1] + box[3]) / 2) * DEGREES;
    x += Math.cos(latitude) * Math.cos(longitude);
    y += Math.cos(latitude) * Math.sin(longitude);
    z += Math.sin(latitude);
  }
  const longitude =
    Math.hypot(x, y) > 1e-6
      ? Math.atan2(y, x) / DEGREES
      : wrap((west + east) / 2);
  const latitude = Math.atan2(z, Math.hypot(x, y)) / DEGREES;
  return { center: [longitude, Math.max(-60, Math.min(60, latitude))] };
};
