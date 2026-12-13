import type { PageServerLoad } from './$types';

import { prefetchFlightPageData } from '#lib/server/utils/flight-page.ts';

export const load: PageServerLoad = (event) => prefetchFlightPageData(event);
