import { geoDistance, geoInterpolate } from 'd3-geo';
import { expect, it } from 'vitest';

import { reduceFlightTrackForMap } from '#lib/track/render.ts';

import { flightPath, partOf, spreadAlong } from './flight-path';

const route = {
  from: { id: 1, lat: -37, lon: 174 },
  to: { id: 2, lat: -18, lon: -178 },
};

it('follows the short arc across the date line in the southern hemisphere', () => {
  const path = flightPath(route);
  expect(path.points.at(-1)?.[0]).toBeCloseTo(182);
  expect(
    path.points.every(([lon, lat]) => lon >= 174 && lon <= 182 && lat < 0),
  ).toBe(true);
  expect(partOf(path, 1).at(-1)).toEqual(path.points.at(-1));
});

it('unwraps a recorded track and keeps a stationary loop finite', () => {
  const path = flightPath(route, [
    [174, -37],
    [179, -29],
    [-178, -18],
  ]);
  expect(path.points.at(-1)).toEqual([182, -18]);
  const loop = flightPath({ from: route.from, to: route.from });
  expect(partOf(loop, 0.5)).toEqual([
    [174, -37],
    [174, -37],
  ]);
});

it('curves a track over an ocean, where hardly any points are left', () => {
  const from = { id: 3, lat: 40.64, lon: -73.78 };
  const to = { id: 4, lat: 51.47, lon: -0.46 };
  const along = geoInterpolate([from.lon, from.lat], [to.lon, to.lat]);
  const { coordinates } = reduceFlightTrackForMap({
    coordinates: Array.from({ length: 500 }, (_, i) => along(i / 499)),
  });
  expect(coordinates.length).toBeLessThan(20);

  const path = flightPath({ from, to }, coordinates);
  const halfway = spreadAlong(path, 2)[1]!;
  expect(geoDistance(halfway, along(0.5)) * 6371).toBeLessThan(5);
});

it('spreads points evenly along a track recorded mostly near the airports', () => {
  const path = flightPath(route, [
    [174, -37],
    [174.01, -36.99],
    [174.02, -36.98],
    [-178, -18],
  ]);
  const spread = spreadAlong(path, 10);
  const steps = spread
    .slice(1)
    .map((point, i) => geoDistance(spread[i]!, point));
  expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
});
