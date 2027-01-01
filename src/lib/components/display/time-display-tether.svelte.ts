import { Tooltip } from '#lib/primitives/index.ts';

export type TimeDisplayMode = 'flight' | 'plain';

export type TimeDisplaySide = 'top' | 'right' | 'bottom' | 'left';

export type TimeDisplayPayload = {
  date: Date;
  airportTz: string | null;
  airportLabel: string | null;
  mode: TimeDisplayMode;
  side: TimeDisplaySide;
  headline: string | null;
  headlineStatus: 'early' | 'late' | null;
  scheduled: Date | null;
  isSchedule: boolean;
  note: string | null;
  noteZone: string | null;
  zIndex: number | undefined;
};

export const timeDisplayTether = Tooltip.createTether<TimeDisplayPayload>();
