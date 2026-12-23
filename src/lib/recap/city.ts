import type { Airport } from '#lib/db/types.ts';

// Some airports list the municipality of the runway. Key by ICAO so that a
// reassigned passenger code won't rename another airport.
const cities = new Map([
  ['EBBR', 'Brussels'],
  ['EDDF', 'Frankfurt'],
  ['EDFH', 'Frankfurt'],
  ['EGPH', 'Edinburgh'],
  ['EPKK', 'Kraków'],
  ['EPMO', 'Warsaw'],
  ['KIAD', 'Washington'],
  ['LATI', 'Tirana'],
  ['LDZA', 'Zagreb'],
  ['LFLL', 'Lyon'],
  ['LFML', 'Marseille'],
  ['LFQQ', 'Lille'],
  ['LGAV', 'Athens'],
  ['LGSA', 'Chania'],
  ['LIMC', 'Milan'],
  ['LIMF', 'Turin'],
  ['LIML', 'Milan'],
  ['LIPX', 'Verona'],
  ['LJLJ', 'Ljubljana'],
  ['LOWG', 'Graz'],
  ['LROP', 'Bucharest'],
  ['LTBJ', 'İzmir'],
  ['LTFJ', 'Istanbul'],
  ['LWSK', 'Skopje'],
  ['OPIS', 'Islamabad'],
  ['RJGG', 'Nagoya'],
  ['RJSS', 'Sendai'],
  ['SUMU', 'Montevideo'],
  ['UHWW', 'Vladivostok'],
  ['VMMC', 'Macau'],
  ['WADD', 'Denpasar'],
  ['WIMM', 'Medan'],
  ['WMKK', 'Kuala Lumpur'],
]);

export const airportCity = ({
  custom,
  icao,
  iata,
  municipality,
  name,
}: Pick<Airport, 'custom' | 'icao' | 'iata' | 'municipality' | 'name'>) => {
  const town = municipality || name || iata || icao;
  if (custom) return town;
  return (
    cities.get(icao) ??
    (town
      .replace(/\s*\([^)]*\)/g, '')
      .split(',')[0]!
      .replace(/ (International )?Airport$/, '')
      .trim() ||
      iata ||
      icao)
  );
};
