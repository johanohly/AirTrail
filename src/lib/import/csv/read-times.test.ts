import { describe, expect, it } from 'vitest';

import { readTimeCell, readTimes } from './read-times';

const ZURICH = 'Europe/Zurich';
const NEW_YORK = 'America/New_York';

const read = (
  cells: Record<string, string>,
  options: Partial<Parameters<typeof readTimes>[0]> = {},
) => {
  const result = readTimes({
    date: '2010-02-17',
    hasDateColumn: true,
    arrivalDate: null,
    isUtc: false,
    fromTz: ZURICH,
    toTz: ZURICH,
    cells: Object.fromEntries(
      Object.entries(cells).map(([id, text]) => [
        id,
        readTimeCell(text, 'dmy')!,
      ]),
    ),
    ...options,
  });
  return {
    date: result.date,
    problems: result.problems,
    ...Object.fromEntries(
      Object.entries(result.times).flatMap(([id, time]) =>
        time === null ? [] : [[id, new Date(time).toISOString().slice(0, 16)]],
      ),
    ),
  };
};

describe('readTimes', () => {
  it('reads local times at each airport', () => {
    expect(
      read({ departure: '10:00', arrival: '12:55' }, { toTz: NEW_YORK }),
    ).toMatchObject({
      departure: '2010-02-17T09:00',
      arrival: '2010-02-17T17:55',
      problems: [],
    });
  });

  it('puts an arrival before the departure on the next day', () => {
    expect(read({ departure: '23:00', arrival: '01:10' })).toMatchObject({
      arrival: '2010-02-18T00:10',
    });
    // Two calendar days later at the destination.
    expect(
      read(
        { departure: '22:00', arrival: '06:30' },
        { fromTz: 'America/Los_Angeles', toTz: 'Australia/Sydney' },
      ),
    ).toMatchObject({
      departure: '2010-02-18T06:00',
      arrival: '2010-02-18T19:30',
    });
  });

  it('keeps the arrival time when the clocks change overnight', () => {
    expect(
      read({ departure: '23:00', arrival: '06:00' }, { date: '2010-03-27' }),
    ).toMatchObject({ arrival: '2010-03-28T04:00' });
  });

  it('follows the arrival date, and leaves out an arrival before the departure', () => {
    const cells = { departure: '23:00', arrival: '01:10' };
    expect(read(cells, { arrivalDate: '2010-02-18' })).toMatchObject({
      arrival: '2010-02-18T00:10',
    });
    expect(
      read({ ...cells, arrival: '01:10+1' }, { arrivalDate: '2010-02-18' }),
    ).toMatchObject({ arrival: '2010-02-18T00:10' });
    const wrong = read(cells, { arrivalDate: '2010-02-17' });
    expect(wrong).not.toHaveProperty('arrival');
    expect(wrong.problems).toEqual([
      { id: 'arrival', reason: 'is before the departure' },
    ]);
  });

  it('counts the arrival date and a `+1` once for every arrival time', () => {
    expect(
      read(
        {
          departure: '23:00',
          arrival: '00:20+1',
          landingActual: '00:10+1',
          arrivalScheduled: '00:15+1',
        },
        { arrivalDate: '2010-02-18' },
      ),
    ).toMatchObject({
      arrival: '2010-02-17T23:20',
      landingActual: '2010-02-17T23:10',
      arrivalScheduled: '2010-02-17T23:15',
    });
  });

  it('lands on the day before across the date line', () => {
    expect(
      read(
        { departure: '00:05', arrival: '17:15' },
        {
          date: '2026-01-05',
          fromTz: 'Asia/Tokyo',
          toTz: 'America/Los_Angeles',
        },
      ),
    ).toMatchObject({
      departure: '2026-01-04T15:05',
      arrival: '2026-01-05T01:15',
      problems: [],
    });
  });

  it('leaves out an arrival in the wrong year', () => {
    expect(
      read({ departure: '10:00', arrival: '17.02.2011 12:00' }).problems,
    ).toEqual([
      { id: 'arrival', reason: 'is more than two days after the departure' },
    ]);
  });

  it('reads UTC and dates the flight by the local clock', () => {
    expect(
      read({ departure: '23:30', arrival: '00:40' }, { isUtc: true }),
    ).toMatchObject({
      date: '2010-02-18',
      departure: '2010-02-17T23:30',
      arrival: '2010-02-18T00:40',
    });
  });

  it('uses the date and the zone in the time itself', () => {
    expect(
      read(
        { departure: '2010-02-17T23:30Z', arrival: '18.02.2010 02:00' },
        { hasDateColumn: false },
      ),
    ).toMatchObject({
      date: '2010-02-18',
      departure: '2010-02-17T23:30',
      arrival: '2010-02-18T01:00',
    });
  });

  it('dates the other times by the departure and the arrival', () => {
    expect(
      read({
        departureScheduled: '23:50',
        departure: '00:20',
        takeoffActual: '00:35',
        arrivalScheduled: '01:10',
        arrival: '01:30',
        landingActual: '01:25',
      }),
    ).toMatchObject({
      departureScheduled: '2010-02-16T22:50',
      departure: '2010-02-16T23:20',
      takeoffActual: '2010-02-16T23:35',
      arrivalScheduled: '2010-02-17T00:10',
      arrival: '2010-02-17T00:30',
      landingActual: '2010-02-17T00:25',
    });
  });

  it('reads an arrival without a departure on the flight date', () => {
    expect(read({ arrival: '12:00' })).toMatchObject({
      date: '2010-02-17',
      arrival: '2010-02-17T11:00',
      problems: [],
    });
  });
});
