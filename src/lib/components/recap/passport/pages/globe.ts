import {
  geoCentroid,
  geoDistance,
  geoGraticule,
  geoOrthographic,
  geoPath,
} from 'd3-geo';

import type { PassportYear } from '#lib/components/recap/passport/passport-year.ts';

import { outlineData } from './outline-data';

const middle = (year: PassportYear): [number, number] => {
  const center = geoCentroid({
    type: 'MultiPoint',
    coordinates: year.stops.map((s) => [s.lon, s.lat]),
  });
  const first = year.stops[0];
  if (Number.isFinite(center[0])) return center;
  return first ? [first.lon, first.lat] : [0, 0];
};
const reach = (year: PassportYear) => {
  const center = middle(year);
  return Math.max(
    0.02,
    ...year.stops.map((s) => geoDistance(center, [s.lon, s.lat])),
  );
};

export const portrait = (year: PassportYear, w: number, h: number) => {
  const center = middle(year);
  const far = Math.min(reach(year), 1.45);
  const radius = Math.min(w, h) / 2;
  const scale = Math.min(radius * 7, (radius * 0.84) / Math.sin(far));
  const projection = geoOrthographic()
    .rotate([-center[0], -center[1]])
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
    land: outlineData('land') ? path(outlineData('land')!) : null,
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
      const point = projection([s.lon, s.lat]);
      return point && geoDistance(center, [s.lon, s.lat]) < 1.5
        ? [
            {
              x: point[0],
              y: point[1],
              first: s.first,
              start: s.id === year.base?.id,
            },
          ]
        : [];
    }),
  };
};
