import { describe, expect, it, vi } from 'vitest';

import {
  findAircraft,
  findAirline,
  findAirport,
  findAll,
  findReferences,
  splitRoute,
} from './find-references';

vi.mock('#lib/utils/data/airports/cache.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/airlines.ts', () => import('./test-references'));
vi.mock('#lib/utils/data/aircraft.ts', () => import('./test-references'));

describe('findAirport', () => {
  const iata = async (text: string) => {
    const airport = await findAirport(text);
    return airport && (airport.iata ?? airport.icao);
  };

  it.each([
    ['ZRH', 'ZRH'],
    ['zrh', 'ZRH'],
    ['LSZH', 'ZRH'],
    ['LSZB Bern-Belp', 'LSZB'],
    ['LSZB BERN', 'LSZB'],
    ['Zurich (ZRH)', 'ZRH'],
    ['Nova Iorque (JFK)', 'JFK'],
    ['Concord (USA)', 'USA'],
    ['New York JFK', 'JFK'],
    ['ZRH/LSZH', 'ZRH'],
    ['ZRH - Zürich', 'ZRH'],
    ['US-0123', 'US-0123'],
  ])('finds %s', async (text, code) => {
    expect(await iata(text)).toBe(code);
  });

  it.each([
    'Lima',
    'SAN FRANCISCO',
    'Denver, USA',
    'Denver (USA)',
    'Denver International Airport (USA)',
    'Denver Airport, USA',
    'Tulsa Regional (USA)',
    'USA Denver',
    'Zurich',
    'ZRH/LHR',
    '???',
  ])('asks about %s instead of guessing', async (text) => {
    expect(await iata(text)).toBeNull();
  });
});

it('finds airlines by code or name', async () => {
  for (const text of [
    'LX',
    'swr',
    'Swiss International Air Lines',
    'SWISS (LX)',
  ])
    expect((await findAirline(text))?.iata).toBe('LX');
  for (const text of ['SWISS', '%', 'XX'])
    expect(await findAirline(text)).toBeNull();
});

it('reads an airline with long runs of spaces or brackets quickly', async () => {
  expect(await findAirline(`A${' '.repeat(100_000)}B`)).toBeNull();
  expect(await findAirline(`A${'('.repeat(100_000)}\nB`)).toBeNull();
}, 1000);

it('finds aircraft by code or name', async () => {
  for (const text of ['C172', 'c172', 'Cessna 172 Skyhawk', 'Cessna C172 SP'])
    expect((await findAircraft(text))?.icao).toBe('C172');
  for (const text of ['A320-200', 'Airbus (A320)'])
    expect((await findAircraft(text))?.icao).toBe('A320');
  for (const text of ['R22', '%', 'Cessna'])
    expect(await findAircraft(text)).toBeNull();
});

it('looks every text up once, and a few at a time', async () => {
  let open = 0;
  let most = 0;
  const find = vi.fn(async (text: string) => {
    most = Math.max(most, ++open);
    await Promise.resolve();
    open--;
    return text;
  });
  const texts = Array.from({ length: 200 }, (_, index) => String(index % 100));
  expect((await findAll(texts, find)).size).toBe(100);
  expect(find).toHaveBeenCalledTimes(100);
  expect(most).toBeLessThanOrEqual(25);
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

it('splits a route with a long run of spaces quickly', () => {
  const spaces = ' '.repeat(100_000);
  expect(splitRoute(`ZRH${spaces}-${spaces}LHR`)).toEqual(['ZRH', 'LHR']);
  expect(splitRoute(`ZRH${spaces}LHR`)).toEqual(['ZRH', 'LHR']);
}, 1000);

it('takes what the user chose for a text, and nothing from the prototype', async () => {
  const zurich = (await findAirport('ZRH'))!;
  const { airports } = await findReferences(
    { airports: ['Lima', 'constructor'], airlines: [], aircraft: [] },
    { airports: { Lima: zurich } },
  );
  expect(airports.get('Lima')).toBe(zurich);
  expect(airports.get('constructor') ?? null).toBeNull();
});
