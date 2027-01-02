import { describe, expect, it } from 'vitest';

import {
  looksLikeValue,
  decimalMarks,
  possibleOrders,
  readDate,
  readMonth,
  readNumber,
  readTime,
  readYesNo,
  toInstant,
} from './read-values';

describe('dates', () => {
  it.each([
    ['17.02.2010', 'dmy'],
    ['17/2/2010', 'dmy'],
    ['17-02-10', 'dmy'],
    ['02/17/2010', 'mdy'],
    ['10-02-17', 'ymd'],
    ['2010-02-17', null],
    ['2010/2/17', null],
    ['20100217', null],
    ['17 Feb 2010', null],
    ['17-Feb-10', null],
    ['Feb 17, 2010', null],
    ['February 17th, 2010', null],
    ['2010 Feb 17', null],
    ['Wed, 17 Feb 2010', null],
    ['17. Februar 2010', null],
    ['17 février 2010', null],
    ['17 de febrero de 2010', null],
  ] as const)('reads %s', (text, order) => {
    expect(readDate(text, order)?.date).toBe('2010-02-17');
  });

  it.each([
    '30.02.2010',
    '17.13.2010',
    '17.02.',
    '02.2010',
    '17.02.0210',
    'Total',
    '17.02.2010 25:00',
    '17.02.2010.1',
    '09:25:00',
    '',
  ])('reads nothing from "%s"', (text) => {
    expect(readDate(text, 'dmy')).toBeNull();
  });

  it('does not read an ambiguous date without an order', () => {
    expect(readDate('03/04/2010', null)).toBeNull();
  });

  it('reads years of two digits as the past or next year', () => {
    expect(readDate('01.02.85', 'dmy')?.date).toBe('1985-02-01');
    expect(readDate('01.02.00', 'dmy')?.date).toBe('2000-02-01');
  });

  it('reads the time behind a date', () => {
    expect(readDate('17.02.2010 7:10 PM', 'dmy')).toMatchObject({
      date: '2010-02-17',
      clock: { time: '19:10:00', zone: null },
    });
    expect(readDate('2010-02-17T07:10:30Z', null)).toMatchObject({
      date: '2010-02-17',
      clock: { time: '07:10:30', zone: 'Z' },
    });
    expect(readDate('2010-02-17 07:10:00+01:00', null)?.clock?.zone).toBe(
      '+01:00',
    );
  });

  it('reads months as numbers and names', () => {
    expect(['2', '02', 'Feb', 'Février', '13', '0', 'x'].map(readMonth)) //
      .toEqual([2, 2, 2, 2, null, null, null]);
  });
});

it.each([' ', 'T', ','])(
  'reads a date cell with a long run of "%s" quickly',
  (separator) => {
    expect(readDate(`A${separator.repeat(100_000)}x`, 'dmy')).toBeNull();
  },
  1000,
);

describe('possibleOrders', () => {
  const orders = (...values: string[]) => possibleOrders(values).orders;

  it('lets one date settle the whole column', () => {
    expect(orders('03/04/2010', '23/04/2010')).toEqual(['dmy']);
    expect(orders('03/04/2010', '04/23/2010')).toEqual(['mdy']);
  });

  it('asks when every date fits both ways, with a date that differs', () => {
    expect(possibleOrders(['05/05/2010', '03/04/2010'])).toMatchObject({
      orders: ['dmy', 'mdy'],
      example: '03/04/2010',
    });
  });

  it('does not ask when both ways give the same dates', () => {
    expect(possibleOrders(['05/05/2010', '2010-03-04'])).toEqual({
      orders: ['dmy'],
      example: null,
      decided: false,
    });
  });

  it('is not misled by a typo or a row with totals', () => {
    expect(orders('03/04/2010', '23/04/2010', '30/02/2010', 'Total')).toEqual([
      'dmy',
    ]);
  });

  it('also asks whether the year of two digits comes first', () => {
    expect(orders('10-02-11', '10-03-12')).toEqual(['dmy', 'mdy', 'ymd']);
    expect(orders('3/4/10', '5/6/10')).toEqual(['dmy', 'mdy']);
  });

  it('finds no order without dates', () => {
    expect(possibleOrders(['x'])).toMatchObject({ orders: [], example: null });
  });
});

describe('times', () => {
  it.each([
    ['07:10', '07:10:00'],
    ['7.10', '07:10:00'],
    ['7h10', '07:10:00'],
    ['0710', '07:10:00'],
    ['710', '07:10:00'],
    ['07:10 Uhr', '07:10:00'],
    ['7:10 pm', '19:10:00'],
    ['12:10 a.m.', '00:10:00'],
    ['23:59:30', '23:59:30'],
  ])('reads %s', (text, time) => {
    expect(readTime(text)).toMatchObject({ time, zone: null, addDays: 0 });
  });

  it('reads a zone and a next day mark', () => {
    expect(readTime('07:10Z')?.zone).toBe('Z');
    expect(readTime('07:10 +0200')?.zone).toBe('+0200');
    expect(readTime('07:10+1')).toMatchObject({ zone: null, addDays: 1 });
  });

  it.each(['24:10', '07:60', 'ZRH', '7', '1:5', ''])(
    'reads nothing from "%s"',
    (text) => {
      expect(readTime(text)).toBeNull();
    },
  );

  it('reads a time with a long run of spaces quickly', () => {
    const spaces = ' '.repeat(3000);
    expect(readTime(`07:10${spaces}x`)).toBeNull();
    expect(readTime(`07:10${spaces}pm${spaces}Z`)).toMatchObject({
      time: '19:10:00',
      zone: 'Z',
    });
  }, 1000);

  it('places a time in the time zone, unless it has its own', () => {
    const at = (text: string) =>
      new Date(
        toInstant('2010-02-17', readTime(text)!, 'Europe/Zurich'),
      ).toISOString();
    expect(at('07:10')).toBe('2010-02-17T06:10:00.000Z');
    expect(at('07:10Z')).toBe('2010-02-17T07:10:00.000Z');
    expect(at('07:10+1')).toBe('2010-02-18T06:10:00.000Z');
    // The clocks change in between.
    expect(toInstant('2010-03-27', readTime('06:00+1')!, 'Europe/Zurich')).toBe(
      Date.parse('2010-03-28T04:00:00Z'),
    );
  });
});

describe('numbers', () => {
  const read = (separator: string, ...values: string[]) => {
    const marks = decimalMarks(values, separator);
    return values.map((value) => readNumber(value, marks));
  };

  it('reads decimals with a comma or a point', () => {
    expect(read(';', '1,5', '1.5', '-2', '0,125')).toEqual([
      1.5, 1.5, -2, 0.125,
    ]);
    expect(read(',', '1,5', '1.5', '−2')).toEqual([1.5, 1.5, -2]);
  });

  it('reads a comma in a semicolon file as a decimal comma', () => {
    expect(read(';', '1,234')).toEqual([1.234]);
    expect(read(',', '1,234')).toEqual([1234]);
  });

  it('lets the column tell what a point before three digits means', () => {
    expect(read(';', '1.234', '2,5')).toEqual([1234, 2.5]);
    expect(read(';', '1.234', '2.5')).toEqual([1.234, 2.5]);
    expect(read(';', '1.234')).toEqual(['unclear']);
    expect(read('\t', '1,234')).toEqual(['unclear']);
  });

  it('learns from numbers with both marks', () => {
    expect(read(',', '1.234,5', '2.345')).toEqual([1234.5, 2345]);
    expect(read(';', '1,234.50', '2,345')).toEqual([1234.5, 2345]);
  });

  it('reads thousands', () => {
    expect(
      read(';', '1.234.567', '1.234,5', '1,234.5', "1'234", '12 345'),
    ).toEqual([1234567, 1234.5, 1234.5, 1234, 12345]);
  });

  it('reads nothing else', () => {
    expect(read(',', 'n/a', '1:33', '12 kg', '1.2.3', '')).toEqual(
      Array(5).fill(null),
    );
  });
});

it('reads yes and no in every supported language', () => {
  for (const text of ['Yes', 'x', 'TRUE', '1', 'Ja', 'oui', 'Sí', '✓'])
    expect(readYesNo(text)).toBe(true);
  for (const text of ['no', 'False', '0', 'Nein', 'non', 'nej'])
    expect(readYesNo(text)).toBe(false);
  for (const text of ['maybe', '2', '']) expect(readYesNo(text)).toBeNull();
});

it('tells values from names', () => {
  for (const text of ['17.02.2010', '02/17/2010', '07:10', '12', '1:33', '1,5'])
    expect(looksLikeValue(text)).toBe(true);
  for (const text of ['Date', 'Dep time', 'LSZB', '', 'Column 1', 'May'])
    expect(looksLikeValue(text)).toBe(false);
});
