import type { PageServerLoad } from './$types';

import { trpcServer } from '#lib/server/server.ts';

export const load: PageServerLoad = async () => {
  await trpcServer.visitedCountries.list.ssr();
};
