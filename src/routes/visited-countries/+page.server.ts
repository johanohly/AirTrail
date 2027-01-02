import type { PageServerLoad } from './$types';

import { trpcServer } from '#lib/server/server.ts';
import { hydratePrefetched } from '#lib/server/flight/prefetch-flights.ts';

export const load: PageServerLoad = async (event) => {
  await trpcServer.visitedCountries.list.ssr();
  return hydratePrefetched(event);
};
