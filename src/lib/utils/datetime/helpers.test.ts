import { describe, expect, it } from 'vitest';

import {
  calendarDayOffset,
  getFlightDateRange,
  supportsMonthBreakdown,
  supportsWeekdayBreakdown,
} from './helpers';

describe('getFlightDateRange', () => {
  it('returns a full-year range for year precision', () => {
    const { start, end } = getFlightDateRange('2024-01-01', 'year', 'UTC');

    expect(new Date(start?.toISOString() ?? '').toISOString()).toBe(
      '2024-01-01T00:00:00.000Z',
    );
    expect(new Date(end?.toISOString() ?? '').toISOString()).toBe(
      '2024-12-31T23:59:59.999Z',
    );
  });

  it('returns a full-month range for month precision', () => {
    const { start, end } = getFlightDateRange('2024-02-01', 'month', 'UTC');

    expect(new Date(start?.toISOString() ?? '').toISOString()).toBe(
      '2024-02-01T00:00:00.000Z',
    );
    expect(new Date(end?.toISOString() ?? '').toISOString()).toBe(
      '2024-02-29T23:59:59.999Z',
    );
  });

  it('returns a single-day range for day precision', () => {
    const { start, end } = getFlightDateRange('2024-02-14', 'day', 'UTC');

    expect(new Date(start?.toISOString() ?? '').toISOString()).toBe(
      '2024-02-14T00:00:00.000Z',
    );
    expect(new Date(end?.toISOString() ?? '').toISOString()).toBe(
      '2024-02-14T23:59:59.999Z',
    );
  });

  it.each(['2026-02-30', '2026-13-45'])(
    'treats the impossible date %s as unknown',
    (date) => {
      expect(getFlightDateRange(date, 'day', 'UTC')).toEqual({
        start: null,
        end: null,
      });
    },
  );
});

describe('date precision helpers', () => {
  it('only allows month breakdowns when month is known', () => {
    expect(supportsMonthBreakdown('day')).toBe(true);
    expect(supportsMonthBreakdown('month')).toBe(true);
    expect(supportsMonthBreakdown('year')).toBe(false);
  });

  it('only allows weekday breakdowns for exact dates', () => {
    expect(supportsWeekdayBreakdown('day')).toBe(true);
    expect(supportsWeekdayBreakdown('month')).toBe(false);
    expect(supportsWeekdayBreakdown('year')).toBe(false);
  });
});

describe('calendarDayOffset', () => {
  // JX25: leaves PHX 22:55 on 24 Jan, lands TPE 04:55 on 26 Jan local time.
  const departure = new Date('2027-01-25T05:55:00Z');
  const arrival = new Date('2027-01-25T20:55:00Z');

  it('counts days between the local dates in each zone', () => {
    expect(
      calendarDayOffset(departure, 'America/Phoenix', arrival, 'Asia/Taipei'),
    ).toBe(2);
  });

  it('counts both in one zone when they share it', () => {
    expect(calendarDayOffset(departure, 'UTC', arrival, 'UTC')).toBe(0);
  });

  it('goes negative when the local date is earlier', () => {
    // Leaves TPE 01:00 on 26 Jan, lands LAX 21:00 on 25 Jan.
    expect(
      calendarDayOffset(
        new Date('2027-01-25T17:00:00Z'),
        'Asia/Taipei',
        new Date('2027-01-26T05:00:00Z'),
        'America/Los_Angeles',
      ),
    ).toBe(-1);
  });
});
