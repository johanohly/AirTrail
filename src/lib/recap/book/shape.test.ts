import { geoArea } from 'd3-geo';
import { expect, it } from 'vitest';
import type { Stop } from './data';
import { loadShape, shapeOf } from './geometry';
import { outline, placeCodes, scaleBar } from './shape';

it('keeps land on the inside of simplified coasts', async () => {
  await loadShape('land');
  const area = geoArea(shapeOf('land')!);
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
  await loadShape(id);
  const stops = coords.map(
    ([lon, lat], i) => ({ id: i, code: 'ICAO', lat, lon }) as Stop,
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
  await loadShape('XX');
  expect(outline('XX', [], 120, 120)).toBeNull();
  const spots = Array.from({ length: 300 }, (_, id) => ({
    x: 0,
    y: 0,
    stop: { id, code: 'ICAO' } as Stop,
  }));
  const placed = placeCodes(spots, 14);
  expect(placed.length).toBe(300);
  expect(placed.filter((s) => s.label).length).toBeLessThan(9);
});
