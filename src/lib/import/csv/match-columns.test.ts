import { describe, expect, it } from 'vitest';

import { FLIGHT_COLUMNS } from './flight-columns';
import {
  assignTarget,
  matchColumns,
  missingColumns,
  suggestFieldType,
} from './match-columns';
import { readTable } from './read-table';
import { plainText } from './read-values';

const match = (
  content: string,
  fields: { id: number; key: string; label: string }[] = [],
) => matchColumns(readTable(content), fields);
const targets = (...args: Parameters<typeof match>) =>
  Object.fromEntries(match(...args).map(({ name, target }) => [name, target]));
/** A file with one row below these headers. */
const file = (columns: Record<string, string>) =>
  [Object.keys(columns), Object.values(columns)]
    .map((row) => row.join(';'))
    .join('\n');

describe('matchColumns', () => {
  it('matches a pilot logbook', () => {
    expect(
      targets(
        file({
          Day: '17',
          Month: '02',
          Year: '2010',
          Departure: 'LSZB Bern-Belp',
          'Dep time': '13:58',
          Arrival: 'LSZS Samedan',
          'Arr time': '15:15',
          Aircraft: 'C172',
          Registration: 'HB-CXA',
          SE: '1:17',
          'Multi-pilot': '',
          'Total time': '1:17',
          Remarks: 'First lesson',
        }),
      ),
    ).toEqual({
      Day: 'day',
      Month: 'month',
      Year: 'year',
      Departure: 'from',
      'Dep time': 'departure',
      Arrival: 'to',
      'Arr time': 'arrival',
      Aircraft: 'aircraft',
      Registration: 'aircraftReg',
      SE: null,
      'Multi-pilot': null,
      'Total time': 'duration',
      Remarks: 'note',
    });
  });

  it('lets the values tell a departure time from a departure airport', () => {
    const row = { Date: '17.2.2010', From: 'ZRH', To: 'LHR' };
    expect(
      targets(file({ ...row, Departure: '07:10', Arrival: '08:00' })),
    ).toMatchObject({
      From: 'from',
      To: 'to',
      Departure: 'departure',
      Arrival: 'arrival',
    });
    expect(targets(file({ Departure: 'ZRH', Arrival: 'LHR' }))).toMatchObject({
      Departure: 'from',
      Arrival: 'to',
    });
  });

  it.each([
    ['Datum', 'Von', 'Nach', 'Abflug', 'Ankunft', 'Kennzeichen'],
    ['Date', 'Origine', 'Destination', 'Départ', 'Arrivée', 'Immatriculation'],
    ['Fecha', 'Origen', 'Destino', 'Salida', 'Llegada', 'Matrícula'],
    ['Dato', 'Fra', 'Til', 'Afgang', 'Ankomst', 'Registrering'],
  ])('knows the names %s, %s, %s', (...names) => {
    const values = ['17.2.2010', 'ZRH', 'LHR', '07:10', '08:00', 'HB-IXA'];
    expect(
      match([names.join(';'), values.join(';')].join('\n')).map(
        ({ target }) => target,
      ),
    ).toEqual(['date', 'from', 'to', 'departure', 'arrival', 'aircraftReg']);
  });

  it('matches custom fields first, by label or key', () => {
    const fields = [
      { id: 1, key: 'remarks', label: 'Logbook remarks' },
      { id: 2, key: 'night_time', label: 'Night' },
      { id: 3, key: 'night_2', label: 'Night' },
    ];
    expect(
      match('Remarks;night;Night;Note\nx;1:33;2;y', fields).map(
        ({ target }) => target,
      ),
    ).toEqual(['custom:1', 'custom:2', 'custom:3', 'note']);
  });

  it('reads a date column with times as the departure', () => {
    expect(targets('Date;To\n17.2.2010 07:10;LHR').Date).toBe('departure');
    expect(targets('Date;To\n2010-02-17 00:00:00;LHR').Date).toBe('date');
  });

  it('uses scheduled times only as such next to the real ones', () => {
    expect(targets('STD;STA\n07:10;08:00')).toEqual({
      STD: 'departure',
      STA: 'arrival',
    });
    expect(targets('STD;ATD\n07:10;07:20')).toEqual({
      STD: 'departureScheduled',
      ATD: 'departure',
    });
  });

  it('tells a seat number from a seat position', () => {
    expect(targets('Seat;To\n14A;LHR').Seat).toBe('seatNumber');
    expect(targets('Seat;To\nWindow;LHR').Seat).toBe('seat');
  });

  it('matches a file without names by its values', () => {
    expect(
      match(
        '17.02.2010;LX316;ZRH;LHR;07:10;08:00;A320;HB-IXA;Nice\n18.02.2010;LX317;LHR;ZRH;09:10;11:00;A320;HB-IXB;',
      ).map(({ target }) => target),
    ).toEqual([
      'date',
      'flightNumber',
      'from',
      'to',
      'departure',
      'arrival',
      'aircraft',
      'aircraftReg',
      null,
    ]);
  });

  it('takes no values from a row with totals', () => {
    const [, night] = match('From;Night;IFR\nZRH;;1:00\nTotal;0:00;1:00');
    expect(night?.values).toEqual([]);
  });

  it('gives no name to two columns that the values cannot tell apart', () => {
    for (const { id, names, label } of FLIGHT_COLUMNS)
      for (const name of [...names, plainText(label)])
        for (const other of FLIGHT_COLUMNS)
          if (
            other.id !== id &&
            [...other.names, plainText(other.label)].includes(name)
          )
            expect([name, other.kind]).not.toEqual([
              name,
              FLIGHT_COLUMNS.find((column) => column.id === id)!.kind,
            ]);
  });
});

describe('choosing a field', () => {
  const columns = match('A;B;C\nx;y;z');

  it('moves a field to the column that was chosen last', () => {
    const moved = assignTarget(assignTarget(columns, 0, 'from'), 1, 'from');
    expect(moved.map(({ target }) => target)).toEqual([null, 'from', null]);
  });

  it('lets several columns go into the note', () => {
    const notes = assignTarget(assignTarget(columns, 0, 'note'), 1, 'note');
    expect(notes.map(({ target }) => target)).toEqual(['note', 'note', null]);
  });
});

describe('missingColumns', () => {
  it('names what every flight needs', () => {
    expect(missingColumns(match('Day;Month;From\n1;2;ZRH'))).toEqual([
      'the date',
      'the arrival airport',
    ]);
  });

  it('accepts dates in a time column and both airports in one', () => {
    expect(
      missingColumns(match('Route;Dep time\nZRH-LHR;17.2.2010 07:10')),
    ).toEqual([]);
    for (const time of ['07:10', '08:20:00'])
      expect(missingColumns(match(`Route;Dep time\nZRH-LHR;${time}`))).toEqual([
        'the date',
      ]);
  });
});

it('suggests a type for new custom fields', () => {
  const type = (...values: string[]) => suggestFieldType(values, ';');
  expect(type('1:17', '0:16')).toBe('duration');
  expect(type('1:17', '0:16', '2:00', '1:00', 'n/a')).toBe('duration');
  expect(type('3', '0', '1,5')).toBe('number');
  expect(type('Yes', 'No')).toBe('boolean');
  expect(type('17.02.2010')).toBe('date');
  expect(type('Self', 'Anna Brunner')).toBe('text');
  expect(type('a'.repeat(200))).toBe('textarea');
  expect(type()).toBe('text');
});
