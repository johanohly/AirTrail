import { describe, expect, it } from 'vitest';

import { getAirportTimezone } from './timezone';

describe('getAirportTimezone', () => {
  it.each([
    { name: 'Tabatinga', icao: 'SBTT', lat: -4.25567, lon: -69.935799 },
    {
      name: 'São Paulo de Olivença',
      icao: 'SDCG',
      lat: -3.46907,
      lon: -68.921056,
    },
    { name: 'Itamarati', icao: 'SSSM', lat: -6.41454, lon: -68.257845 },
    { name: 'Eirunepé', icao: 'SWEI', lat: -6.639533, lon: -69.879709 },
  ])('puts $name on west Amazonas time', ({ icao, lat, lon }) => {
    expect(getAirportTimezone(icao, lat, lon)).toBe('America/Eirunepe');
  });

  it('keeps Manaus on east Amazonas time', () => {
    expect(getAirportTimezone('SBEG', -3.03861, -60.0497)).toBe(
      'America/Manaus',
    );
  });
});
