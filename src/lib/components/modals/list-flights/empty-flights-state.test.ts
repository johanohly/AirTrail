import { describe, expect, it } from 'vitest';

import { emptyFlightsKind } from './empty-flights-state';

const base = {
  hasFlights: true,
  hasTempFilters: false,
  hasFilters: false,
  timeView: 'upcoming' as const,
  timeViewHasFlights: true,
};

describe('emptyFlightsKind', () => {
  it('says there are no flights yet before anything else', () => {
    expect(emptyFlightsKind({ ...base, hasFlights: false })).toBe('none');
  });

  it('blames the filters when the view has flights they hide', () => {
    expect(emptyFlightsKind({ ...base, hasFilters: true })).toBe('filters');
  });

  it('says the view is empty when it has no flights, even with filters', () => {
    expect(
      emptyFlightsKind({
        ...base,
        hasFilters: true,
        timeViewHasFlights: false,
      }),
    ).toBe('time-view');
  });

  it('blames the filters in all', () => {
    expect(
      emptyFlightsKind({ ...base, timeView: 'all', timeViewHasFlights: false }),
    ).toBe('filters');
  });

  it('puts an airport or route drill-down first', () => {
    expect(
      emptyFlightsKind({
        ...base,
        hasTempFilters: true,
        timeViewHasFlights: false,
      }),
    ).toBe('temp');
  });
});
