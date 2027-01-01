import type { ServerLoadEvent } from '@sveltejs/kit';

import { DEFAULT_FLIGHT_SCOPE, type FlightScope } from '#lib/flight/scope.ts';
import { canListFlights } from '#lib/server/authorization/flight.ts';
import { trpcServer } from '#lib/server/server.ts';

/**
 * Returns what a page's server load prefetched, for the client's query cache.
 * SvelteKit 3 serializes each load's data as soon as that load resolves, so
 * the root layout's copy goes out before any page has prefetched anything.
 * Pages that prefetch return this after their queries instead.
 */
export const hydratePrefetched = (event: ServerLoadEvent) => ({
  trpc: trpcServer.hydrateToClient(event),
});

/**
 * Prefetches the flight list for the map page and its `/flights` and
 * `/statistics` aliases, so the initial render has the flights ready. Tracks
 * load on the client: this load runs on every navigation to these pages, and
 * tracks are most of the bytes.
 */
export const prefetchFlightPageData = async (
  event: ServerLoadEvent,
  scope: FlightScope = DEFAULT_FLIGHT_SCOPE,
) => {
  if (
    event.locals.authorization &&
    canListFlights(event.locals.authorization, scope)
  ) {
    await trpcServer.flight.list.ssr(scope);
  }
  return hydratePrefetched(event);
};
