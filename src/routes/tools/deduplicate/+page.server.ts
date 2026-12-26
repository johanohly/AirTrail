import { error, redirect } from '@sveltejs/kit';

import type { PageServerLoad } from './$types';

import { canDeduplicateOwnFlights } from '#lib/authorization/permissions.ts';
import { findDuplicateFlights } from '#lib/server/flight/find-duplicates.ts';
import { listFlights } from '#lib/server/flight/flight-queries.ts';

export const load: PageServerLoad = async ({ locals }) => {
  const user = locals.user;
  if (!user) {
    return redirect(302, '/login');
  }
  if (
    !locals.authorization ||
    !canDeduplicateOwnFlights(locals.authorization)
  ) {
    return error(403, 'Forbidden');
  }

  const flights = await listFlights(user.id);

  return {
    flights: findDuplicateFlights(flights),
  };
};
