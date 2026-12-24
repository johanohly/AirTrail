import {
  geoArea,
  geoAzimuthalEqualArea,
  geoCentroid,
  geoContains,
  geoDistance,
  geoPath,
  type GeoPermissibleObjects,
} from 'd3-geo';

import type { PassportAirport } from '#lib/components/recap/passport/passport-year.ts';

import { outlineData } from './outline-data';

export type Spot = { stop: PassportAirport; x: number; y: number };
export type Outline = {
  d: string;
  spots: Spot[];
  /** Too small to have a coast at this size, so it is drawn as dots. */
  islands: boolean;
  /** How many kilometres one unit is. */
  km: number;
};

const EARTH = 6371;

/*
 * How far a point is from a coast, in degrees. Airports are often just outside
 * a simplified coast, and the middle of a small island nearby can be closer
 * than the middle of the one they are on.
 */
const offshore = ([lon, lat]: [number, number], coast: number[][]) => {
  const narrow = Math.cos((lat * Math.PI) / 180);
  const flat = coast.map(([x, y]) => [
    (((((x! - lon + 180) % 360) + 360) % 360) - 180) * narrow,
    y! - lat,
  ]) as [number, number][];
  let near = Infinity;
  for (let i = 1; i < flat.length; i++) {
    const [x, y] = flat[i - 1]!;
    const dx = flat[i]![0] - x;
    const dy = flat[i]![1] - y;
    const t = -(x * dx + y * dy) / (dx * dx + dy * dy || 1);
    const fraction = Math.max(0, Math.min(1, t));
    near = Math.min(near, Math.hypot(x + dx * fraction, y + dy * fraction));
  }
  return near;
};

/*
 * The country in a box around 0,0, as large as it fits, with its airports.
 * Territories far from the ones used are left out, since they would shrink the
 * part that matters to nothing. A neighbour of some size stays: New Zealand is
 * not itself without its other island.
 */
export const outline = (
  code: string,
  stops: PassportAirport[],
  w: number,
  h: number,
): Outline | null => {
  const geo = outlineData(code);
  if (!geo) return null;
  const polygons = geo.coordinates;
  const parts = polygons.map((c) => {
    const g = { type: 'Polygon', coordinates: c } as GeoPermissibleObjects;
    return { c, g, area: geoArea(g), mid: geoCentroid(g) };
  });
  const coordinates = stops.map((s): [number, number] => [s.lon, s.lat]);
  const near = parts.filter((p) => geoDistance(p.mid, coordinates[0]!) < 0.62);
  const main = [...(near.length ? near : parts)].sort(
    (a, b) => b.area - a.area,
  )[0]!;
  const radius = Math.max(
    ...main.c[0]!.map((pt) => geoDistance(pt as [number, number], main.mid)),
  );
  const islands = radius < 0.006;
  const used = new Set(
    coordinates.map(
      (point) =>
        parts.find((p) => geoContains(p.g, point)) ??
        parts.reduce((a, b) =>
          offshore(point, a.c[0]!) <= offshore(point, b.c[0]!) ? a : b,
        ),
    ),
  );
  const keep = parts.filter(
    (p) =>
      used.has(p) ||
      (p.area > main.area * 0.25 &&
        geoDistance(p.mid, main.mid) < radius * 3) ||
      (geoDistance(p.mid, main.mid) < (islands ? 0.12 : radius * 1.08) &&
        (islands || p.area > main.area * 0.0012)),
  );
  const land = {
    type: 'MultiPolygon',
    coordinates: keep.map((p) => p.c),
  } as GeoPermissibleObjects;
  const mid = geoCentroid(land);
  if (!Number.isFinite(mid[0])) return null;
  const projection = geoAzimuthalEqualArea()
    .rotate([-mid[0], -mid[1]])
    .fitExtent(
      [
        [-w / 2, -h / 2],
        [w / 2, h / 2],
      ],
      {
        type: 'GeometryCollection',
        geometries: [land, { type: 'MultiPoint', coordinates }],
      } as GeoPermissibleObjects,
    );
  return {
    d: geoPath(projection).digits(1)(land)!,
    spots: stops.map((stop, i) => {
      const [x, y] = projection(coordinates[i]!)!;
      return { stop, x, y };
    }),
    islands,
    km: EARTH / projection.scale(),
  };
};

type Rect = [number, number, number, number];
const hit = (a: Rect, b: Rect) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export const placeCodes = (spots: Spot[], size: number) => {
  const gap = size * 0.72;
  const dots = spots.map((s): Rect => [s.x - 6, s.y - 6, s.x + 6, s.y + 6]);
  const taken: Rect[] = [];
  return spots.map((s) => {
    const w = size * Math.max(2.3, s.stop.code.length * 0.78);
    const sides: [number, number][] = [
      [gap + w / 2, 0],
      [-gap - w / 2, 0],
      [0, -gap - size * 0.5],
      [0, gap + size * 0.5],
      [w * 0.62, -size],
      [w * 0.62, size],
      [-w * 0.62, -size],
      [-w * 0.62, size],
    ];
    const away = (b: { x: number; y: number }) =>
      Math.sign(Math.round((b.x - s.x) / size)) * Math.sign(s.x) -
      Math.abs(b.y - s.y) / size;
    const boxes = sides.map(([dx, dy]) => ({
      x: s.x + dx,
      y: s.y + dy,
      box: [
        s.x + dx - w / 2,
        s.y + dy - size * 0.5,
        s.x + dx + w / 2,
        s.y + dy + size * 0.5,
      ] as Rect,
    }));
    // Outwards first, so a code sits beside its country and not on it.
    boxes.sort((a, b) => away(b) - away(a));
    const free = boxes.find(
      (b) =>
        !taken.some((t) => hit(t, b.box)) && !dots.some((d) => hit(d, b.box)),
    );
    if (!free) return { ...s, tx: s.x, ty: s.y, label: false };
    taken.push(free.box);
    return { ...s, label: true, tx: free.x, ty: free.y };
  });
};

export const scaleBar = (unitsPerPixel: number, longest: number) => {
  const maximum = unitsPerPixel * longest;
  const power = 10 ** Math.floor(Math.log10(maximum));
  let distance = power;
  if (maximum >= 5 * power) distance = 5 * power;
  else if (maximum >= 2 * power) distance = 2 * power;
  return { distance, w: distance / unitsPerPixel };
};
