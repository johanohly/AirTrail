import type { Preferences } from '#lib/zod/user.ts';

import { mapData } from './map-data';
import { pictureTrack } from './picture-track';
import { totals } from './totals';
import type { RecapYear } from './types';

export type TrackFor = (
  flightId: number,
) => readonly (readonly number[])[] | undefined;

/** The recorded line of each route, where there is one. */
export const sharePaths = (year: RecapYear, trackFor?: TrackFor) =>
  year.legs.map((leg) => {
    const track = leg.from && leg.to ? trackFor?.(leg.id) : undefined;
    return track ? pictureTrack(track) : null;
  });

// Only this projection crosses into the image renderer. Route indices are
// positions in the year, so database flight ids aren't needed, and a recorded
// track keeps only the line it draws.
export const shareData = (
  year: RecapYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
  trackFor?: TrackFor,
) => ({
  label: year.label,
  geometry: mapData(year),
  paths: sharePaths(year, trackFor),
  stats: totals(year, prefs),
});
export type ShareData = ReturnType<typeof shareData>;
