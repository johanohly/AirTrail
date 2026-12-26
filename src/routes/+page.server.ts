import type { PageServerLoad } from './$types';

import { prefetchFlightPageData } from '#lib/server/flight/prefetch-flights.ts';

export const load: PageServerLoad = (event) => prefetchFlightPageData(event);
