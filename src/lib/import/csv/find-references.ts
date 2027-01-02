import { plainText } from './read-values';

import { findMapped } from '../flight-collector';
import type { ImportMappings } from '../model';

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

/** Words that many airports share, so they say nothing about which one. */
const COMMON_WORDS = new Set(
  'airport international intl regional municipal national airfield field city county aerodrome flughafen aeropuerto aeroport lufthavn'.split(
    ' ',
  ),
);

/** Whether the airport's own name repeats a word that isn't its code. */
const namesAirport = (text: string, airport: Airport, code: string) => {
  const known = new Set(
    plainText(`${airport.name} ${airport.municipality ?? ''}`).split(' '),
  );
  return plainText(text)
    .split(' ')
    .some(
      (word) =>
        word.length > 2 &&
        word !== code.toLowerCase() &&
        !COMMON_WORDS.has(word) &&
        known.has(word),
    );
};

/** `Denver (USA)` names a country, which is also the code of Concord. */
const COUNTRY_CODES = new Set(
  `AFG ALA ALB DZA ASM AND AGO AIA ATA ATG ARG ARM ABW AUS AUT AZE BHS BHR BGD
  BRB BLR BEL BLZ BEN BMU BTN BOL BES BIH BWA BVT BRA IOT BRN BGR BFA BDI CPV
  KHM CMR CAN CYM CAF TCD CHL CHN CXR CCK COL COM COG COD COK CRI CIV HRV CUB
  CUW CYP CZE DNK DJI DMA DOM ECU EGY SLV GNQ ERI EST SWZ ETH FLK FRO FJI FIN
  FRA GUF PYF ATF GAB GMB GEO DEU GHA GIB GRC GRL GRD GLP GUM GTM GGY GIN GNB
  GUY HTI HMD VAT HND HKG HUN ISL IND IDN IRN IRQ IRL IMN ISR ITA JAM JPN JEY
  JOR KAZ KEN KIR PRK KOR KWT KGZ LAO LVA LBN LSO LBR LBY LIE LTU LUX MAC MDG
  MWI MYS MDV MLI MLT MHL MTQ MRT MUS MYT MEX FSM MDA MCO MNG MNE MSR MAR MOZ
  MMR NAM NRU NPL NLD NCL NZL NIC NER NGA NIU NFK MKD MNP NOR OMN PAK PLW PSE
  PAN PNG PRY PER PHL PCN POL PRT PRI QAT REU ROU RUS RWA BLM SHN KNA LCA MAF
  SPM VCT WSM SMR STP SAU SEN SRB SYC SLE SGP SXM SVK SVN SLB SOM ZAF SGS SSD
  ESP LKA SDN SUR SJM SWE CHE SYR TWN TJK TZA THA TLS TGO TKL TON TTO TUN TUR
  TKM TCA TUV UGA UKR ARE GBR USA UMI URY UZB VUT VEN VNM VGB VIR WLF ESH YEM
  ZMB ZWE`.split(/\s+/),
);

const airportInBrackets = async (cell: string): Promise<Airport | null> => {
  for (const code of bracketed(cell)) {
    const airport = code.length > 2 ? await airportByCode(code) : null;
    if (!airport) continue;
    if (!COUNTRY_CODES.has(code) || namesAirport(cell, airport, code))
      return airport;
  }
  return null;
};

const CODE = /^[A-Z0-9]{3,4}$/;

const airportAmongWords = async (cell: string): Promise<Airport | null> => {
  const hasName = /\p{Ll}/u.test(cell);
  const words = cell.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // `ZRH/LSZH` gives both codes of one airport.
  const isCodePair = ({ iata, icao }: Airport) =>
    words.length === 2 &&
    words.every((word) => CODE.test(word) && (word === iata || word === icao));

  for (const [position, word] of words.entries()) {
    if (!CODE.test(word) || /^\d+$/.test(word)) continue;
    const airport = await airportByCode(word);
    if (!airport) continue;
    const isInFront = position === 0 && hasName && !COUNTRY_CODES.has(word);
    if (isInFront || namesAirport(cell, airport, word) || isCodePair(airport))
      return airport;
  }
  return null;
};

/*
 * The airport of a cell that holds a code, or a code among other words such as
 * `LSZB Bern-Belp` and `New York (JFK)`. Any word in capitals can look like a
 * code: `SAN FRANCISCO` isn't San Diego, and `Denver, USA` isn't Concord. So a
 * code counts when it is in brackets or comes first in front of a name, unless
 * it is also a country. Otherwise the airport's name has to agree.
 */
export const findAirport = async (text: string): Promise<Airport | null> => {
  const cell = text.trim();
  if (isCode(cell, '3,4')) return await airportByCode(cell.toUpperCase());
  // Some airfields only have a longer local code, such as `US-0123`.
  if (/^(?=.*\d)[A-Z0-9-]{5,7}$/i.test(cell))
    return await getAirportByIcao(cell.toUpperCase());
  return (await airportInBrackets(cell)) ?? (await airportAmongWords(cell));
};

/** A dash between spaces comes first, as names can have one: `LSZB Bern-Belp`. */
const ROUTE_SEPARATORS = [/\s[-–—/]\s+|[→>]\s*/, /[-–—/]/, /\s+/];

/** The two airports of `LSZB-LSZS`, or null when it holds more or fewer. */
export const splitRoute = (text: string): [string, string] | null => {
  for (const separator of ROUTE_SEPARATORS) {
    const [from, to, ...more] = text
      .split(separator)
      .map((part) => part.trim())
      .filter(Boolean);
    if (from && to && !more.length) return [from, to];
  }
  return null;
};

/** The lookups by name match a pattern, where these stand for any text. */
const isPlainName = (text: string) => !/[%_\\]/.test(text);

/** `Swiss` for `Swiss (LX)`. Only a bracket in the last line counts. */
const withoutBracket = (text: string) => {
  const lastLine = text.split(/[\n\r\u2028\u2029]/).at(-1)!;
  const bracket = lastLine.search(/[([]/);
  return bracket === -1
    ? text
    : text.slice(0, bracket - lastLine.length).trimEnd();
};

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
  const name = withoutBracket(cell);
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

/** What the airports, airlines and aircraft of a file are in AirTrail. */
export type References = {
  airports: Map<string, Airport | null>;
  airlines: Map<string, Airline | null>;
  aircraft: Map<string, Aircraft | null>;
};

/** Looks up every text of a file. What the user mapped it to comes first. */
export const findReferences = async (
  texts: Record<keyof References, readonly string[]>,
  mappings: Partial<ImportMappings>,
): Promise<References> => {
  const [airports, airlines, aircraft] = await Promise.all([
    findAll(texts.airports, (text) =>
      findMapped(mappings.airports, text, findAirport),
    ),
    findAll(texts.airlines, (text) =>
      findMapped(mappings.airlines, text, findAirline),
    ),
    findAll(texts.aircraft, (text) =>
      findMapped(mappings.aircraft, text, findAircraft),
    ),
  ]);
  return { airports, airlines, aircraft };
};
