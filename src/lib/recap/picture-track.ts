import { reduceFlightTrackForMap } from '#lib/track/render.ts';
import type { FlightTrackCoordinate } from '#lib/track/schema.ts';

/** More points than this look the same in a picture 1080 pixels wide. */
const MAX_POINTS = 300;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** A recorded track without its altitudes and the detail no picture shows. */
export const pictureTrack = (track: FlightTrackCoordinate[]) =>
  reduceFlightTrackForMap(
    { coordinates: track.map(([lon, lat]) => [lon, lat]) },
    MAX_POINTS,
  ).coordinates.map(([lon, lat]): [number, number] => [round(lon), round(lat)]);
