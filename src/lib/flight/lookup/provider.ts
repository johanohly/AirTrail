import type { FlightLookupProviderId } from '#lib/zod/config.ts';

/*
 * The service that answers flight lookups. The setting only decides between
 * the two paid services when both have a key. Without a key it is adsbdb,
 * which only knows routes.
 */
export const activeLookupProvider = (
  hasKey: { aerodatabox: boolean; flightera: boolean },
  preferred: FlightLookupProviderId = 'aerodatabox',
): FlightLookupProviderId | 'adsbdb' => {
  if (hasKey[preferred]) return preferred;
  if (hasKey.aerodatabox) return 'aerodatabox';
  return hasKey.flightera ? 'flightera' : 'adsbdb';
};
