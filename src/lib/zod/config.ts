import { z } from 'zod';

import { MAP_PROVIDERS, PROTOMAPS_SOURCE_KINDS } from '#lib/map/basemap.ts';

const DEFAULT_PROTOMAPS_ASSETS_BASE_URL =
  'https://protomaps.github.io/basemaps-assets';

const AERODATABOX_ENDPOINTS = ['rapidapi', 'direct'] as const;
export type AeroDataBoxEndpoint = (typeof AERODATABOX_ENDPOINTS)[number];

export const FLIGHT_LOOKUP_PROVIDERS = [
  'auto',
  'aerodatabox',
  'flightera',
  'all',
  'adsbdb',
] as const;
export type FlightLookupProviderId = (typeof FLIGHT_LOOKUP_PROVIDERS)[number];

const nullableTrimmedString = z
  .string()
  .trim()
  .nullable()
  .default(null)
  .transform((value) => value || null);

const mapResourceBaseUrl = z
  .string()
  .trim()
  .refine((value) => {
    if (value.startsWith('/')) {
      return value.length > 1 && !value.startsWith('//');
    }

    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, 'Use an HTTP(S) URL or a root-relative path.');

const emptyFormValueToUndefined = (value: unknown) =>
  value === '' || value === null ? undefined : value;

const customMapStyleUrl = z.preprocess((value) => {
  if (
    typeof value === 'string' &&
    value.startsWith('/api/map-styles/airport/style.json?')
  ) {
    return null;
  }
  return value;
}, nullableTrimmedString);

export const oauthConfigSchema = z.object({
  enabled: z.boolean().default(false),
  issuerUrl: nullableTrimmedString,
  clientId: nullableTrimmedString,
  clientSecret: z.string().nullable(),
  tokenEndpointAuthMethod: z
    .enum(['client_secret_post', 'client_secret_basic'])
    .default('client_secret_post'),
  scope: z.preprocess(
    emptyFormValueToUndefined,
    z.string().min(1).default('openid profile'),
  ),
  prompt: nullableTrimmedString,
  autoRegister: z.boolean().nullable().default(true),
  autoLogin: z.boolean().nullable().default(false),
  hidePasswordForm: z.boolean().nullable().default(false),
  buttonText: z.preprocess(
    emptyFormValueToUndefined,
    z.string().default('Log in with SSO'),
  ),
  syncPicture: z.boolean().default(false),
});

export const integrationsConfigSchema = z.object({
  aeroDataBoxKey: z.string().nullable(),
  aeroDataBoxEndpoint: z.enum(AERODATABOX_ENDPOINTS).default('rapidapi'),
  flighteraKey: z.string().nullable().default(null),
  flightLookupProvider: z.enum(FLIGHT_LOOKUP_PROVIDERS).default('auto'),
  openAipKey: z.string().nullable(),
  aircraftPhotosEnabled: z.boolean().default(false),
});

export const mapConfigSchema = z.object({
  provider: z.enum(MAP_PROVIDERS).default('openfreemap'),
  cartoApiKey: nullableTrimmedString,
  protomapsSourceKind: z.enum(PROTOMAPS_SOURCE_KINDS).default('hosted'),
  protomapsApiKey: nullableTrimmedString,
  protomapsSourceUrl: nullableTrimmedString,
  protomapsMaxZoom: z.coerce.number().int().min(0).max(24).default(15),
  protomapsAssetsBaseUrl: mapResourceBaseUrl
    .default(DEFAULT_PROTOMAPS_ASSETS_BASE_URL)
    .transform((value) => value.replace(/\/+$/, '')),
  protomapsLanguage: z.string().trim().min(2).max(16).default('en'),
  lightStyleUrl: customMapStyleUrl,
  darkStyleUrl: customMapStyleUrl,
  styleRevision: z.coerce.number().int().nonnegative().default(0),
});
export type MapConfig = z.infer<typeof mapConfigSchema>;
export const DEFAULT_MAP_CONFIG: Readonly<MapConfig> = Object.freeze(
  mapConfigSchema.parse({}),
);

export const mapSettingsFormSchema = z.object({
  provider: z.enum(MAP_PROVIDERS),
  cartoApiKey: z.string().trim().default(''),
  clearCartoApiKey: z.boolean().default(false),
  protomapsSourceKind: z
    .enum(PROTOMAPS_SOURCE_KINDS)
    .default(DEFAULT_MAP_CONFIG.protomapsSourceKind),
  protomapsApiKey: z.string().trim().default(''),
  clearProtomapsApiKey: z.boolean().default(false),
  protomapsSourceUrl: z.string().trim().default(''),
  protomapsMaxZoom: z.preprocess(
    emptyFormValueToUndefined,
    z.coerce
      .number()
      .int()
      .min(0)
      .max(24)
      .default(DEFAULT_MAP_CONFIG.protomapsMaxZoom),
  ),
  protomapsAssetsBaseUrl: z.preprocess(
    emptyFormValueToUndefined,
    mapResourceBaseUrl.default(DEFAULT_MAP_CONFIG.protomapsAssetsBaseUrl),
  ),
  protomapsLanguage: z.preprocess(
    emptyFormValueToUndefined,
    z
      .string()
      .trim()
      .min(2)
      .max(16)
      .default(DEFAULT_MAP_CONFIG.protomapsLanguage),
  ),
  lightStyleUrl: z.string().trim().default(''),
  darkStyleUrl: z.string().trim().default(''),
});
export type MapSettingsFormData = z.infer<typeof mapSettingsFormSchema>;

const dataConfigSchema = z.object({
  lastSynced: z.string().nullable(),
});

export const appConfigSchema = z.object({
  oauth: oauthConfigSchema,
  integrations: integrationsConfigSchema,
  map: mapConfigSchema,
  data: dataConfigSchema,
});

/*
 * Every app config setting can be set from an environment variable named after
 * its snake_case path, such as `OAUTH_CLIENT_ID` for `oauth.clientId`.
 */
export const appConfigEnvPaths = (
  schema: z.ZodObject = appConfigSchema,
  parentPath: string[] = [],
): string[][] =>
  Object.entries(schema.shape).flatMap(([key, value]) => {
    const snakeKey = key.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    const path = [...parentPath, snakeKey];
    return value instanceof z.ZodObject
      ? appConfigEnvPaths(value, path)
      : [path];
  });

export const clientAppConfigSchema = appConfigSchema.extend({
  oauth: appConfigSchema.shape.oauth.omit({ clientSecret: true }),
  integrations: appConfigSchema.shape.integrations.omit({
    aeroDataBoxKey: true,
    flighteraKey: true,
    openAipKey: true,
  }),
  map: appConfigSchema.shape.map.omit({
    cartoApiKey: true,
    protomapsApiKey: true,
  }),
});
