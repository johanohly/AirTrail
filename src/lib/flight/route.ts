export type Route = {
  a: string;
  b: string;
};

export function normalizeRoute(idA: string, idB: string): Route {
  return idA <= idB ? { a: idA, b: idB } : { a: idB, b: idA };
}

export function routeMatchesEndpoints(
  fromId: string | number | null | undefined,
  toId: string | number | null | undefined,
  route: Route | null | undefined,
): boolean {
  if (fromId == null || toId == null || !route) return false;
  const from = fromId.toString();
  const to = toId.toString();
  return (
    (from === route.a && to === route.b) || (from === route.b && to === route.a)
  );
}

/** Identifies a route in either direction. */
export const getRouteKey = (fromId: number, toId: number) =>
  fromId <= toId ? `${fromId}:${toId}` : `${toId}:${fromId}`;
