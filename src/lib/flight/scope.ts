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

/** Where the browser keeps the scope a user last chose, one entry per user. */
export const FLIGHT_SCOPE_KEY = 'airtrail:flight-scope';

const flightScopeKey = (userId: string) => `${FLIGHT_SCOPE_KEY}:${userId}`;

/** The scope `userId` last chose in this browser, or their own flights. */
export const readFlightScope = (userId: string): FlightScope => {
  try {
    const stored = flightScopeSchema.safeParse(
      JSON.parse(localStorage.getItem(flightScopeKey(userId)) ?? 'null'),
    );
    return stored.success ? stored.data : DEFAULT_FLIGHT_SCOPE;
  } catch {
    // Storage can be unavailable, e.g. in private mode.
    return DEFAULT_FLIGHT_SCOPE;
  }
};

/** Keeps the scope for `userId`. Their own flights need no entry. */
export const writeFlightScope = (userId: string, scope: FlightScope): void => {
  try {
    if (scope.scope === 'mine') {
      localStorage.removeItem(flightScopeKey(userId));
    } else {
      localStorage.setItem(flightScopeKey(userId), JSON.stringify(scope));
    }
  } catch {
    // Storage can be unavailable, e.g. in private mode.
  }
};

export type FlightScopeAccess = {
  canReadAny: boolean;
  userIds: ReadonlySet<string>;
};

/**
 * Whether a scope can be shown now. The permission to read other users'
 * flights can be taken away, and a user can be deleted.
 */
export const canShowFlightScope = (
  scope: FlightScope,
  access: FlightScopeAccess,
): boolean => {
  if (scope.scope === 'mine') return true;
  if (!access.canReadAny) return false;
  return scope.scope === 'all' || access.userIds.has(scope.userId);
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
