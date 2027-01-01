import { describe, expect, it } from 'vitest';

import {
  boundsOf,
  mapRoutes,
  routeEnds,
  routeLines,
  type MapFlight,
} from './map-lines';

import type { Airport } from '#lib/db/types.ts';
import type { Point } from '#lib/map/flight-path.ts';

const airport = (id: number, lon: number, lat: number) =>
  ({ id, lon, lat }) as Airport;
const CPH = airport(1, 12.7, 55.6);
const LHR = airport(2, -0.5, 51.5);
const JFK = airport(3, -73.8, 40.6);
const flight = (
  state: MapFlight['state'],
  from = CPH,
  to = LHR,
  isQuiet = false,
): MapFlight => ({ from, to, state, isQuiet });
const routes = (...flights: MapFlight[]) => mapRoutes(flights, new Map());

describe('mapRoutes', () => {
  it('draws one line for both directions of a route', () => {
    expect(routes(flight('own'), flight('own', LHR, CPH))).toHaveLength(1);
  });

  it('shows a route as its newest flight, whatever their order', () => {
    const states = (...flights: MapFlight[]) =>
      routes(...flights).map(({ state }) => state);
    expect(states(flight('new'), flight('own'))).toEqual(['new']);
    expect(states(flight('new'), flight('added'))).toEqual(['added']);
  });

  it('prefers a flight of the chosen year over a newer one', () => {
    const [route] = routes(
      flight('added', CPH, LHR, true),
      flight('own', CPH, LHR),
    );
    expect(route).toMatchObject({ state: 'own', isQuiet: false });
  });

  it('works out the curve of a route only once', () => {
    const paths = new Map<string, Point[]>();
    const [first] = mapRoutes([flight('new')], paths);
    const [second] = mapRoutes([flight('added', LHR, CPH)], paths);
    expect(second?.points).toBe(first?.points);
  });
});

describe('boundsOf', () => {
  it('shows the flights of the file rather than all others', () => {
    const [west] = boundsOf(routes(flight('new'), flight('own', CPH, JFK)))!;
    expect(west).toBeCloseTo(-0.5);
  });

  it('shows the others when the file has nothing new', () => {
    const [west] = boundsOf(routes(flight('own', CPH, JFK)))!;
    expect(west).toBeCloseTo(-73.8);
  });

  it('leaves the map alone without flights', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf(routes(flight('new', CPH, LHR, true)))).toBeNull();
  });
});

it('gives every line and both its ends what the map colours them by', () => {
  const drawn = routes(flight('new'));
  const properties = { state: 'new', isQuiet: false };
  expect(routeLines(drawn).features).toMatchObject([
    { properties, geometry: { type: 'LineString' } },
  ]);
  expect(routeEnds(drawn).features).toMatchObject([
    { properties, geometry: { coordinates: [12.7, 55.6] } },
    { properties, geometry: { coordinates: [-0.5, 51.5] } },
  ]);
});
