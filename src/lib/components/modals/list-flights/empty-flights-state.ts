import type { FlightTimeView } from '#lib/flight/time-view.ts';

export type EmptyFlightsKind = 'none' | 'temp' | 'filters' | 'time-view';

/**
 * Why the list is empty. A view with no flights at all says so before the
 * filters are blamed, since clearing them would not bring anything back.
 */
export const emptyFlightsKind = ({
  hasFlights,
  hasTempFilters,
  hasFilters,
  timeView,
  timeViewHasFlights,
}: {
  hasFlights: boolean;
  hasTempFilters: boolean;
  hasFilters: boolean;
  timeView: FlightTimeView | undefined;
  timeViewHasFlights: boolean;
}): EmptyFlightsKind => {
  if (!hasFlights) return 'none';
  if (hasTempFilters) return 'temp';
  if (!timeView || timeView === 'all') return 'filters';
  if (hasFilters && timeViewHasFlights) return 'filters';
  return 'time-view';
};
