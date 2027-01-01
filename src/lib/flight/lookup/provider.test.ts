import { describe, expect, it } from 'vitest';

import { activeLookupProvider } from './provider';

const keys = (aerodatabox: boolean, flightera: boolean) => ({
  aerodatabox,
  flightera,
});

describe('activeLookupProvider', () => {
  it('keeps AeroDataBox when a Flightera key is added', () => {
    expect(activeLookupProvider(keys(true, true))).toBe('aerodatabox');
  });

  it('uses the chosen service when both have a key', () => {
    expect(activeLookupProvider(keys(true, true), 'flightera')).toBe(
      'flightera',
    );
  });

  it('uses the only service with a key, whatever was chosen', () => {
    expect(activeLookupProvider(keys(false, true))).toBe('flightera');
    expect(activeLookupProvider(keys(true, false), 'flightera')).toBe(
      'aerodatabox',
    );
  });

  it('falls back to adsbdb without a key', () => {
    expect(activeLookupProvider(keys(false, false), 'flightera')).toBe(
      'adsbdb',
    );
  });
});
