import type { FlightTrackCoordinate } from '#lib/track/schema.ts';
import type { Preferences } from '#lib/zod/user.ts';

import type { YearMapData } from './map-data';
import { pictureTrack } from './picture-track';
import { totals } from './totals';
import type { RecapYear } from './types';

// Only this projection crosses into the image renderer. Route indices are
// positions in the year, so database flight ids aren't needed, and a recorded
// track keeps only the line it draws.
export const shareData = (
  year: RecapYear,
  geometry: YearMapData,
  prefs: Pick<Preferences, 'distanceUnit'>,
  trackFor: (flightId: number) => FlightTrackCoordinate[] | undefined,
) => ({
  label: year.label,
  geometry,
  /** The recorded line of each route that has one. */
  paths: year.legs.map((leg) => {
    const track = leg.from && leg.to ? trackFor(leg.id) : undefined;
    return track && pictureTrack(track);
  }),
  stats: totals(year, prefs),
});
export type ShareData = ReturnType<typeof shareData>;
