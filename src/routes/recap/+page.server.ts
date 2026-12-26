import type { PageServerLoad } from './$types';

import { DEFAULT_FLIGHT_SCOPE, type FlightScope } from '#lib/flight/scope.ts';
import { canListFlights } from '#lib/server/authorization/flight.ts';
import { prefetchFlightPageData } from '#lib/server/flight/prefetch-flights.ts';

export const load: PageServerLoad = async (event) => {
  const { user, authorization } = event.locals;
  const userId = event.url.searchParams.get('user');
  const theirs: FlightScope | null =
    userId && /^\w+$/.test(userId) && userId !== user?.id
      ? { scope: 'user', userId }
      : null;
  const scope =
    theirs && authorization && canListFlights(authorization, theirs)
      ? theirs
      : DEFAULT_FLIGHT_SCOPE;
  return { ...(await prefetchFlightPageData(event, scope)), chrome: false };
};
