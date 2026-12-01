import { describe, expect, it } from 'vitest';

import { airportContinent } from './continent';

describe('airportContinent', () => {
  it('places the Canary Islands, Ceuta and Melilla in Europe', () => {
    for (const iso_region of ['ES-CN', 'ES-CE', 'ES-ML']) {
      expect(
        airportContinent({ continent: 'AF', iso_country: 'ES', iso_region }),
      ).toBe('EU');
    }
  });

  it('places Greek islands in Europe', () => {
    expect(
      airportContinent({
        continent: 'AS',
        iso_country: 'GR',
        iso_region: 'GR-L',
      }),
    ).toBe('EU');
  });

  it('places Cyprus in Europe', () => {
    expect(
      airportContinent({
        continent: 'AS',
        iso_country: 'CY',
        iso_region: 'CY-04',
      }),
    ).toBe('EU');
  });

  it('splits Russia at the Urals by federal subject', () => {
    expect(
      airportContinent({
        continent: 'AS',
        iso_country: 'RU',
        iso_region: 'RU-TA',
      }),
    ).toBe('EU');
    expect(
      airportContinent({
        continent: 'EU',
        iso_country: 'RU',
        iso_region: 'RU-NVS',
      }),
    ).toBe('AS');
  });

  it('keeps both sides of Istanbul as OurAirports places them', () => {
    expect(
      airportContinent({
        continent: 'EU',
        iso_country: 'TR',
        iso_region: 'TR-34',
      }),
    ).toBe('EU');
    expect(
      airportContinent({
        continent: 'AS',
        iso_country: 'TR',
        iso_region: 'TR-34',
      }),
    ).toBe('AS');
  });

  it('keeps Antarctic airports in Antarctica', () => {
    expect(
      airportContinent({
        continent: 'AN',
        iso_country: 'TF',
        iso_region: 'TF-U-A',
      }),
    ).toBe('AN');
  });

  it('falls back to the source continent for countries without one', () => {
    expect(
      airportContinent({
        continent: 'AS',
        iso_country: 'TW',
        iso_region: 'TW-TPE',
      }),
    ).toBe('AS');
  });
});
