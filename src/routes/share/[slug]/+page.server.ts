import type { PageServerLoad } from './$types';

import { trpcServer } from '#lib/server/server.ts';
import { hydratePrefetched } from '#lib/server/flight/prefetch-flights.ts';

export const load: PageServerLoad = async (event) => {
  const { slug } = event.params;
  const share = await trpcServer.share.public.ssr({ slug });
  return {
    ...hydratePrefetched(event),
    shareOwnerPreferences: share?.ownerPreferences,
  };
};
