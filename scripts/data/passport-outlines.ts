// Public domain Natural Earth 5.1.2. Run with Bun from the project root.
import { writeFileSync } from 'node:fs';
import { geoArea } from 'd3-geo';
import type {
  FeatureCollection,
  MultiPolygon,
  Polygon,
  Position,
} from 'geojson';

const source = async (name: string) => {
  const response = await fetch(
    `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_${name}.geojson`,
  );
  if (!response.ok) throw new Error(response.statusText);
  return (
    (await response.json()) as FeatureCollection<
      Polygon | MultiPolygon,
      { ISO_A2_EH: string }
    >
  ).features;
};

const simplify = (points: Position[], tolerance: number): Position[] => {
  const [x, y] = points[0]! as [number, number];
  const dx = points.at(-1)![0]! - x;
  const dy = points.at(-1)![1]! - y;
  let far = tolerance;
  let split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const u = points[i]![0]! - x;
    const v = points[i]![1]! - y;
    const t = Math.max(
      0,
      Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1)),
    );
    const distance = Math.hypot(u - t * dx, v - t * dy);
    if (distance > far) {
      far = distance;
      split = i;
    }
  }
  return split
    ? [
        ...simplify(points.slice(0, split + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(split), tolerance),
      ]
    : [points[0]!, points.at(-1)!];
};

// Encoded polyline, longitude first, to .001 degrees.
const encode = (points: Position[]) => {
  let text = '';
  const last = [0, 0];
  for (const p of points)
    for (const dim of [0, 1]) {
      const value = Math.round(p[dim]! * 1000);
      const delta = value - last[dim]!;
      last[dim] = value;
      let n = (delta << 1) ^ (delta >> 31);
      while (n >= 32) {
        text += String.fromCharCode(95 + (n & 31));
        n >>>= 5;
      }
      text += String.fromCharCode(63 + n);
    }
  return text;
};

const groups = new Map<string, Record<string, string[][]>>();
const add = (id: string, geometry: Polygon | MultiPolygon) => {
  const group = id === 'land' ? id : id[0]!;
  const countries = groups.get(group) ?? {};
  groups.set(group, countries);
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const tolerance =
    id === 'land' ? 0.15 : Math.min(0.13, Math.sqrt(geoArea(geometry)) * 0.26);
  for (const polygon of polygons) {
    const rings = polygon.map((ring, i) => {
      const points = simplify(ring, tolerance);
      // A triangle left by simplification can wind the wrong way around the globe.
      if (
        points.length >= 4 &&
        geoArea({ type: 'Polygon', coordinates: [points] }) > 2 * Math.PI !==
          i > 0
      )
        points.reverse();
      return points;
    });
    if (rings[0]!.length < 4) continue;
    (countries[id] ??= []).push(rings.filter((r) => r.length >= 4).map(encode));
  }
};

for (const feature of await source('land')) add('land', feature.geometry);
const units = await source('admin_0_map_units');
const countries = await source('admin_0_countries');
const separate = new Set(['FR', 'NL', 'NO', 'AU']);
const whole = new Set<string>();
for (const {
  properties: { ISO_A2_EH: id },
  geometry,
} of countries) {
  if (!/^[A-Z]{2}$/.test(id) || separate.has(id)) continue;
  whole.add(id);
  add(id, geometry);
}
for (const {
  properties: { ISO_A2_EH: id },
  geometry,
} of units) {
  if (!/^[A-Z]{2}$/.test(id) || whole.has(id)) continue;
  add(id, geometry);
}
for (const [group, contents] of groups)
  writeFileSync(
    `src/lib/components/recap/passport/pages/outlines/${group}.json`,
    JSON.stringify(contents),
  );
