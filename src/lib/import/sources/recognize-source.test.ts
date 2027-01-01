import { describe, expect, it } from 'vitest';

import { recognizeSource } from './recognize-source';

/** A file with these columns and one row. */
const table = (header: string) =>
  `${header}\n${header
    .split(',')
    .map(() => 'x')
    .join(',')}`;
const FR24 =
  'Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note';
const FLIGHTY =
  'From,To,Gate Departure (Actual),Gate Departure (Scheduled),Take off (Actual),Diverted To,PNR';

describe('recognizeSource', () => {
  it.each([
    [
      'fr24',
      `${FR24}\n2024-01-01,SK1,Copenhagen / Kastrup (CPH/EKCH),London (LHR/EGLL),10:00:00,11:00:00,02:00:00,SAS (SK/SAS),,,,,,,`,
    ],
    [
      'jetlog',
      table(
        'date,origin,destination,departure_time,arrival_time,arrival_date,seat,ticket_class,purpose,duration,distance,airplane,airline,tail_number,flight_number,notes',
      ),
    ],
    [
      'jetlovers',
      table(
        'id,date,from,to,miles,airline,flightnum,aircraft,aircraft_reg,class,reason,seat_type,seat',
      ),
    ],
    [
      'openflights',
      `\uFEFF${table('Date,From,To,Flight Number,Airline,Distance,Duration,Seat,Seat Type,Class,Reason,Plane,Registration,Trip,Note,From OID,To OID,Airline OID,Plane OID')}`,
    ],
    [
      'byair',
      table(
        'Flight Code,Departure Airport Code,Arrival Airport Code,Booking Code,Seat Number,Seat Type,Seat Class,Purpose,Notes,Ownership,byAir Flight ID,byAir Codeshare ID,Flight Date,Departure Time,Arrival Time',
      ),
    ],
    [
      'logmytrip',
      table(
        '"Operated as","Marketed as","Departure airport","Arrival airport","Airline","Departure time"',
      ),
    ],
    ['flighty', table(FLIGHTY)],
    ['aita', 'Ownership.MINE; trip\nflights:\n'],
    ['tripit', 'BEGIN:VCALENDAR\r\nVERSION:2.0'],
    ['milesandmore', '{"SegmentListResponses":[]}'],
    ['milesandmore', '{"content":[{"departure":{},"arrival":{},"meta":{}}]}'],
    ['airtrail', '{"users":[],"flights":[]}'],
  ])('knows a file from %s', (source, content) => {
    expect(recognizeSource(content)).toEqual({ source });
  });

  it.each([
    ['any table with rows', 'Date;From;To\n01.02.2020;EKCH;EGLL'],
    [
      'the columns of Flightradar24 without its airports',
      `${FR24}\n2024-01-01,SK1,CPH,LHR,10:00:00,11:00:00,02:00:00,SAS,,,,,,,`,
    ],
    [
      'an app file that a spreadsheet program saved again',
      table(FLIGHTY).replaceAll(',', ';'),
    ],
    ['some columns of an AirTrail export', table('date,from,to,distanceKm')],
  ])('takes %s for a spreadsheet', (_, content) => {
    expect(recognizeSource(content)).toEqual({ source: 'csv' });
  });

  it.each([
    ['an Excel file', 'PK\u0003\u0004...xl/workbook.xml', 'csv'],
    ['an old Excel file', 'ÐÏ\u0011à¡±', 'csv'],
    [
      "AirTrail's own CSV export",
      table('"date","datePrecision","from","distanceKm","seatClass"'),
      'airtrail',
    ],
  ])('says what to do with %s', (_, content, help) => {
    expect(recognizeSource(content)).toMatchObject({
      source: null,
      problem: expect.any(String),
      help,
    });
  });

  it.each([
    ['JSON without flights', '{"content":[]}'],
    ['a JSON list', '[1,2,3]'],
    ['broken JSON', '{"flights":'],
    ['a photo album', 'PK\u0003\u0004...IMG_1234.jpg'],
    ['a letter', 'Dear Anna,\nwe had a lovely flight.'],
    ['names without rows', 'Date,From,To'],
    ['a quote that is never closed', '"Dear Anna'],
    ['nothing', ''],
  ])('finds no flights in %s', (_, content) => {
    const recognized = recognizeSource(content);
    expect(recognized.source).toBeNull();
    expect(recognized).not.toHaveProperty('help');
  });
});
