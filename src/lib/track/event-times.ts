import { TZDate } from '@date-fns/tz';

import { distanceMeters } from './candidates';
import type { FlightTrackInput } from './schema';

import {
  TRACK_FILL_FIELDS,
  type TrackFillField,
} from '#lib/api/v1/fill-report.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import {
  getFlightDateRange,
  mergeTimeWithDate,
} from '#lib/utils/datetime/index.ts';
import type { FlightFormData } from '#lib/zod/flight.ts';

const MAX_TRANSITION_GAP_SECONDS = 60;

/** Position reports of a parked aircraft scatter by up to about this much. */
const PARKED_RADIUS_METERS = 30;
/** Faster than this at the end of a track, the aircraft is already taxiing. */
const MAX_GATE_SPEED_KT = 10;
/** A longer gap next to the gate hides when the aircraft moved. */
const MAX_GATE_GAP_SECONDS = 2 * 60;
/** Standing longer than this on the way, the aircraft may have been at a gate. */
const MAX_TAXI_STOP_SECONDS = 15 * 60;
/** From the middle of an airport, which the largest ones don't exceed. */
const MAX_GATE_DISTANCE_METERS = 10_000;
const METERS_PER_SECOND_TO_KT = 1.943844;

type EventTrack = Pick<
  FlightTrackInput,
  'coordinates' | 'times' | 'ground' | 'groundSpeedKt'
>;

/** Prefer explicit ground state; otherwise require an exact-zero altitude. */
const airborneAt = (track: EventTrack) => (i: number) =>
  track.ground
    ? track.ground[i] === false
    : (track.coordinates[i]?.[2] ?? 0) > 0;

const groundedAt = (track: EventTrack) => (i: number) =>
  track.ground ? track.ground[i] === true : track.coordinates[i]?.[2] === 0;

export const detectTrackEventTimes = (track: EventTrack) => {
  const times = track.times;
  const points = track.coordinates;
  if (!times || times.length !== points.length) {
    return { takeoff: null, landing: null };
  }
  const isAirborne = airborneAt(track);
  const isGrounded = groundedAt(track);
  const isTransition = (airborne: number, grounded: number) => {
    if (!isGrounded(grounded)) return false;
    const gap = Math.abs(times[airborne]! - times[grounded]!);
    return gap > 0 && gap <= MAX_TRANSITION_GAP_SECONDS;
  };

  // A track is one flight leg, so only the outermost airborne points count.
  // Touch-and-goes in between are neither the takeoff nor the landing.
  const first = points.findIndex((_, i) => isAirborne(i));
  const last = points.findLastIndex((_, i) => isAirborne(i));
  if (first === -1) return { takeoff: null, landing: null };
  return {
    takeoff: first > 0 && isTransition(first, first - 1) ? times[first]! : null,
    landing:
      last < points.length - 1 && isTransition(last, last + 1)
        ? times[last + 1]!
        : null,
  };
};

/*
 * When the aircraft left the gate, or reached it with the reports in reverse:
 * the report beside its parking spot, the first one in `taxi`. Null when that
 * may not have been the gate, or not the moment it moved, because the aircraft
 * was already moving there, moved during a gap, or stood somewhere else too.
 */
const findGateReport = (
  track: EventTrack,
  times: number[],
  taxi: number[],
  event: 'departure' | 'arrival',
) => {
  const metersBetween = (a: number, b: number) => {
    const [lon, lat] = track.coordinates[b]!;
    return distanceMeters(track.coordinates[a]!, { lon, lat });
  };
  const secondsBetween = (a: number, b: number) =>
    event === 'departure' ? times[b]! - times[a]! : times[a]! - times[b]!;
  const near = (a: number, b: number) =>
    metersBetween(a, b) <= PARKED_RADIUS_METERS;

  const spot = taxi[0];
  if (spot === undefined) return null;
  // A single stray position away from the spot isn't the aircraft leaving it.
  const lastParked = taxi.findLastIndex((i) => near(spot, i));
  const edge = taxi[lastParked]!;
  const beyond = taxi[lastParked + 1];
  if (beyond === undefined) return null;

  const gap = secondsBetween(edge, beyond);
  if (gap <= 0 || gap > MAX_GATE_GAP_SECONDS) return null;

  const next = edge === spot ? beyond : edge;
  const speed =
    track.groundSpeedKt?.[spot] ??
    (metersBetween(spot, next) / secondsBetween(spot, next)) *
      METERS_PER_SECOND_TO_KT;
  // Reports of the same second have no speed.
  if (!(speed <= MAX_GATE_SPEED_KT)) return null;

  let stop = beyond;
  for (const i of taxi.slice(lastParked + 1)) {
    if (!near(stop, i)) stop = i;
    else if (secondsBetween(stop, i) > MAX_TAXI_STOP_SECONDS) return null;
  }
  return event === 'departure' ? beyond : edge;
};

/*
 * When the aircraft left and reached the gate: the first report after it was
 * last where the track starts, and the first one where the track ends. Against
 * the US records (BTS) of over 40 flights, arrivals matched and departures were
 * typically 4 minutes late, as few aircraft report before the pushback.
 */
export const detectTrackGateTimes = (track: EventTrack) => {
  const times = track.times;
  const points = track.coordinates;
  const nothing = { departure: null, arrival: null };
  if (!times || times.length !== points.length) return nothing;
  const isAirborne = airborneAt(track);
  const isGrounded = groundedAt(track);
  const reports = points.map((_, i) => i);
  const first = reports.findIndex(isAirborne);
  const last = reports.findLastIndex(isAirborne);
  if (first === -1) return nothing;
  // A track that starts or ends in the air misses that gate.
  const taxiOut = isGrounded(0) ? reports.slice(0, first) : [];
  const taxiIn = isGrounded(reports.length - 1)
    ? reports.slice(last + 1).reverse()
    : [];
  const out = findGateReport(
    track,
    times,
    taxiOut.filter(isGrounded),
    'departure',
  );
  const into = findGateReport(
    track,
    times,
    taxiIn.filter(isGrounded),
    'arrival',
  );
  return {
    departure: out === null ? null : times[out]!,
    arrival: into === null ? null : times[into]!,
  };
};

/*
 * The track is compared against the first complete date and time on each side,
 * from the gate schedule down to the runway times, so a flight entered with
 * only simple times is still checked.
 */
const COMPARISON_FIELDS = {
  departure: [
    'departureScheduled',
    'departure',
    'takeoffScheduled',
    'takeoffActual',
  ],
  arrival: ['arrivalScheduled', 'arrival', 'landingScheduled', 'landingActual'],
} as const;

type FlightSide = keyof typeof COMPARISON_FIELDS;
type ComparisonField = (typeof COMPARISON_FIELDS)[FlightSide][number];

type EventAirport = { tz?: string; lat?: number; lon?: number };

/** The flight a track is checked against, with its times as instants. */
type TrackEventFlight = {
  datePrecision: FlightFormData['datePrecision'];
  from: EventAirport | null | undefined;
  to: EventAirport | null | undefined;
  /** Missing or null when not set; an invalid date stops the comparison. */
  times: Partial<Record<ComparisonField, Date | null>>;
  /** Departure date (YYYY-MM-DD), the reference when a side has no time. */
  date?: string | null;
};

export type TrackEventSkipReason =
  /** The track is more than 24 hours from the flight's times. */
  | 'mismatch'
  /** Only flights with an exact date get times. */
  | 'inexact-date'
  | 'no-airport'
  | 'no-times'
  /** The track starts (departure) or ends (arrival) in the air. */
  | 'in-air'
  | 'not-detected';

type TrackEventTime =
  { at: TZDate; reason: null } | { at: null; reason: TrackEventSkipReason };

type TrackEventMismatch = {
  side: FlightSide;
  reference: 'the original schedule' | 'the entered time' | 'the flight date';
};

type TrackEventTimes = Record<TrackFillField, TrackEventTime> & {
  mismatches: TrackEventMismatch[];
};

const findComparisonTime = (flight: TrackEventFlight, side: FlightSide) => {
  for (const field of COMPARISON_FIELDS[side]) {
    const time = flight.times[field];
    if (!time) continue;
    // Invalid time input is reported by the flight form itself.
    if (Number.isNaN(time.getTime())) return null;
    return {
      at: time.getTime(),
      reference: field.endsWith('Scheduled')
        ? ('the original schedule' as const)
        : ('the entered time' as const),
    };
  }
  return null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/*
 * A flight entered with only a date has no time to compare against, so the
 * track is checked against that day at the departure airport instead, with the
 * same 24 hours of slack on either side.
 */
const isOutsideFlightDate = (flight: TrackEventFlight, at: number) => {
  const timezone = flight.from?.tz ?? flight.to?.tz;
  if (!flight.date || !timezone) return false;
  const { start, end } = getFlightDateRange(flight.date, 'day', timezone);
  if (!start || !end) return false;
  return at < start.getTime() - DAY_MS || at > end.getTime() + DAY_MS;
};

/*
 * The rules the flight form and the server share for times from a track, so
 * the two can't drift apart. Times are detected in each airport's timezone and
 * rounded down to the minute, only for flights with an exact date, and none is
 * filled when either end of the track is more than 24 hours from the flight's
 * times, or from its date when a side has no time. A gate time also needs the
 * track to start or end at that airport, as a diverted flight parks elsewhere.
 * Existing values are not considered here; the caller decides how to merge
 * them.
 */
const resolveTrackEventTimes = (
  track: EventTrack,
  flight: TrackEventFlight,
): TrackEventTimes => {
  const runway = detectTrackEventTimes(track);
  const gate = detectTrackGateTimes(track);
  const mismatches: TrackEventMismatch[] = [];
  const reasons: Record<FlightSide, TrackEventSkipReason | null> = {
    departure: null,
    arrival: null,
  };
  const detected: DetectedTrackTimes = {
    departure: null,
    takeoffActual: null,
    landingActual: null,
    arrival: null,
  };
  const airborne = airborneAt(track);
  for (const side of ['departure', 'arrival'] as const) {
    const departure = side === 'departure';
    const end = departure ? 0 : track.coordinates.length - 1;
    const event = departure ? runway.takeoff : runway.landing;
    const time = event ?? track.times?.[end];
    const { tz, lat, lon } = (departure ? flight.from : flight.to) ?? {};
    if (!tz) {
      reasons[side] = 'no-airport';
      continue;
    }
    const comparison = findComparisonTime(flight, side);
    if (time !== undefined) {
      if (comparison) {
        if (Math.abs(time * 1000 - comparison.at) > DAY_MS) {
          mismatches.push({ side, reference: comparison.reference });
        }
      } else if (isOutsideFlightDate(flight, time * 1000)) {
        mismatches.push({ side, reference: 'the flight date' });
      }
    }
    if (flight.datePrecision !== 'day') {
      reasons[side] = 'inexact-date';
    } else if (!track.times?.length) {
      reasons[side] = 'no-times';
    } else {
      reasons[side] = airborne(end) ? 'in-air' : 'not-detected';
      // The form stores times to the minute, so round down to match what a
      // previous fill saved and avoid a conflict on every re-detection.
      const toMinute = (at: number | null) =>
        at === null ? null : new TZDate(Math.floor(at / 60) * 60_000, tz);
      detected[departure ? 'takeoffActual' : 'landingActual'] = toMinute(event);
      if (
        lat !== undefined &&
        lon !== undefined &&
        distanceMeters(track.coordinates[end]!, { lat, lon }) <=
          MAX_GATE_DISTANCE_METERS
      )
        detected[side] = toMinute(gate[side]);
    }
  }
  const result = (field: TrackFillField, side: FlightSide): TrackEventTime => {
    const at = detected[field];
    if (mismatches.length) return { at: null, reason: 'mismatch' };
    if (at) return { at, reason: null };
    return { at: null, reason: reasons[side] ?? 'not-detected' };
  };
  return {
    departure: result('departure', 'departure'),
    takeoffActual: result('takeoffActual', 'departure'),
    landingActual: result('landingActual', 'arrival'),
    arrival: result('arrival', 'arrival'),
    mismatches,
  };
};

const storedEventFlight = (flight: StoredEventFlight): TrackEventFlight => {
  const times: TrackEventFlight['times'] = {};
  // A partial date stores its first day in `departure`, which isn't a time.
  if (flight.datePrecision === 'day') {
    for (const field of [
      ...COMPARISON_FIELDS.departure,
      ...COMPARISON_FIELDS.arrival,
    ]) {
      const value = flight[field];
      times[field] = value ? new Date(value) : null;
    }
  }
  return {
    datePrecision: flight.datePrecision,
    from: flight.from,
    to: flight.to,
    times,
    date: flight.datePrecision === 'day' ? flight.date : null,
  };
};

const formEventFlight = (form: FlightFormData): TrackEventFlight => {
  const times: TrackEventFlight['times'] = {};
  for (const side of ['departure', 'arrival'] as const) {
    const timezone = side === 'departure' ? form.from?.tz : form.to?.tz;
    for (const field of COMPARISON_FIELDS[side]) {
      const date = form[field];
      const time = form[`${field}Time`];
      if (!date || !time || !timezone) continue;
      try {
        times[field] = mergeTimeWithDate(date, time, timezone);
      } catch {
        times[field] = new Date(NaN);
      }
    }
  }
  const departureDate = form.departure ?? form.departureScheduled;
  return {
    datePrecision: form.datePrecision,
    from: form.from,
    to: form.to,
    times,
    date:
      form.datePrecision === 'day' && departureDate
        ? departureDate.slice(0, 10)
        : null,
  };
};

/** A flight as stored, or as written through the API: UTC ISO times. */
export type StoredEventFlight = Pick<
  CreateFlight,
  'datePrecision' | ComparisonField | 'from' | 'to'
> &
  Partial<Pick<CreateFlight, 'date'>>;

/** Detect the times for a flight as stored or written through the API. */
export const resolveStoredTrackEventTimes = (
  track: EventTrack,
  flight: StoredEventFlight,
) => resolveTrackEventTimes(track, storedEventFlight(flight));

/** The actual times a track gives, null for those it doesn't show. */
export type DetectedTrackTimes = Record<TrackFillField, TZDate | null>;

/** Detect the times for the flight form's values. */
export const prepareTrackEventTimes = (
  track: FlightTrackInput,
  form: FlightFormData,
) => {
  const result = resolveTrackEventTimes(track, formEventFlight(form));
  const detected: DetectedTrackTimes = {
    departure: result.departure.at,
    takeoffActual: result.takeoffActual.at,
    landingActual: result.landingActual.at,
    arrival: result.arrival.at,
  };
  const warnings = result.mismatches.map(
    ({ side, reference }) =>
      `${side === 'departure' ? 'Departure' : 'Arrival'} track time differs from ${reference} by more than 24 hours. Check that this track belongs to this flight.`,
  );
  return { detected, warnings };
};

/** Clear only complete pairs that still match this upload's autofilled values. */
export const clearTrackEventTimes = (
  form: FlightFormData,
  filledTimes: Partial<FlightFormData>,
): Partial<FlightFormData> => {
  const values: Partial<FlightFormData> = {};
  for (const field of TRACK_FILL_FIELDS) {
    const timeField = `${field}Time` as const;
    if (
      filledTimes[field] &&
      filledTimes[timeField] &&
      form[field] === filledTimes[field] &&
      form[timeField] === filledTimes[timeField]
    ) {
      // A flight needs a date, and this is the only one without a schedule.
      if (field !== 'departure' || form.departureScheduled)
        values[field] = null;
      values[timeField] = null;
    }
  }
  return values;
};
