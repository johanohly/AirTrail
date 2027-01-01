import { NodePostgresAdapter } from '@lucia-auth/adapter-postgresql';
import { Lucia } from 'lucia';

import { dev } from '$app/env';
import { ORIGIN } from '$app/env/private';
import { pool } from '#lib/db/index.ts';
import type { DB } from '#lib/db/schema.d.ts';

const adapter = new NodePostgresAdapter(pool, {
  user: 'user',
  session: 'session',
});

export const lucia = new Lucia(adapter, {
  sessionCookie: {
    attributes: {
      secure: !dev && ORIGIN?.startsWith('https://'),
    },
  },
  getUserAttributes(db) {
    return {
      username: db.username,
      // @ts-expect-error - Lucia establishes its own connection so the camel case translation layer does not get applied here
      displayName: db.display_name,
      // @ts-expect-error - Lucia reads snake_case columns without Kysely's mapper
      roleId: db.role_id,
      // @ts-expect-error - Same as above
      isOwner: db.is_owner,
      // @ts-expect-error - Same as above
      roleAssignmentSource: db.role_assignment_source,
      // @ts-expect-error - Same as above
      oauthId: db.oauth_id,
      // @ts-expect-error - Same as above
      avatarHash: db.avatar_hash,
      // @ts-expect-error - Same as above
      avatarSource: db.avatar_source,
      // The hash stays out of the session user; only its presence matters.
      hasPassword: db.password !== null,
      // @ts-expect-error - Same as above
      distanceUnit: db.distance_unit,
      // @ts-expect-error - Same as above
      windSpeedUnit: db.wind_speed_unit,
      // @ts-expect-error - Same as above
      temperatureUnit: db.temperature_unit,
      // @ts-expect-error - Same as above
      pressureUnit: db.pressure_unit,
      // @ts-expect-error - Same as above
      timeFormat: db.time_format,
      // @ts-expect-error - Same as above
      dateFormat: db.date_format,
      // @ts-expect-error - Same as above
      weekStartsOn: db.week_starts_on,
      // @ts-expect-error - Same as above
      flightTimeDisplay: db.flight_time_display,
    };
  },
});

declare module 'lucia' {
  interface Register {
    Lucia: typeof lucia;
    DatabaseUserAttributes: DB['user'];
  }
}
