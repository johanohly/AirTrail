import type { RequestEvent } from '@sveltejs/kit';

import { DEFAULT_FLIGHT_SCOPE } from '#lib/flight-scope.ts';
import { canListFlights } from '#lib/server/authorization/flight.ts';
import { trpcServer } from '#lib/server/server.ts';

/**
 * Returns what a page's server load prefetched, for the client's query cache.
 * SvelteKit 3 serializes each load's data as soon as that load resolves, so
 * the root layout's copy goes out before any page has prefetched anything.
 * Pages that prefetch return this after their queries instead.
 */
export const hydratePrefetched = (event: RequestEvent) => ({
  trpc: trpcServer.hydrateToClient(event),
});

/**
 * Prefetches the flight list for the map page and its `/flights` and
 * `/statistics` aliases, so the initial render has the flights ready.
 *
 * Tracks are left to the client. They are most of the bytes (every track,
 * thinned for the map), and the pages are client-rendered, so this load runs
 * on every navigation to them, not only the first: prefetching tracks held
 * each return to the map until all of them had downloaded again, even with
 * the client's cache already holding them.
 */
export const prefetchFlightPageData = async (event: RequestEvent) => {
  if (
    event.locals.authorization &&
    canListFlights(event.locals.authorization, DEFAULT_FLIGHT_SCOPE)
  ) {
    await trpcServer.flight.list.ssr({ scope: 'mine' });
  }
  return hydratePrefetched(event);
};
