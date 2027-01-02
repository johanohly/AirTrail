import { describe, expect, it } from 'vitest';

import {
  calendarDayOffset,
  getFlightDateRange,
  supportsMonthBreakdown,
  supportsWeekdayBreakdown,
  timeDifferenceLabel,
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

describe('getFlightDateRange when the clocks go back at midnight', () => {
  it('ends the day after its repeated last hour', () => {
    // São Paulo went back from 24:00 to 23:00 on this day.
    const { start, end } = getFlightDateRange(
      '2018-02-17',
      'day',
      'America/Sao_Paulo',
    );
    expect(start?.getTime()).toBe(Date.parse('2018-02-17T02:00:00Z'));
    expect(end?.getTime()).toBe(Date.parse('2018-02-18T02:59:59.999Z'));
  });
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

describe('timeDifferenceLabel', () => {
  const winter = new Date('2026-01-15T12:00:00Z');
  const summer = new Date('2026-07-15T12:00:00Z');

  it('keeps differences over 12 hours', () => {
    expect(
      timeDifferenceLabel('Asia/Taipei', 'America/Los_Angeles', winter),
    ).toBe('16h ahead');
    expect(
      timeDifferenceLabel('America/Los_Angeles', 'Asia/Taipei', winter),
    ).toBe('16h behind');
    expect(
      timeDifferenceLabel('Pacific/Tongatapu', 'Pacific/Pago_Pago', winter),
    ).toBe('24h ahead');
  });

  it('follows daylight saving time', () => {
    expect(
      timeDifferenceLabel('Asia/Taipei', 'America/Los_Angeles', summer),
    ).toBe('15h ahead');
  });

  it('includes minutes', () => {
    expect(timeDifferenceLabel('Asia/Kolkata', 'UTC', winter)).toBe(
      '5h 30m ahead',
    );
    expect(timeDifferenceLabel('America/St_Johns', 'UTC', winter)).toBe(
      '3h 30m behind',
    );
    expect(
      timeDifferenceLabel('Australia/Lord_Howe', 'Australia/Sydney', winter),
    ).toBeNull();
    expect(
      timeDifferenceLabel('Australia/Lord_Howe', 'Australia/Sydney', summer),
    ).toBe('30m ahead');
  });

  it('is null when the clocks match', () => {
    expect(
      timeDifferenceLabel('Europe/Paris', 'Europe/Berlin', winter),
    ).toBeNull();
  });
});
