import type { FlightData } from '#lib/utils/data/data.ts';

import type { Airport } from '#lib/db/types.ts';
import { parseLocalizeISO } from '#lib/utils/datetime/index.ts';

export type TimingStatus = 'early' | 'late' | null;

export const compareTiming = (actual: Date, scheduled: Date): TimingStatus => {
  if (actual < scheduled) return 'early';
  if (actual > scheduled) return 'late';
  return null;
};

export const resolveTimingStatus = ({
  gateActual,
  gateScheduled,
  runwayActual,
  runwayScheduled,
  side,
}: {
  gateActual: Date | null;
  gateScheduled: Date | null;
  runwayActual: Date | null;
  runwayScheduled: Date | null;
  side: 'departure' | 'arrival';
}): TimingStatus => {
  if (gateActual) {
    return gateScheduled ? compareTiming(gateActual, gateScheduled) : null;
  }
  if (!runwayActual) return null;
  if (runwayScheduled) return compareTiming(runwayActual, runwayScheduled);
  if (!gateScheduled) return null;

  // Taxi time is unknown, so only infer the direction that is certain.
  const status = compareTiming(runwayActual, gateScheduled);
  if (side === 'departure' && status === 'early') return 'early';
  if (side === 'arrival' && status === 'late') return 'late';
  return null;
};

export type TimingNoteTime = { label: string; date: Date };

export type TimingSummary = {
  headline: string | null;
  status: TimingStatus;
  evidence: TimingNoteTime[];
  /** The gate schedule the shown gate time is judged against. */
  scheduled: Date | null;
  /** The shown time is itself the schedule, as there is no gate actual. */
  isSchedule?: boolean;
};

const minutesBetween = (a: Date, b: Date) =>
  Math.max(1, Math.round(Math.abs(a.getTime() - b.getTime()) / 60_000));

const formatOffset = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

const summarize = (
  status: TimingStatus,
  actual: Date,
  scheduled: Date,
): string =>
  status
    ? `${formatOffset(minutesBetween(actual, scheduled))} ${status}`
    : 'On time';

/* What the time tooltip says about a flight time. Taxi time is unknown, so a
 * runway time against a gate schedule can be known without a verdict. */
export const buildTimingSummary = ({
  gateActual,
  gateScheduled,
  runwayActual,
  runwayScheduled,
  side,
}: Parameters<typeof resolveTimingStatus>[0]): TimingSummary => {
  const status = resolveTimingStatus({
    gateActual,
    gateScheduled,
    runwayActual,
    runwayScheduled,
    side,
  });

  const quiet: TimingSummary = {
    headline: null,
    status,
    evidence: [],
    scheduled: null,
  };
  if (gateActual) {
    return gateScheduled
      ? {
          ...quiet,
          headline: summarize(status, gateActual, gateScheduled),
          scheduled: gateScheduled,
        }
      : quiet;
  }
  if (!runwayActual) return quiet;

  const runwayEvidence = {
    label: side === 'departure' ? 'Took off' : 'Landed',
    date: runwayActual,
  };
  if (runwayScheduled) {
    return {
      ...quiet,
      headline: summarize(status, runwayActual, runwayScheduled),
      evidence: [runwayEvidence, { label: 'scheduled', date: runwayScheduled }],
    };
  }
  if (!gateScheduled) return quiet;
  return status
    ? {
        ...quiet,
        headline: summarize(status, runwayActual, gateScheduled),
        evidence: [runwayEvidence, { label: 'scheduled', date: gateScheduled }],
      }
    : { ...quiet, evidence: [runwayEvidence] };
};

export type FlightSideTimes = { at: Date | null; timing: TimingSummary };

const parseAirportTime = (value: string | null, airport: Airport | null) =>
  value && airport ? parseLocalizeISO(value, airport.tz) : null;

/* The time shown for one side of a flight -- the gate actual, else the gate
 * schedule -- and the verdict its tooltip explains. */
export const buildFlightSideTimes = (
  flight: FlightData,
  side: 'departure' | 'arrival',
): FlightSideTimes => {
  const departure = side === 'departure';
  const airport = departure ? flight.from : flight.to;
  const gateActual = departure ? flight.departure : flight.arrival;
  const gateScheduled = parseAirportTime(
    departure ? flight.raw.departureScheduled : flight.raw.arrivalScheduled,
    airport,
  );
  const timing = buildTimingSummary({
    gateActual,
    gateScheduled,
    runwayActual: parseAirportTime(
      departure ? flight.raw.takeoffActual : flight.raw.landingActual,
      airport,
    ),
    runwayScheduled: parseAirportTime(
      departure ? flight.raw.takeoffScheduled : flight.raw.landingScheduled,
      airport,
    ),
    side,
  });
  if (gateActual || !gateScheduled) return { at: gateActual, timing };
  return { at: gateScheduled, timing: { ...timing, isSchedule: true } };
};

export const timingClass = (status: TimingStatus) => ({
  'text-green-600 dark:text-green-400': status === 'early',
  'text-red-600 dark:text-red-400': status === 'late',
});
