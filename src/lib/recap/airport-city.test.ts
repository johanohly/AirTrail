import { expect, it } from 'vitest';

import { airportCity } from './airport-city';

it.each([
  ['LGAV', 'Spata-Artemida', 'Athens'],
  ['EBBR', 'Zaventem', 'Brussels'],
  ['LIMC', 'Ferno (VA)', 'Milan'],
  ['LIML', 'Segrate (MI)', 'Milan'],
  ['EDDF', 'Frankfurt am Main', 'Frankfurt'],
  ['ENGM', 'Oslo (Gardermoen)', 'Oslo'],
  ['LFPG', "Paris (Roissy-en-France, Val-d'Oise)", 'Paris'],
  ['ZPPP', 'Kunming', 'Kunming'],
])('names the city served by %s', (icao, municipality, expected) => {
  expect(
    airportCity({
      icao,
      municipality,
      custom: false,
      name: 'Airport',
      iata: null,
    }),
  ).toBe(expected);
});
it('keeps the name of a custom airport even when the code matches', () => {
  const airport = {
    icao: 'LGAV',
    iata: 'ATH',
    custom: true,
    name: 'My airfield (north)',
    municipality: 'My town (west), county',
  };
  expect(airportCity(airport)).toBe(airport.municipality);
  expect(airportCity({ ...airport, municipality: null })).toBe(airport.name);
});
