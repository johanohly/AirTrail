import type { PageServerLoad } from './$types';

import { trpcServer } from '#lib/server/server.ts';
import { hydratePrefetched } from '#lib/server/utils/flight-page.ts';

export const load: PageServerLoad = async (event) => {
  await trpcServer.visitedCountries.list.ssr();
  return hydratePrefetched(event);
};
