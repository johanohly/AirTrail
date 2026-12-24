import { geoArea } from 'd3-geo';
import { expect, it } from 'vitest';

import type { PassportAirport } from '#lib/components/recap/passport/passport-year.ts';

import { outline, placeCodes, scaleBar } from './country-outlines';
import { loadOutline, outlineData } from './outline-data';

it('keeps land on the inside of simplified coasts', async () => {
  await loadOutline('land');
  const area = geoArea(outlineData('land')!);
  expect(area).toBeGreaterThan(3.5);
  expect(area).toBeLessThan(3.8);
});
it.each([
  [
    'US',
    [
      [-155, 19],
      [-74, 40],
      [-149, 61],
    ],
  ],
  [
    'MV',
    [
      [73.5, 4.2],
      [73.15, -0.69],
    ],
  ],
  ['SG', [[103.99, 1.35]]],
  [
    'DK',
    [
      [12.66, 55.6],
      [18, 56],
    ],
  ],
  ['RE', [[55.5, -20.9]]],
  [
    'FJ',
    [
      [179.8, -16.8],
      [-179.7, -16.9],
    ],
  ],
  [
    'AU',
    [
      [151, -34],
      [115, -32],
    ],
  ],
] as const)('fits every airport and the outline for %s', async (id, coords) => {
  await loadOutline(id);
  const stops = coords.map(
    ([lon, lat], i) => ({ id: i, code: 'ICAO', lat, lon }) as PassportAirport,
  );
  const shape = outline(id, stops, 200, 180)!;
  expect(shape.d).toMatch(/^M/);
  expect(shape.d).not.toMatch(/NaN|Infinity/);
  expect(shape.spots).toHaveLength(stops.length);
  for (const spot of shape.spots) {
    expect(Math.abs(spot.x)).toBeLessThanOrEqual(100.01);
    expect(Math.abs(spot.y)).toBeLessThanOrEqual(90.01);
  }
  for (const factor of [1, 0.621371, 0.539957]) {
    const bar = scaleBar(shape.km * factor, 74);
    expect(bar.w).toBeLessThanOrEqual(74);
    expect(bar.w * shape.km * factor).toBeCloseTo(bar.distance, 5);
  }
});
it('falls back to the country code and avoids overlapping labels', async () => {
  await loadOutline('XX');
  expect(outline('XX', [], 120, 120)).toBeNull();
  const spots = Array.from({ length: 300 }, (_, id) => ({
    x: 0,
    y: 0,
    stop: { id, code: 'ICAO' } as PassportAirport,
  }));
  const placed = placeCodes(spots, 14);
  expect(placed).toHaveLength(300);
  expect(placed.filter((s) => s.label).length).toBeLessThan(9);
});
it.each([
  // Just off the coast, with an islet nearer than the middle of the mainland.
  ['NZ', 'Auckland', 174.79, -37.01],
  ['NZ', 'Queenstown', 168.74, -45.02],
  ['FJ', 'Nadi', 177.44, -17.76],
  ['MY', 'Kuala Lumpur', 101.71, 2.75],
])('draws both main islands of %s for %s', async (id, _, lon, lat) => {
  await loadOutline(id);
  const [largest, second] = outlineData(id)!
    .coordinates.map((c) => geoArea({ type: 'Polygon', coordinates: c }))
    .toSorted((a, b) => b - a);
  const shape = outline(
    id,
    [{ id: 1, code: 'X', lon, lat } as PassportAirport],
    200,
    200,
  )!;
  // Equal-area, so the drawing can be measured against the globe.
  const drawn = [...shape.d.matchAll(/M([^MZ]+)/g)].map(([, ring]) => {
    const points = ring!.split('L').map((p) => p.split(',').map(Number));
    return Math.abs(
      points.reduce((sum, [x, y], i) => {
        const [u, v] = points[(i + 1) % points.length]!;
        return sum + x! * v! - u! * y!;
      }, 0) / 2,
    );
  });
  const [a, b] = drawn.toSorted((x, y) => y - x);
  expect(b! / a!).toBeCloseTo(second! / largest!, 1);
});
