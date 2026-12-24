import type { Preferences } from '#lib/zod/user.ts';

import { mapData } from './map-data';
import { totals } from './totals';
import type { RecapYear } from './types';

// Only this projection crosses into the image renderer. Route indices are
// positions in the year, so neither database flight ids nor tracks are needed.
export const shareData = (
  year: RecapYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
) => ({
  label: year.label,
  geometry: mapData(year),
  stats: totals(year, prefs),
});
export type ShareData = ReturnType<typeof shareData>;
