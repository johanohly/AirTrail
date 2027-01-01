import { plainText } from './read-values';

import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';
import {
  getAircraftByIcao,
  getAircraftByName,
} from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIata,
  getAirlineByIcao,
  getAirlineByName,
} from '#lib/utils/data/airlines.ts';
import {
  getAirportByIata,
  getAirportByIcao,
} from '#lib/utils/data/airports/cache.ts';

/** Lookups of one request go in its address, which has a limited length. */
const LOOKUPS_AT_ONCE = 25;

/** What `find` gives for each different text. */
export const findAll = async <Value>(
  texts: Iterable<string>,
  find: (text: string) => Promise<Value | null>,
): Promise<Map<string, Value | null>> => {
  const wanted = [...new Set(texts)];
  const found = new Map<string, Value | null>();
  for (let start = 0; start < wanted.length; start += LOOKUPS_AT_ONCE) {
    const batch = wanted.slice(start, start + LOOKUPS_AT_ONCE);
    const values = await Promise.all(batch.map(find));
    for (const [index, text] of batch.entries())
      found.set(text, values[index]!);
  }
  return found;
};

/** `Lima` is a city and `LIMA` is Turin, so a code is all in one case. */
const isCode = (text: string, lengths: string) =>
  new RegExp(`^(?:[A-Z0-9]{${lengths}}|[a-z0-9]{${lengths}})$`).test(text);

const bracketed = (text: string) =>
  [...text.matchAll(/[([]\s*([A-Za-z0-9]{2,4})\s*[)\]]/g)].map(([, code]) =>
    code!.toUpperCase(),
  );

const airportByCode = async (code: string) =>
  code.length === 3
    ? ((await getAirportByIata(code)) ?? (await getAirportByIcao(code)))
    : ((await getAirportByIcao(code)) ?? (await getAirportByIata(code)));

/** Whether the airport's own name repeats a word that isn't its code. */
const namesAirport = (text: string, airport: Airport, code: string) => {
  const known = new Set(
    plainText(`${airport.name} ${airport.municipality ?? ''}`).split(' '),
  );
  return plainText(text)
    .split(' ')
    .some(
      (word) =>
        word.length > 2 && word !== code.toLowerCase() && known.has(word),
    );
};

/*
 * The airport of a cell that holds a code, or a code among other words such as
 * `LSZB Bern-Belp` and `New York (JFK)`. Any word in capitals can look like a
 * code: `SAN FRANCISCO` isn't San Diego, and `Denver, USA` isn't Concord. So
 * one without brackets only counts when it comes first in front of a name, or
 * when the airport's name agrees.
 */
export const findAirport = async (text: string): Promise<Airport | null> => {
  const cell = text.trim();
  if (isCode(cell, '3,4')) return await airportByCode(cell.toUpperCase());
  // Some airfields only have a longer local code, such as `US-0123`.
  if (/^(?=.*\d)[A-Z0-9-]{5,7}$/i.test(cell))
    return await getAirportByIcao(cell.toUpperCase());

  for (const code of bracketed(cell)) {
    const airport = code.length > 2 ? await airportByCode(code) : null;
    if (airport) return airport;
  }

  const hasName = /\p{Ll}/u.test(cell);
  const words = cell.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const allCodes = words.every((word) => /^[A-Z0-9]{3,4}$/.test(word));
  for (const [position, word] of words.entries()) {
    if (!/^[A-Z0-9]{3,4}$/.test(word) || /^\d+$/.test(word)) continue;
    const airport = await airportByCode(word);
    if (!airport) continue;
    if (position === 0 && hasName) return airport;
    if (namesAirport(cell, airport, word)) return airport;
    // `ZRH/LSZH` gives both codes of one airport.
    if (
      allCodes &&
      words.length === 2 &&
      words.every((code) => code === airport.iata || code === airport.icao)
    )
      return airport;
  }
  return null;
};

/** The lookups by name match a pattern, where these stand for any text. */
const isPlainName = (text: string) => !/[%_\\]/.test(text);

export const findAirline = async (text: string): Promise<Airline | null> => {
  const cell = text.trim();
  for (const code of [cell, ...bracketed(cell)]) {
    if (isCode(code, '2')) {
      const airline = await getAirlineByIata(code);
      if (airline) return airline;
    }
    if (/^[A-Z]{3}$/i.test(code)) {
      const airline = await getAirlineByIcao(code);
      if (airline) return airline;
    }
  }
  const name = cell.replace(/\s*[([].*$/, '');
  return name && isPlainName(name) ? await getAirlineByName(name) : null;
};

/** A type code among other words, such as `C172` or `B77W`. */
const TYPE_CODE = /^(?=.*\d)[A-Z][A-Z0-9]{2,3}$/;

export const findAircraft = async (text: string): Promise<Aircraft | null> => {
  const cell = text.trim();
  if (isCode(cell, '2,4')) {
    const aircraft = await getAircraftByIcao(cell);
    if (aircraft) return aircraft;
  }
  if (isPlainName(cell)) {
    const aircraft = await getAircraftByName(cell);
    if (aircraft) return aircraft;
  }
  const words = cell.split(/[^\p{L}\p{N}]+/u);
  const codes = new Set([
    ...bracketed(cell),
    ...words.filter((word) => TYPE_CODE.test(word)),
  ]);
  for (const code of codes) {
    const aircraft = await getAircraftByIcao(code);
    if (aircraft) return aircraft;
  }
  return null;
};
