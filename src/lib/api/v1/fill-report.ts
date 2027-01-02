import { AIRPORT_DETAIL_NAMES } from '#lib/flight/fields.ts';

/*
 * What a write that fills a flight from a source (a track or a flight lookup)
 * did with each field the source offered. API and MCP clients read it to find
 * values that differ from what's stored, and can ask for those fields to be
 * overwritten.
 */

export const FILL_ACTIONS = [
  /** The field was empty and now has the source's value. */
  'filled',
  /** The stored value differs from the source's and was kept. */
  'kept',
  /** The stored value already matches the source's. */
  'unchanged',
  /** The stored value was replaced, because the caller asked for it. */
  'overwritten',
  /** The source's value wasn't used; `reason` says why. */
  'skipped',
] as const;

export type FillAction = (typeof FILL_ACTIONS)[number];

export type FillReportEntry = {
  current: string | null;
  proposed: string | null;
  action: FillAction;
  reason?: string;
};

export type FillReport<F extends string> = Partial<Record<F, FillReportEntry>>;

/** Whether the write changed any field. */
export const fillWrote = (report: FillReport<string>) =>
  Object.values(report).some(
    (entry) => entry?.action === 'filled' || entry?.action === 'overwritten',
  );

/** Stored times are kept to the minute, so two times match within one. */
export const sameMinute = (a: string, b: string) =>
  Math.floor(Date.parse(a) / 60_000) === Math.floor(Date.parse(b) / 60_000);

/**
 * How a source value relates to the stored one: `filled` when nothing is
 * stored, `unchanged` when they match, and otherwise `overwritten` if the
 * caller asked for it, else `kept`.
 */
export const fillAction = ({
  empty,
  equal,
  overwrite,
}: {
  empty: boolean;
  equal: boolean;
  overwrite: boolean;
}): Exclude<FillAction, 'skipped'> => {
  if (empty) return 'filled';
  if (equal) return 'unchanged';
  return overwrite ? 'overwritten' : 'kept';
};

export const RUNWAY_FILL_FIELDS = ['takeoffActual', 'landingActual'] as const;
/** The fields a track can fill. */
export const TRACK_FILL_FIELDS = [
  'departure',
  ...RUNWAY_FILL_FIELDS,
  'arrival',
] as const;
export type TrackFillField = (typeof TRACK_FILL_FIELDS)[number];

/**
 * The fields a flight lookup can overwrite. The airline, route and flight
 * number identify the flight, so a lookup never changes them once set.
 */
export const LOOKUP_OVERWRITE_FIELDS = [
  'aircraft',
  'aircraftReg',
  ...AIRPORT_DETAIL_NAMES,
  'departure',
  'arrival',
  'departureScheduled',
  'arrivalScheduled',
  'takeoffActual',
  'landingActual',
] as const;
export type LookupOverwriteField = (typeof LOOKUP_OVERWRITE_FIELDS)[number];
