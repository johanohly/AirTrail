import { describe, expect, it, vi } from 'vitest';

import { assignTarget, matchColumns } from './match-columns';
import type { CustomField } from './read-custom-values';
import {
  readFlights,
  splitRoute,
  type CsvAnswers,
  type CsvSource,
} from './read-flights';
import { readTable } from './read-table';

import type { Airport } from '#lib/db/types.ts';

vi.mock('$app/state', () => ({
  page: { data: { user: { id: 'me' } } },
}));
vi.mock('#lib/utils/data/airports/cache.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/airlines.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/aircraft.ts', () => import('./test-references'));

const field = (
  id: number,
  label: string,
  values: Partial<CustomField> = {},
): CustomField => ({
  id,
  key: label.toLowerCase(),
  label,
  entityType: 'flight',
  fieldType: 'duration',
  options: null,
  validationJson: null,
  ...values,
});

const source = (
  content: string,
  {
    fields = [],
    ...answers
  }: Partial<CsvAnswers> & { fields?: CustomField[] } = {},
): CsvSource => {
  const table = readTable(content);
  return {
    table,
    columns: matchColumns(table, fields),
    fields,
    answers: {
      order: null,
      clock: 'local',
      durationUnit: 'hours',
      choices: {},
      ...answers,
    },
    ownReasons: ['Training'],
  };
};
const read = async (...args: Parameters<typeof source>) =>
  readFlights(source(...args));
const problemsOf = async (...args: Parameters<typeof source>) =>
  (await read(...args)).rowProblems.map(
    ({ row, message, skipped }) =>
      `${row}${skipped ? ' skipped' : ''}: ${message}`,
  );

const LOGBOOK = `Day;Month;Year;Departure;Dep time;Arrival;Arr time;Aircraft;Registration;Night;Name PIC;Remarks
20;12;2010;LSZB Bern-Belp;15:38;LSZH Zurich;19:32;C172;HB-CXA;1:33;Self;Trip with the family
30;01;2012;LSZB Bern-Belp;08:17;LSZB Bern-Belp;09:17;R22;HB-ZXB;n/a;Anna Brunner;Trial flight
30;02;2012;LSZB Bern-Belp;10:05;LSZH Zurich;10:41;C172;HB-CXA;;Self;
Total;;;;;;;;;1:33;;Total this page`;
const LOGBOOK_FIELDS = [
  field(1, 'Night'),
  field(2, 'Name PIC', {
    key: 'pic',
    fieldType: 'text',
    entityType: 'flight_passenger',
  }),
];

describe('readFlights', () => {
  it('reads a logbook and names every row and value it cannot read', async () => {
    const result = await read(LOGBOOK, { fields: LOGBOOK_FIELDS });

    expect(result.flights).toHaveLength(2);
    expect(result.sources).toMatchObject([
      { row: 2, from: 'LSZB Bern-Belp', aircraft: 'C172' },
      { row: 3, from: 'LSZB Bern-Belp', aircraft: 'R22' },
    ]);
    expect(result.flights[0]).toMatchObject({
      date: '2010-12-20',
      from: { icao: 'LSZB' },
      to: { icao: 'LSZH' },
      departure: '2010-12-20T14:38:00.000Z',
      arrival: '2010-12-20T18:32:00.000Z',
      duration: 3.9 * 3600,
      aircraft: { icao: 'C172' },
      aircraftReg: 'HB-CXA',
      note: 'Trip with the family',
      customFields: { night: 93 },
      passengers: [
        { userId: 'me', guestName: null, customFields: { pic: 'Self' } },
      ],
    });
    expect(result.flights[1]).not.toHaveProperty('customFields');
    expect(result.unknowns.aircraft).toEqual({ R22: [1] });
    expect(result.rowProblems).toEqual([
      {
        row: 3,
        message:
          "Night: “n/a” isn't a duration. The flight is imported without it.",
        skipped: false,
      },
      {
        row: 4,
        message: "The date 30.02.2012 doesn't exist.",
        skipped: true,
      },
      {
        row: 5,
        message:
          'No departure or arrival airport. It looks like a row with totals.',
        skipped: true,
      },
    ]);
  });

  it('says why a row is left out', async () => {
    expect(
      await problemsOf(
        [
          'Date;From;To;Note',
          ';ZRH;LHR;a',
          'soon;ZRH;LHR;b',
          '17.2.2010;ZRH;;c',
          '17.2.2010;;LHR;d',
          '17.2.2010;;;e',
          '17.2.2010;ZRH;LHR;f;g',
        ].join('\n'),
      ),
    ).toEqual([
      '2 skipped: No date.',
      "3 skipped: “soon” isn't a date.",
      '4 skipped: No arrival airport.',
      '5 skipped: No departure airport.',
      '6 skipped: No departure or arrival airport.',
      '7 skipped: It has more values than there are columns. Put text that contains “;” in quotes.',
    ]);
  });

  it('reads nothing from dates that fit both ways until the order is known', async () => {
    const content = 'Date;From;To\n03/04/2010;ZRH;LHR';
    expect((await read(content)).flights).toEqual([]);
    const dates = async (order: CsvAnswers['order']) =>
      (await read(content, { order })).flights.map(({ date }) => date);
    expect(await dates('dmy')).toEqual(['2010-04-03']);
    expect(await dates('mdy')).toEqual(['2010-03-04']);
  });

  it('does not take a date from a time with seconds', async () => {
    const content =
      'Date;From;To;Dep time\n17.2.2010;ZRH;LHR;09:25:00\n;ZRH;LHR;08:20:00';
    const { flights, rowProblems } = await read(content);
    expect(flights.map(({ date }) => date)).toEqual(['2010-02-17']);
    expect(rowProblems).toMatchObject([{ row: 3, message: 'No date.' }]);
  });

  it('reads both airports from one column', async () => {
    const content = 'Date;Route\n17.2.2010;ZRH-LHR\n18.2.2010;ZRH-LHR-JFK';
    const { flights, rowProblems } = await read(content);
    expect(flights).toMatchObject([
      { from: { iata: 'ZRH' }, to: { iata: 'LHR' } },
    ]);
    expect(rowProblems[0]?.message).toBe("“ZRH-LHR-JFK” isn't two airports.");
  });

  it('keeps airports it does not know for the user to choose', async () => {
    const content = 'Date;From;To\n17.2.2010;Lima;LHR\n18.2.2010;LHR;Lima';
    const { flights, unknowns } = await read(content);
    expect(flights[0]).toMatchObject({ from: null, to: { iata: 'LHR' } });
    expect(unknowns.airports).toEqual({ Lima: [0, 1] });

    const lima = { id: 77, tz: 'America/Lima', lat: -12, lon: -77 } as Airport;
    const again = await readFlights(source(content), {
      airports: { Lima: lima },
    });
    expect(again.flights[0]?.from).toBe(lima);
    expect(again.unknowns.airports).toEqual({});
  });

  it('takes the airline from its column, or else from the flight number', async () => {
    const content =
      'Date;From;To;Flight;Airline\n17.2.2010;ZRH;LHR;LX316;\n18.2.2010;ZRH;LHR;LX316;easyJet';
    expect(
      (await read(content)).flights.map(({ airline }) => airline?.id),
    ).toEqual([1, 2]);
  });

  it('uses the duration in the file only when a time is missing', async () => {
    const { flights, rowProblems } = await read(
      [
        'Date;From;To;Dep time;Arr time;Duration',
        '17.2.2010;ZRH;LHR;07:10;08:00;9:09',
        '18.2.2010;ZRH;LHR;07:10;;1:45',
        '19.2.2010;ZRH;LHR;;;n/a',
        '20.2.2010;LSZB;LSZB;;;',
      ].join('\n'),
    );
    expect(flights.map(({ duration }) => duration)).toEqual([
      110 * 60,
      105 * 60,
      expect.any(Number),
      null,
    ]);
    expect(rowProblems.map(({ row }) => row)).toEqual([4]);
  });

  it('puts several columns into the note, each with its name', async () => {
    const file = source(
      'Date;From;To;Night;Remarks\n17.2.2010;ZRH;LHR;1:33;Nice\n18.2.2010;ZRH;LHR;;Nice',
    );
    const { flights } = await readFlights({
      ...file,
      columns: assignTarget(file.columns, 3, 'note'),
    });
    expect(flights.map(({ note }) => note)).toEqual([
      'Night: 1:33\nRemarks: Nice',
      'Remarks: Nice',
    ]);
  });

  it('reads seats, classes and reasons, also the own ones', async () => {
    const content = [
      'Date;From;To;Seat;Seat type;Class;Reason',
      '17.2.2010;ZRH;LHR;14A;Fenster;Eco;training',
      '18.2.2010;ZRH;LHR;9F;;Economy+;Dienstreise',
      '19.2.2010;ZRH;LHR;;;Upper;Errand',
    ].join('\n');
    const choices = { seatClass: { Upper: 'business' } };
    const { flights, rowProblems } = await read(content, { choices });
    expect(flights.map(({ passengers }) => passengers[0])).toMatchObject([
      {
        seatNumber: '14A',
        seat: 'window',
        seatClass: 'economy',
        flightReason: 'Training',
      },
      {
        seatNumber: '9F',
        seat: null,
        seatClass: 'economy+',
        flightReason: 'business',
      },
      { seatNumber: null, seatClass: 'business', flightReason: null },
    ]);
    expect(rowProblems).toEqual([
      {
        row: 4,
        message:
          "Reason: “Errand” isn't an option. The flight is imported without it.",
        skipped: false,
      },
    ]);
  });

  it('leaves out text that is too long to save', async () => {
    const long = 'x'.repeat(501);
    const { flights, rowProblems } = await read(
      `Date;From;To;Reg;Seat no\n17.2.2010;ZRH;LHR;${long};${long}`,
    );
    expect(flights[0]).toMatchObject({
      aircraftReg: null,
      passengers: [{ seatNumber: null }],
    });
    expect(rowProblems.map(({ message }) => message.length < 200)).toEqual([
      true,
      true,
    ]);
  });

  it('reads the same flights in the same order when it runs again', async () => {
    const first = await read(LOGBOOK, { fields: LOGBOOK_FIELDS });
    const second = await readFlights(
      source(LOGBOOK, { fields: LOGBOOK_FIELDS }),
      { aircraft: { R22: { id: 9 } as never } },
    );
    expect(second.sources).toEqual(first.sources);
    expect(second.flights[1]?.aircraft).toEqual({ id: 9 });
  });
});

it('splits a route into two airports', () => {
  expect(splitRoute('ZRH – LHR')).toEqual(['ZRH', 'LHR']);
  expect(splitRoute('ZRH→LHR')).toEqual(['ZRH', 'LHR']);
  expect(splitRoute('ZRH LHR')).toEqual(['ZRH', 'LHR']);
  expect(splitRoute('LSZB Bern-Belp - LSZH Zurich')).toEqual([
    'LSZB Bern-Belp',
    'LSZH Zurich',
  ]);
  expect(splitRoute('ZRH-LHR-JFK')).toBeNull();
  expect(splitRoute('ZRH')).toBeNull();
});
