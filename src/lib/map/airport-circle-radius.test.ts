import { describe, expect, it } from 'vitest';

import { getFlatMapAirportRadius } from './airport-circle-radius';

const mercatorScale = (latitude: number) =>
  1 / Math.cos((latitude * Math.PI) / 180);

const onScreen = (latitude: number) =>
  getFlatMapAirportRadius(100_000, latitude) * mercatorScale(latitude);

describe('getFlatMapAirportRadius', () => {
  it('draws the same on-screen size at every latitude', () => {
    for (const latitude of [-54.8, 0, 1.4, 35.8, 64.1, 78.2]) {
      expect(onScreen(latitude)).toBeCloseTo(onScreen(45));
    }
  });

  it('keeps the uncorrected size at mid-latitudes', () => {
    expect(getFlatMapAirportRadius(100_000, 45)).toBeCloseTo(100_000);
  });
});
