import { COUNTRIES } from '#lib/data/countries.ts';
import { ContinentMap, Continents, type Airport } from '#lib/db/types.ts';

type Continent = Airport['continent'];

/*
 * OurAirports assigns continents per airport by geography, and inconsistently:
 * the Canary Islands, Ceuta and Melilla are in Africa, several Greek islands
 * are in Asia, and Russian airports land on either side of the Urals
 * regardless of their region. Users count a trip to the Canaries as a trip to
 * Spain, so an airport takes its country's continent from the same registry
 * the countries chart uses. Russia is split at the Urals.
 */

const COUNTRY_CONTINENTS = new Map(
  COUNTRIES.flatMap(({ alpha2, continent }) => {
    const code = Continents.find((id) => ContinentMap[id] === continent);
    return code ? [[alpha2, code] as const] : [];
  }),
);

const ASIAN_RUSSIA = new Set([
  // Ural federal district
  'RU-CHE',
  'RU-KGN',
  'RU-KHM',
  'RU-SVE',
  'RU-TYU',
  'RU-YAN',
  // Siberian federal district
  'RU-AL',
  'RU-ALT',
  'RU-IRK',
  'RU-KEM',
  'RU-KK',
  'RU-KYA',
  'RU-NVS',
  'RU-OMS',
  'RU-TOM',
  'RU-TY',
  // Far Eastern federal district
  'RU-AMU',
  'RU-BU',
  'RU-CHU',
  'RU-KAM',
  'RU-KHA',
  'RU-MAG',
  'RU-PRI',
  'RU-SA',
  'RU-SAK',
  'RU-YEV',
  'RU-ZAB',
]);

export const airportContinent = (airport: {
  continent: Continent;
  iso_country: string;
  iso_region: string;
}): Continent => {
  if (airport.continent === 'AN') return 'AN';
  // OurAirports already places Turkey's airports on the right side of the
  // Bosporus.
  if (airport.iso_country === 'TR') return airport.continent;
  if (airport.iso_country === 'RU') {
    return ASIAN_RUSSIA.has(airport.iso_region) ? 'AS' : 'EU';
  }
  return COUNTRY_CONTINENTS.get(airport.iso_country) ?? airport.continent;
};
