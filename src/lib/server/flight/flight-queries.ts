import { db } from '#lib/db/index.ts';
import {
  getFlightPrimitive,
  listAllFlightsPrimitive,
  listFlightBaseQuery,
  listFlightPrimitive,
  listGuestNamesPrimitive,
} from '#lib/db/queries.ts';
import type { ResolvedFlightScope } from '#lib/flight/scope.ts';

export const listFlightsQuery = (userId: string) => {
  return listFlightBaseQuery(db, userId);
};

export const listFlights = async (userId: string) => {
  return await listFlightPrimitive(db, userId);
};

export const listAllFlights = async () => {
  return await listAllFlightsPrimitive(db);
};

export const listGuestNames = async (userId: string) => {
  return await listGuestNamesPrimitive(db, userId);
};

export const listFlightsInScope = async (scope: ResolvedFlightScope) =>
  scope.scope === 'all'
    ? await listAllFlights()
    : await listFlights(scope.userId);

export const getFlight = async (id: number) => {
  return await getFlightPrimitive(db, id);
};

export const deleteFlight = async (id: number) => {
  return await db.deleteFrom('flight').where('id', '=', id).executeTakeFirst();
};
