import {
  convertDistance,
  distanceUnitLabel,
} from '#lib/utils/preferences/index.ts';
import type { Preferences } from '#lib/zod/user.ts';

import type { RecapYear } from './types';

export const totals = (
  year: RecapYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
  landed = year.legs.length,
) => {
  const legs = year.legs.slice(0, landed);
  const stats = [
    { value: legs.length, label: legs.length === 1 ? 'flight' : 'flights' },
  ];
  if (year.legs.every((l) => l.km !== null)) {
    const km = legs.reduce((sum, l) => sum + l.km!, 0);
    stats.push({
      value: Math.round(convertDistance(km, prefs)),
      label: distanceUnitLabel(prefs),
    });
  }
  if (year.legs.every((l) => l.minutes !== null)) {
    const minutes = legs.reduce((sum, l) => sum + l.minutes!, 0);
    const hours = Math.round(minutes / 60);
    stats.push(
      minutes && !hours
        ? { value: Math.round(minutes), label: 'min in the air' }
        : {
            value: hours,
            label: hours === 1 ? 'hour in the air' : 'hours in the air',
          },
    );
  } else if (year.stops.length) {
    const value = year.stops.filter((s) => s.legs[0]!.i < landed).length;
    stats.push({ value, label: value === 1 ? 'airport' : 'airports' });
  }
  return stats;
};
