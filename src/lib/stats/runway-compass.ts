import type { AirportUsageEntry } from './airport-usage';

export type CompassRunway = {
  key: string;
  label: string;
  count: number;
  /** Degrees clockwise from north, as painted on the runway: 27R is 270. */
  heading: number;
  /** Sideways position among parallels: L is -1, C or none 0, R is 1. */
  side: -1 | 0 | 1;
};

const SIDES = { L: -1, C: 0, R: 1 } as const;

/** The runways that can be drawn, leaving out names without a heading. */
export const compassRunways = (entries: AirportUsageEntry[]): CompassRunway[] =>
  entries.flatMap(({ key, label, visits }) => {
    const match = label.match(/^(\d{2})([LCR]?)$/);
    const number = Number(match?.[1]);
    if (!match || number < 1 || number > 36) return [];

    return [
      {
        key,
        label,
        count: visits.length,
        heading: number * 10,
        side: match[2] ? SIDES[match[2] as keyof typeof SIDES] : 0,
      },
    ];
  });
