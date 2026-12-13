import { z } from 'zod';

import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';
import { authedProcedure, router } from '#lib/server/trpc.ts';
import { findAircraft } from '#lib/server/utils/aircraft.ts';
import { findAirline } from '#lib/server/utils/airline.ts';
import { findAirports } from '#lib/server/utils/airport.ts';

export const autocompleteRouter = router({
  airport: authedProcedure
    .input(z.string())
    .query(async ({ input }): Promise<Airport[]> => {
      return await findAirports(input);
    }),
  aircraft: authedProcedure
    .input(z.string())
    .query(async ({ input }): Promise<Aircraft[]> => {
      return (await findAircraft(input)) ?? [];
    }),
  airline: authedProcedure
    .input(z.string())
    .query(async ({ input }): Promise<Airline[]> => {
      return (await findAirline(input)) ?? [];
    }),
});
