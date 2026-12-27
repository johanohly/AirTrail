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

/** Where the browser keeps the scope an administrator last chose. */
export const FLIGHT_SCOPE_KEY = 'airtrail:flight-scope';

const storedFlightScopeSchema = z.object({
  userId: z.string().min(1),
  scope: flightScopeSchema,
});

/**
 * The scope `actorUserId` last chose in this browser, or their own flights. A
 * choice another user made here is not theirs.
 */
export const readFlightScope = (actorUserId: string): FlightScope => {
  try {
    const stored = storedFlightScopeSchema.safeParse(
      JSON.parse(localStorage.getItem(FLIGHT_SCOPE_KEY) ?? 'null'),
    );
    return stored.success && stored.data.userId === actorUserId
      ? stored.data.scope
      : DEFAULT_FLIGHT_SCOPE;
  } catch {
    // Storage can be unavailable, e.g. in private mode.
    return DEFAULT_FLIGHT_SCOPE;
  }
};

export const writeFlightScope = (
  actorUserId: string,
  scope: FlightScope,
): void => {
  try {
    localStorage.setItem(
      FLIGHT_SCOPE_KEY,
      JSON.stringify({ userId: actorUserId, scope }),
    );
  } catch {
    // Storage can be unavailable, e.g. in private mode.
  }
};

/**
 * Whether a scope can be shown now. The permission to read other users'
 * flights can be taken away, and a user can be deleted.
 */
export const canShowFlightScope = (
  scope: FlightScope,
  access: { canReadAny: boolean; userIds: ReadonlySet<string> },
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
