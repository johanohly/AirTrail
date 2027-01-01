import { z } from 'zod';

export const flightScopeSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('mine') }),
  z.object({ scope: z.literal('user'), userId: z.string().min(1) }),
  z.object({ scope: z.literal('all') }),
]);

export type FlightScope = z.infer<typeof flightScopeSchema>;
export type ResolvedFlightScope = Exclude<FlightScope, { scope: 'mine' }>;

export const DEFAULT_FLIGHT_SCOPE = {
  scope: 'mine',
} satisfies FlightScope;

const storageKey = (userId: string) => `airtrail:flight-scope:${userId}`;

export const readFlightScope = (userId: string): FlightScope => {
  try {
    const stored = localStorage.getItem(storageKey(userId));
    return stored
      ? flightScopeSchema.parse(JSON.parse(stored))
      : DEFAULT_FLIGHT_SCOPE;
  } catch {
    // Storage can be unavailable, e.g. in private mode.
    return DEFAULT_FLIGHT_SCOPE;
  }
};

export const writeFlightScope = (userId: string, scope: FlightScope): void => {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(scope));
  } catch {
    // Storage can be unavailable, e.g. in private mode.
  }
};

/** False once the permission is taken away or the chosen user is deleted. */
export const canShowFlightScope = (
  scope: FlightScope,
  access: { canReadAny: boolean; users: readonly { id: string }[] },
): boolean => {
  if (scope.scope === 'mine') return true;
  if (!access.canReadAny) return false;
  return (
    scope.scope === 'all' || access.users.some(({ id }) => id === scope.userId)
  );
};

export const resolveFlightScope = (
  scope: FlightScope,
  actorUserId: string,
): ResolvedFlightScope =>
  scope.scope === 'mine' ? { scope: 'user', userId: actorUserId } : scope;

export type FlightScopeParseResult =
  | { success: true; data: FlightScope }
  | { success: false; reason: 'invalid_scope' | 'missing_user' };

export const parseFlightScopeSearchParams = (
  searchParams: URLSearchParams,
): FlightScopeParseResult => {
  const scope = searchParams.get('scope') ?? 'mine';
  if (scope === 'mine' || scope === 'all') {
    return { success: true, data: { scope } };
  }
  if (scope !== 'user') {
    return { success: false, reason: 'invalid_scope' };
  }

  const userId = searchParams.get('userId');
  return userId
    ? { success: true, data: { scope, userId } }
    : { success: false, reason: 'missing_user' };
};
