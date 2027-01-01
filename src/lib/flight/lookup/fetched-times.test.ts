import { TZDate } from '@date-fns/tz';
import { describe, expect, it } from 'vitest';

import { getFetchedSources, isFutureLookupResult } from './fetched-times';

const dep = new TZDate('2026-01-01T14:30:00Z', 'UTC');
const arr = new TZDate('2026-01-01T18:00:00Z', 'UTC');

describe('getFetchedSources', () => {
  it('provides the actual times of a flight that has flown', () => {
    const sources = getFetchedSources({ departure: dep, arrival: arr }, false);
    expect(sources.departure).toBe(dep);
    expect(sources.arrival).toBe(arr);
  });

  it('drops actual times for future flights and falls back to scheduled', () => {
    const sources = getFetchedSources({ departure: dep, arrival: arr }, true);
    expect(sources.departure).toBeNull();
    expect(sources.arrival).toBeNull();
    expect(sources.departureScheduled).toBe(dep);
    expect(sources.arrivalScheduled).toBe(arr);
  });

  it('provides the one actual time a lookup has', () => {
    expect(getFetchedSources({ departure: dep }, false)).toMatchObject({
      departure: dep,
      arrival: null,
    });
    expect(getFetchedSources({ arrival: arr }, false)).toMatchObject({
      departure: null,
      arrival: arr,
    });
  });

  it('leaves out the estimated arrival of a flight in the air', () => {
    const inTheAir = Date.parse('2026-01-01T16:00:00Z');
    expect(
      getFetchedSources({ departure: dep, arrival: arr }, false, inTheAir),
    ).toMatchObject({ departure: dep, arrival: null });
  });
});

describe('isFutureLookupResult', () => {
  it('goes by the scheduled departure first', () => {
    const scheduled = new TZDate('2026-01-02T10:00:00Z', 'UTC');
    expect(
      isFutureLookupResult(
        { departure: dep, departureScheduled: scheduled },
        Date.parse('2026-01-01T20:00:00Z'),
      ),
    ).toBe(true);
  });

  it('treats a result without times as past', () => {
    expect(isFutureLookupResult({}, 0)).toBe(false);
  });
});
