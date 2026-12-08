/*
 * deck.gl draws a radius in meters at Web Mercator scale, which grows by
 * 1 / cos(latitude), so the same radius looks twice as large in Iceland as at
 * the equator. Scaling by cos(latitude) undoes that, so equal radii stay
 * equally large on the flat map. The globe already draws them at true size.
 */

/** Latitude at which circles keep the size they had before this correction. */
const REFERENCE_LATITUDE = 45;

const cosDegrees = (degrees: number) => Math.cos((degrees * Math.PI) / 180);

export const getFlatMapAirportRadius = (meters: number, latitude: number) =>
  (meters * cosDegrees(latitude)) / cosDegrees(REFERENCE_LATITUDE);
