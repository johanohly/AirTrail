import type { PageServerLoad } from './$types';

import { prefetchFlightPageData } from '#lib/server/flight/prefetch-flights.ts';

export const load: PageServerLoad = async (event) => ({
  ...(await prefetchFlightPageData(event)),
  chrome: false,
});
