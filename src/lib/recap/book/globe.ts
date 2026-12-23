import {
  geoCentroid,
  geoDistance,
  geoGraticule,
  geoOrthographic,
  geoPath,
} from 'd3-geo';

import type { Year } from './data';

import { shapeOf } from './geometry';

const middle = (year: Year): [number, number] => {
  const center = geoCentroid({
    type: 'MultiPoint',
    coordinates: year.stops.map((s) => [s.lon, s.lat]),
  });
  const first = year.stops[0];
  return Number.isFinite(center[0])
    ? center
    : first
      ? [first.lon, first.lat]
      : [0, 0];
};
const reach = (year: Year) => {
  const c = middle(year);
  return Math.max(
    0.02,
    ...year.stops.map((s) => geoDistance(c, [s.lon, s.lat])),
  );
};

export const portrait = (year: Year, w: number, h: number) => {
  const c = middle(year);
  const far = Math.min(reach(year), 1.45);
  const radius = Math.min(w, h) / 2;
  const scale = Math.min(radius * 7, (radius * 0.84) / Math.sin(far));
  const projection = geoOrthographic()
    .rotate([-c[0], -c[1]])
    .scale(scale)
    .translate([w / 2, h / 2])
    .clipAngle(90)
    .clipExtent([
      [-2, -2],
      [w + 2, h + 2],
    ]);
  const path = geoPath(projection).digits(1);
  const step = scale > radius * 3 ? 5 : 15;
  return {
    r: scale,
    land: shapeOf('land') ? path(shapeOf('land')!) : null,
    grid: path(geoGraticule().step([step, step])()),
    routes: year.legs.flatMap((l) =>
      l.from && l.to
        ? path({
            type: 'LineString',
            coordinates: [
              [l.from.lon, l.from.lat],
              [l.to.lon, l.to.lat],
            ],
          })
        : [],
    ),
    stops: year.stops.flatMap((s) => {
      const at = projection([s.lon, s.lat]);
      return at && geoDistance(c, [s.lon, s.lat]) < 1.5
        ? [
            {
              x: at[0],
              y: at[1],
              first: s.first,
              start: s.id === year.legs[0]?.from?.id,
            },
          ]
        : [];
    }),
  };
};
