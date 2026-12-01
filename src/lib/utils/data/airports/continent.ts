import { ContinentMap, type Airport } from '$lib/db/types';
import { countryFromAlpha2 } from '$lib/utils/data/countries';

type Continent = Airport['continent'];

/*
 * OurAirports assigns continents per airport by geography, and inconsistently:
 * the Canary Islands, Ceuta and Melilla are in Africa, several Greek islands
 * are in Asia, and Russian airports land on either side of the Urals almost at
 * random. Users count a trip to the Canaries as a trip to Spain, so an airport
 * takes its country's continent from the same registry the countries chart
 * uses. Only Russia and Turkey, whose territory spans Europe and Asia, are
 * split geographically.
 */

const CONTINENT_CODES = Object.fromEntries(
  Object.entries(ContinentMap).map(([code, name]) => [name, code]),
) as Record<string, Continent>;

// Federal subjects of the Ural, Siberian and Far Eastern federal districts.
const ASIAN_RUSSIA = new Set(
  [
    'CHE KGN KHM SVE TYU YAN',
    'AL ALT IRK KEM KK KYA NVS OMS TOM TY',
    'AMU BU CHU KAM KHA MAG PRI SA SAK YEV ZAB',
  ]
    .join(' ')
    .split(' ')
    .map((code) => `RU-${code}`),
);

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

  const continent = countryFromAlpha2(airport.iso_country)?.continent;
  return (continent && CONTINENT_CODES[continent]) || airport.continent;
};
