import type { CalendarDate } from '@internationalized/date';

import type { OptionFilterId } from './definitions';

import type { Route } from '#lib/flight/route.ts';

export type OptionFilterOperator = 'is' | 'is not' | 'is any of' | 'is none of';

export type MultiOptionFilterOperator =
  | 'include'
  | 'exclude'
  | 'include any of'
  | 'include all of'
  | 'include exactly'
  | 'exclude if any of'
  | 'exclude if all'
  | 'exclude exactly';

export type OptionFilterState = {
  values: string[];
  operator: OptionFilterOperator | MultiOptionFilterOperator;
};

export type FlightFilters = {
  /** Only filters with values selected have an entry. */
  options: Partial<Record<OptionFilterId, OptionFilterState>>;
  fromDate: CalendarDate | undefined;
  toDate: CalendarDate | undefined;
  /** An airport or route pinned from the map details. */
  airportsEither: string[];
  routes: Route[];
};
