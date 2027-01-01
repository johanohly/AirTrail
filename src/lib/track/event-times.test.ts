import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';

import {
  clearTrackEventTimes,
  detectTrackEventTimes,
  detectTrackGateTimes,
  prepareTrackEventTimes,
  resolveStoredTrackEventTimes,
  type StoredEventFlight,
} from './event-times';
import type { FlightTrackInput } from './schema';
import type { FlightFormData } from '#lib/zod/flight.ts';

const track = (
  altitudes: (number | undefined)[],
  times: number[],
): FlightTrackInput => ({
  sourceFormat: 'kml',
  sourceName: null,
  coordinates: altitudes.map((alt) =>
    alt === undefined ? [0, 0] : [0, 0, alt],
  ),
  times,
});
const form = {
  datePrecision: 'day',
  from: { tz: 'UTC', lat: 0, lon: 0 },
  to: { tz: 'Asia/Hong_Kong', lat: 0.83, lon: 0 },
  departureScheduled: '1970-01-01T00:00:00.000Z',
  departureScheduledTime: '00:00',
  arrivalScheduled: null,
  arrivalScheduledTime: null,
} as FlightFormData;

/** Wall-clock date and time in the detected value's airport timezone. */
const local = (date: Date | null) =>
  date ? format(date, 'yyyy-MM-dd HH:mm') : null;

describe('track event times', () => {
  it('uses the confirming report at the sixty-second boundary', () => {
    expect(
      detectTrackEventTimes(track([0, 10, 20, 0], [0, 60, 90, 150])),
    ).toEqual({
      takeoff: 60,
      landing: 150,
    });
  });
  it('rejects missing altitude, negative altitude, long gaps and duplicate timestamps', () => {
    for (const [altitudes, times] of [
      [
        [undefined, 10],
        [0, 1],
      ],
      [
        [-1, 10],
        [0, 1],
      ],
      [
        [0, 10],
        [0, 61],
      ],
      [
        [0, 10],
        [1, 1],
      ],
    ] as [(number | undefined)[], number[]][]) {
      expect(detectTrackEventTimes(track(altitudes, times))).toEqual({
        takeoff: null,
        landing: null,
      });
    }
  });
  it('accepts a seven-second takeoff gap without ground flags', () => {
    expect(detectTrackEventTimes(track([0, 10], [0, 7]))).toEqual({
      takeoff: 7,
      landing: null,
    });
  });
  it('prefers ground flags even when altitude is missing or contradicts them', () => {
    expect(
      detectTrackEventTimes({
        ...track([undefined, 0, 100], [0, 30, 60]),
        ground: [true, false, true],
      }),
    ).toEqual({ takeoff: 30, landing: 60 });
  });
  it('does not fall back to altitude when ground flags are present', () => {
    expect(
      detectTrackEventTimes({
        ...track([0, 10, 0], [0, 7, 14]),
        ground: [false, false, false],
      }),
    ).toEqual({ takeoff: null, landing: null });
  });
  it('applies the sixty-second limit to ground-flag transitions too', () => {
    expect(
      detectTrackEventTimes({
        ...track([undefined, undefined], [0, 60]),
        ground: [true, false],
      }),
    ).toEqual({ takeoff: 60, landing: null });
    expect(
      detectTrackEventTimes({
        ...track([undefined, undefined], [0, 61]),
        ground: [false, true],
      }),
    ).toEqual({ takeoff: null, landing: null });
  });
  it('keeps the first takeoff but omits landing when a circuit is unfinished', () => {
    expect(detectTrackEventTimes(track([0, 10, 0, 10], [0, 1, 2, 3]))).toEqual({
      takeoff: 1,
      landing: null,
    });
  });
  it('selects the first takeoff and final landing after multiple touch-and-goes', () => {
    expect(
      detectTrackEventTimes(
        track([0, 10, 0, 10, 0, 10, 0, 0], [0, 10, 20, 30, 40, 50, 60, 70]),
      ),
    ).toEqual({ takeoff: 10, landing: 60 });
  });
  it('handles touch-and-goes using ground flags rather than altitude', () => {
    expect(
      detectTrackEventTimes({
        ...track([100, 100, 100, 100, 100], [0, 10, 20, 30, 40]),
        ground: [true, false, true, false, true],
      }),
    ).toEqual({ takeoff: 10, landing: 40 });
  });
  it('does not reuse an earlier touchdown when later transitions exceed sixty seconds', () => {
    expect(
      detectTrackEventTimes(track([0, 10, 0, 10, 0], [0, 10, 20, 90, 160])),
    ).toEqual({ takeoff: 10, landing: null });
  });
  it('leaves landing empty when ground flags show flight continuing', () => {
    expect(
      detectTrackEventTimes({
        ...track([0, 0, 0, 0], [0, 10, 20, 90]),
        ground: [true, false, true, false],
      }),
    ).toEqual({ takeoff: 10, landing: null });
  });
  it('allows a go-around without ground contact before the final landing', () => {
    expect(
      detectTrackEventTimes(track([0, 100, 10, 100, 0], [0, 10, 20, 30, 40])),
    ).toEqual({ takeoff: 10, landing: 40 });
  });
  it('can detect landing when the initial takeoff is outside track coverage', () => {
    expect(detectTrackEventTimes(track([100, 0], [0, 10]))).toEqual({
      takeoff: null,
      landing: 10,
    });
  });
  it('ignores a touchdown and liftoff when the track starts and ends airborne', () => {
    expect(detectTrackEventTimes(track([100, 0, 100], [0, 10, 20]))).toEqual({
      takeoff: null,
      landing: null,
    });
  });
  it('does not take a touch-and-go liftoff for the takeoff when the first one has a gap', () => {
    expect(
      detectTrackEventTimes(track([0, 10, 0, 10, 0], [0, 90, 100, 110, 120])),
    ).toEqual({ takeoff: null, landing: 120 });
  });
  it('detects both sides regardless of existing values', () => {
    const { detected } = prepareTrackEventTimes(track([0, 10, 0], [0, 1, 2]), {
      ...form,
      takeoffActual: '1970-01-01T00:00:00.000Z',
      takeoffActualTime: '12:00',
    });
    expect(local(detected.takeoffActual)).toBe('1970-01-01 00:00');
    expect(local(detected.landingActual)).toBe('1970-01-01 08:00');
  });
  it('rounds detected times down to the minute', () => {
    const { detected } = prepareTrackEventTimes(
      track([0, 10, 0], [100, 159, 219]),
      form,
    );
    expect(detected.takeoffActual?.getTime()).toBe(120_000);
    expect(detected.landingActual?.getTime()).toBe(180_000);
  });
  it('fills nothing when either side is over 24 hours from the schedule', () => {
    const result = prepareTrackEventTimes(track([0, 10], [90000, 90001]), form);
    expect(Object.values(result.detected)).toEqual([null, null, null, null]);
    expect(result.warnings).toHaveLength(1);
  });
  it('does not fill times on partial-date flights', () => {
    const { detected } = prepareTrackEventTimes(track([0, 10, 0], [0, 1, 2]), {
      ...form,
      datePrecision: 'month',
    });
    expect(Object.values(detected)).toEqual([null, null, null, null]);
  });
  it('allows exactly 24 hours and converts arrival to the airport day', () => {
    const result = prepareTrackEventTimes(
      track([0, 10, 0], [86397, 86400, 86403]),
      form,
    );
    expect(result.warnings).toEqual([]);
    expect(local(result.detected.takeoffActual)).toBe('1970-01-02 00:00');
    expect(local(result.detected.landingActual)).toBe('1970-01-02 08:00');
  });
  it('validates track endpoints when event detection is unavailable', () => {
    expect(
      prepareTrackEventTimes(track([10, 20], [90000, 90010]), form).warnings,
    ).toHaveLength(1);
  });
  it('detects times in the airport timezone', () => {
    const { detected } = prepareTrackEventTimes(
      track([0, 10], [46800, 46803]),
      { ...form, departureScheduled: null, departureScheduledTime: null },
    );
    expect(local(detected.takeoffActual)).toBe('1970-01-01 13:00');
    expect(detected.takeoffActual?.timeZone).toBe('UTC');
  });
  it('skips only the side whose airport is missing', () => {
    const input = track([0, 10, 0], [0, 1, 2]);
    const withoutDeparture = prepareTrackEventTimes(input, {
      ...form,
      from: null,
    } as unknown as FlightFormData);
    expect(withoutDeparture.detected.takeoffActual).toBeNull();
    expect(local(withoutDeparture.detected.landingActual)).toBe(
      '1970-01-01 08:00',
    );
    const withoutArrival = prepareTrackEventTimes(input, {
      ...form,
      to: null,
    } as unknown as FlightFormData);
    expect(local(withoutArrival.detected.takeoffActual)).toBe(
      '1970-01-01 00:00',
    );
    expect(withoutArrival.detected.landingActual).toBeNull();
  });
  it('clears only the values a track filled', () => {
    const values = {
      takeoffActual: '1970-01-01T00:00:00.000Z',
      takeoffActualTime: '00:00',
      landingActual: '1970-01-01T00:00:00.000Z',
      landingActualTime: '08:00',
    };
    const populated = { ...form, ...values };
    const cleared = {
      ...populated,
      ...clearTrackEventTimes(populated, values),
    };
    expect(cleared.takeoffActual).toBeNull();
    expect(cleared.takeoffActualTime).toBeNull();
    expect(cleared.landingActual).toBeNull();
    expect(cleared.landingActualTime).toBeNull();
  });
  it('preserves manual entries and edits when clearing track times', () => {
    const filled = {
      takeoffActual: '1970-01-01T00:00:00.000Z',
      takeoffActualTime: '00:00',
    };
    expect(clearTrackEventTimes({ ...form, ...filled }, {})).toEqual({});
    expect(
      clearTrackEventTimes(
        { ...form, ...filled, takeoffActualTime: '00:05' },
        filled,
      ),
    ).toEqual({});
  });
});

describe('track gate times', () => {
  /** Reports `meters` along the ground from the start, at `alt`. */
  const taxi = (
    points: [meters: number, alt: number, time: number, speed?: number][],
  ): FlightTrackInput => ({
    sourceFormat: 'kml',
    sourceName: null,
    coordinates: points.map(([meters, alt]) => [0, meters / 111_195, alt]),
    times: points.map(([, , time]) => time),
    groundSpeedKt: points.every(([, , , speed]) => speed !== undefined)
      ? points.map(([, , , speed]) => speed!)
      : undefined,
  });
  const flown = taxi([
    [0, 0, 0, 0],
    [8, 0, 60, 0],
    [90, 0, 120, 6],
    [2000, 0, 500, 120],
    [4000, 100, 530, 150],
    [90_000, 0, 4200, 110],
    [92_000, 0, 4300, 12],
    [92_010, 0, 4330, 0],
  ]);

  it('goes by leaving the first spot and reaching the last one', () => {
    expect(detectTrackGateTimes(flown)).toEqual({
      departure: 120,
      arrival: 4300,
    });
  });
  it('works out the speed when the track has none', () => {
    expect(
      detectTrackGateTimes({ ...flown, groundSpeedKt: undefined }),
    ).toEqual({ departure: 120, arrival: 4300 });
    const taxiing = taxi([
      [0, 0, 0],
      [500, 0, 30],
      [4000, 100, 90],
      [90_000, 0, 4000],
      [90_600, 0, 4030],
    ]);
    expect(detectTrackGateTimes(taxiing)).toEqual({
      departure: null,
      arrival: null,
    });
  });
  it('leaves out a side where the track starts or ends while taxiing', () => {
    const groundSpeedKt = [...flown.groundSpeedKt!];
    groundSpeedKt[0] = 18;
    groundSpeedKt[7] = 25;
    expect(detectTrackGateTimes({ ...flown, groundSpeedKt })).toEqual({
      departure: null,
      arrival: null,
    });
  });
  it('leaves out a side where the track starts or ends in the air', () => {
    expect(
      detectTrackGateTimes(
        taxi([
          [0, 500, 0, 150],
          [4000, 900, 30, 160],
          [90_000, 500, 4000, 150],
        ]),
      ),
    ).toEqual({ departure: null, arrival: null });
  });
  it('leaves out a departure hidden by a gap in the reports', () => {
    const times = flown.times!.map((time, i) => (i < 2 ? time - 1700 : time));
    expect(detectTrackGateTimes({ ...flown, times }).departure).toBeNull();
  });
  it('leaves out both when every report is close together but moving', () => {
    const rolling = (from: number, time: number) =>
      Array.from(
        { length: 30 },
        (_, i) => [from + i * 16, 0, time + i * 2] as [number, number, number],
      );
    expect(
      detectTrackGateTimes(
        taxi([
          ...rolling(0, 0),
          [4000, 100, 90],
          [88_000, 100, 4000],
          ...rolling(90_000, 4010),
        ]),
      ),
    ).toEqual({ departure: null, arrival: null });
  });

  /** Half an hour at the gate on both ends, out at 30 min and in at 102. */
  const parked = (from: number, to: number, meters: number) =>
    Array.from(
      { length: to - from },
      (_, i) =>
        [meters + (i % 3) * 4, 0, (from + i) * 60] as [number, number, number],
    );
  const waiting = [
    ...parked(0, 30, 0),
    [90, 0, 30 * 60],
    [1500, 0, 35 * 60],
    [3000, 0, 40 * 60],
    [6000, 300, 40 * 60 + 30],
    [90_000, 300, 95 * 60],
    [93_000, 0, 95 * 60 + 30],
    [94_000, 0, 101 * 60],
    ...parked(102, 132, 95_000),
  ] as [number, number, number][];
  const minutes = (track: FlightTrackInput) => {
    const { departure, arrival } = detectTrackGateTimes(track);
    return [departure && departure / 60, arrival && arrival / 60];
  };
  it('ignores a stray position while the aircraft is parked', () => {
    const stray = waiting.map(([meters, alt, time]) =>
      time === 600 || time === 120 * 60
        ? ([meters + 70, alt, time] as [number, number, number])
        : ([meters, alt, time] as [number, number, number]),
    );
    expect(minutes(taxi(stray))).toEqual([30, 102]);
  });
  it('leaves out a side where the aircraft stood somewhere else as well', () => {
    expect(
      minutes(
        taxi([
          [-2000, 0, -300],
          [-1900, 0, -240],
          ...waiting,
          [95_300, 0, 133 * 60],
          [97_000, 0, 140 * 60],
        ]),
      ),
    ).toEqual([null, null]);
  });
  it('leaves out reports that are in the wrong order', () => {
    expect(minutes(taxi([...waiting].reverse()))).toEqual([null, null]);
  });
  it('needs a flight, and fits the form in each airport timezone', () => {
    expect(
      detectTrackGateTimes(
        taxi([
          [0, 0, 0, 0],
          [90, 0, 60, 5],
          [95, 0, 90, 0],
        ]),
      ),
    ).toEqual({ departure: null, arrival: null });
    const { detected } = prepareTrackEventTimes(flown, form);
    expect(local(detected.departure)).toBe('1970-01-01 00:02');
    expect(local(detected.arrival)).toBe('1970-01-01 09:11');
  });
  it('leaves out the gate at another airport after a diversion', () => {
    const { detected } = prepareTrackEventTimes(flown, {
      ...form,
      to: { ...form.to!, lat: 5 },
    });
    expect(local(detected.departure)).toBe('1970-01-01 00:02');
    expect(detected.arrival).toBeNull();
  });
  it('clears the departure date too, unless the flight has no other', () => {
    const filled = {
      departure: '1970-01-02T00:00:00.000Z',
      departureTime: '00:02',
    };
    const scheduled = { ...form, ...filled };
    expect(clearTrackEventTimes(scheduled, filled)).toEqual({
      departure: null,
      departureTime: null,
    });
    expect(
      clearTrackEventTimes({ ...scheduled, departureScheduled: null }, filled),
    ).toEqual({ departureTime: null });
  });
});

describe('track timing check', () => {
  const twoDaysLater = {
    ...form,
    departureScheduled: null,
    departureScheduledTime: null,
    departure: '1970-01-03T00:00:00.000Z',
    departureTime: '00:00',
    arrival: '1970-01-03T00:00:00.000Z',
    arrivalTime: '09:00',
  } as FlightFormData;
  const endpoints = track([undefined, undefined], [0, 3600]);

  it('compares against the entered times when there is no schedule', () => {
    expect(prepareTrackEventTimes(endpoints, twoDaysLater).warnings).toEqual([
      'Departure track time differs from the entered time by more than 24 hours. Check that this track belongs to this flight.',
      'Arrival track time differs from the entered time by more than 24 hours. Check that this track belongs to this flight.',
    ]);
  });

  it('prefers the schedule over the entered time on each side', () => {
    const { warnings } = prepareTrackEventTimes(endpoints, {
      ...twoDaysLater,
      departureScheduled: '1970-01-01T00:00:00.000Z',
      departureScheduledTime: '00:00',
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^Arrival/);
  });

  it('falls back to runway times when no gate time is complete', () => {
    const { warnings } = prepareTrackEventTimes(endpoints, {
      ...twoDaysLater,
      departureTime: null,
      arrival: null,
      takeoffScheduled: '1970-01-03T00:00:00.000Z',
      takeoffScheduledTime: '00:00',
      landingActual: '1970-01-01T00:00:00.000Z',
      landingActualTime: '09:00',
    });
    expect(warnings).toEqual([
      'Departure track time differs from the original schedule by more than 24 hours. Check that this track belongs to this flight.',
    ]);
  });
});

describe('stored flight track times', () => {
  // Takeoff at 07:00:30 UTC, landing at 08:59:45 UTC.
  const stored = track([0, 10, 10, 0], [25170, 25230, 32370, 32385]);
  const flight = {
    datePrecision: 'day',
    from: { tz: 'UTC' },
    to: { tz: 'Asia/Hong_Kong' },
    departureScheduled: '1970-01-01T07:00:00.000Z',
    departure: null,
    takeoffScheduled: null,
    takeoffActual: null,
    arrivalScheduled: null,
    arrival: '1970-01-01T09:05:00.000Z',
    landingScheduled: null,
    landingActual: null,
  } satisfies StoredEventFlight;
  /** UTC ISO string as stored, or the reason nothing was detected. */
  const iso = (result: ReturnType<typeof resolveStoredTrackEventTimes>) => {
    const side = ({ at, reason }: typeof result.takeoffActual) =>
      at ? new Date(at.getTime()).toISOString() : reason;
    return {
      takeoff: side(result.takeoffActual),
      landing: side(result.landingActual),
    };
  };

  it('detects both sides rounded down to the minute', () => {
    expect(iso(resolveStoredTrackEventTimes(stored, flight))).toEqual({
      takeoff: '1970-01-01T07:00:00.000Z',
      landing: '1970-01-01T08:59:00.000Z',
    });
  });
  it('gives the same times as the flight form for the same track', () => {
    const { detected } = prepareTrackEventTimes(stored, {
      ...form,
      departureScheduled: '1970-01-01T00:00:00.000Z',
      departureScheduledTime: '07:00',
    });
    const result = resolveStoredTrackEventTimes(stored, flight);
    expect(result.takeoffActual.at?.getTime()).toBe(
      detected.takeoffActual?.getTime(),
    );
    expect(result.landingActual.at?.getTime()).toBe(
      detected.landingActual?.getTime(),
    );
    expect(result.landingActual.at?.timeZone).toBe('Asia/Hong_Kong');
  });
  it('detects regardless of a stored takeoff or landing', () => {
    expect(
      iso(
        resolveStoredTrackEventTimes(stored, {
          ...flight,
          takeoffActual: '1970-01-01T07:05:00.000Z',
        }),
      ).takeoff,
    ).toBe('1970-01-01T07:00:00.000Z');
  });
  it('detects nothing on partial-date flights, ignoring their stored day', () => {
    expect(
      iso(
        resolveStoredTrackEventTimes(stored, {
          ...flight,
          datePrecision: 'month',
          departure: '1970-03-01T00:00:00.000Z',
        }),
      ),
    ).toEqual({ takeoff: 'inexact-date', landing: 'inexact-date' });
  });
  it('detects nothing when either side is over 24 hours from the flight', () => {
    const result = resolveStoredTrackEventTimes(stored, {
      ...flight,
      arrival: '1970-01-03T09:05:00.000Z',
    });
    expect(iso(result)).toEqual({ takeoff: 'mismatch', landing: 'mismatch' });
    expect(result.mismatches).toEqual([
      { side: 'arrival', reference: 'the entered time' },
    ]);
  });
  it('detects a side without flight times to compare against', () => {
    expect(
      iso(
        resolveStoredTrackEventTimes(stored, {
          ...flight,
          departureScheduled: null,
          arrival: null,
        }),
      ),
    ).toEqual({
      takeoff: '1970-01-01T07:00:00.000Z',
      landing: '1970-01-01T08:59:00.000Z',
    });
  });
  it('skips a side without an airport', () => {
    expect(
      iso(resolveStoredTrackEventTimes(stored, { ...flight, to: null })),
    ).toEqual({ takeoff: '1970-01-01T07:00:00.000Z', landing: 'no-airport' });
  });
  it('says when the track starts or ends in the air', () => {
    expect(
      iso(
        resolveStoredTrackEventTimes(
          track([10, 10, 0], [25170, 25230, 25260]),
          flight,
        ),
      ),
    ).toEqual({ takeoff: 'in-air', landing: '1970-01-01T07:01:00.000Z' });
    expect(
      iso(resolveStoredTrackEventTimes(track([0, 10], [25170, 25230]), flight))
        .landing,
    ).toBe('in-air');
  });
  it('tells a missing transition apart from a track without timestamps', () => {
    expect(
      iso(resolveStoredTrackEventTimes(track([0, 10], [25170, 25300]), flight))
        .takeoff,
    ).toBe('not-detected');
    expect(
      iso(
        resolveStoredTrackEventTimes(
          {
            coordinates: [
              [0, 0, 0],
              [0, 0, 10],
            ],
          },
          flight,
        ),
      ),
    ).toEqual({ takeoff: 'no-times', landing: 'no-times' });
  });

  describe('on a flight with only a date', () => {
    const dateOnly = {
      ...flight,
      date: '1970-01-01',
      departureScheduled: null,
      arrival: null,
    } satisfies StoredEventFlight;

    it('detects a track flown on that date', () => {
      expect(iso(resolveStoredTrackEventTimes(stored, dateOnly))).toEqual({
        takeoff: '1970-01-01T07:00:00.000Z',
        landing: '1970-01-01T08:59:00.000Z',
      });
    });
    it('allows the same 24 hours of slack as a flight with times', () => {
      for (const date of ['1969-12-31', '1970-01-02']) {
        expect(
          iso(resolveStoredTrackEventTimes(stored, { ...dateOnly, date }))
            .takeoff,
        ).toBe('1970-01-01T07:00:00.000Z');
      }
    });
    it('detects nothing when the track is from another day', () => {
      const result = resolveStoredTrackEventTimes(stored, {
        ...dateOnly,
        date: '1970-03-01',
      });
      expect(iso(result)).toEqual({ takeoff: 'mismatch', landing: 'mismatch' });
      expect(result.mismatches).toEqual([
        { side: 'departure', reference: 'the flight date' },
        { side: 'arrival', reference: 'the flight date' },
      ]);
    });
    it('warns in the flight form too', () => {
      const { detected, warnings } = prepareTrackEventTimes(stored, {
        ...form,
        departure: '1970-03-01T00:00:00.000Z',
        departureTime: null,
        departureScheduled: null,
        departureScheduledTime: null,
      });
      expect(Object.values(detected)).toEqual([null, null, null, null]);
      expect(warnings[0]).toBe(
        'Departure track time differs from the flight date by more than 24 hours. Check that this track belongs to this flight.',
      );
    });
    it('uses the date only for a side without a time', () => {
      // Departure has a matching time; arrival falls back to the wrong date.
      const result = resolveStoredTrackEventTimes(stored, {
        ...dateOnly,
        date: '1970-03-01',
        departureScheduled: '1970-01-01T07:00:00.000Z',
      });
      expect(result.mismatches).toEqual([
        { side: 'arrival', reference: 'the flight date' },
      ]);
    });
  });
});
