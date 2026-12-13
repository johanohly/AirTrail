import { TZDate } from '@date-fns/tz';
import { describe, expect, it } from 'vitest';

import { getFetchedSources, isFutureLookupResult } from './fetched-times';

const dep = new TZDate('2026-01-01T14:30:00Z', 'UTC');
const arr = new TZDate('2026-01-01T18:00:00Z', 'UTC');

describe('getFetchedSources', () => {
  it('provides actual times only for non-future flights with both endpoints', () => {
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

  it('omits actual times when only one endpoint is present', () => {
    const sources = getFetchedSources({ departure: dep }, false);
    expect(sources.departure).toBeNull();
    expect(sources.arrival).toBeNull();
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
