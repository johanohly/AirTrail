import { defineEnvVars } from '@sveltejs/kit/env';

import { appConfigEnvPaths } from '#lib/zod/config.ts';

/** Accepts any value, including a missing one. */
const optional = { schema: (value: string | undefined) => value };

/*
 * SvelteKit only exposes declared variables, and `appConfig.loadFromEnv` reads
 * every app config setting from the environment, so those are declared too.
 */
const appConfigVariables = Object.fromEntries(
  appConfigEnvPaths().map((path) => [path.join('_').toUpperCase(), optional]),
);

export const variables = defineEnvVars({
  ...appConfigVariables,
  ORIGIN: optional,
  OAUTH_ALLOW_INSECURE_HTTP: optional,
  UPLOAD_LOCATION: optional,
  DISABLE_RATE_LIMITS: optional,
  DEMO_MODE: optional,
  DEMO_SESSION_ENDS_AT: optional,
  OAUTH_ROLE_MAPPING_MODE: optional,
  OAUTH_ROLE_CLAIM: optional,
  OAUTH_ROLE_MAPPINGS: optional,
  DB_URL: optional,
});
