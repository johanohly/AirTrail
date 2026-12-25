import { sql } from 'kysely';
import { z } from 'zod';

import * as env from '$app/env/private';
import { db } from '#lib/db/index.ts';
import { mapConfigsHaveSameSettings } from '#lib/map/map-settings.ts';
import { type DeepBoolean, deepSetAllValues } from '#lib/utils/index.ts';
import { deepMerge, removeUndefined, mapSetValues } from '#lib/utils/other.ts';
import {
  appConfigEnvPaths,
  appConfigSchema,
  clientAppConfigSchema,
  DEFAULT_MAP_CONFIG,
  type MapConfig,
} from '#lib/zod/config.ts';

export type FullAppConfig = z.infer<typeof appConfigSchema>;
export type ClientAppConfig = z.infer<typeof clientAppConfigSchema>;
type ConfigPath<T> = T extends object
  ? { [K in keyof T]: [K, ...ConfigPath<T[K]>] }[keyof T]
  : [];
type AppConfigPath = ConfigPath<FullAppConfig>;

export class AppConfig {
  #appConfig: FullAppConfig | null = null;

  // Whether a field has a value set. Useful in the frontend to know if a value is set even if the value itself is server-only.
  configured: DeepBoolean<FullAppConfig, boolean> | null = null;
  envConfigured: DeepBoolean<FullAppConfig, boolean> | null = null;

  #reviseMapConfig(current: MapConfig, next: MapConfig): MapConfig {
    return {
      ...next,
      styleRevision: mapConfigsHaveSameSettings(current, next)
        ? current.styleRevision
        : current.styleRevision + 1,
    };
  }

  async get({ withCache = true } = {}) {
    if (this.#appConfig && withCache) {
      return this.#appConfig;
    }

    this.#appConfig = await this.load();
    return this.#appConfig;
  }

  async getClientConfig() {
    const config = await this.get();
    if (!config) {
      return null;
    }

    return clientAppConfigSchema.parse(config);
  }

  async set(config: Partial<FullAppConfig>) {
    const currentConfig = await this.get();
    if (!currentConfig) {
      return false;
    }

    // Remove undefined values from the new config, as only unchanged values are undefined
    const merged = deepMerge(currentConfig, removeUndefined(config));
    const parsedConfig = appConfigSchema.parse(merged);
    const newConfig = {
      ...parsedConfig,
      map: this.#reviseMapConfig(currentConfig.map, parsedConfig.map),
    };

    const result = await db
      .updateTable('appConfig')
      .set('config', newConfig)
      .execute();
    if (!result) {
      return false;
    }

    this.#appConfig = newConfig;
    this.configured = mapSetValues(this.#appConfig);
    return true;
  }

  /*
   * Writes this one field, because `set` writes the whole cached config and
   * would undo settings another instance saved while the backfill ran.
   */
  async markDurationsFilled() {
    await sql`
      update app_config
      set config = jsonb_set(config, '{data,durationsFilled}', 'true')
    `.execute(db);
    await this.get({ withCache: false });
  }

  async load() {
    const result = await db
      .selectFrom('appConfig')
      .select('config')
      .executeTakeFirst();

    if (!result?.config) {
      return null;
    }

    let parsed = appConfigSchema.safeParse(result.config);

    if (!parsed.success) {
      // Config is missing some fields - merge with defaults
      const defaultConfig: FullAppConfig = {
        oauth: {
          enabled: false,
          issuerUrl: null,
          clientId: null,
          clientSecret: null,
          tokenEndpointAuthMethod: 'client_secret_post',
          scope: 'openid profile',
          prompt: null,
          autoRegister: true,
          autoLogin: false,
          hidePasswordForm: false,
          buttonText: 'Log in with SSO',
          syncPicture: false,
        },
        integrations: {
          aeroDataBoxKey: null,
          aeroDataBoxEndpoint: 'rapidapi',
          openAipKey: null,
          aircraftPhotosEnabled: false,
        },
        map: { ...DEFAULT_MAP_CONFIG },
        data: {
          lastSynced: null,
        },
      };

      // Merge: defaults first, then overlay existing values
      const rawConfig = result.config as Record<string, any>;
      const merged = deepMerge(defaultConfig, removeUndefined(rawConfig));

      parsed = appConfigSchema.safeParse(merged);
      if (!parsed.success) {
        console.error('Invalid app config in database:', parsed.error.issues);
        process.exit(-1);
      }

      // Write the complete merged config back to DB
      await db.updateTable('appConfig').set('config', parsed.data).execute();
    }

    return parsed.data;
  }

  /*
   * Only booleans and null are converted. Numeric settings use `z.coerce`, so
   * everything else stays a string -- a digit-only OAuth client ID included.
   */
  #parseEnvValue(value: string): string | boolean | null {
    const lowerValue = value.trim().toLowerCase();
    if (lowerValue === 'true') return true;
    if (lowerValue === 'false') return false;
    if (lowerValue === 'null') return null;
    return value;
  }

  async loadFromEnv() {
    const configPaths = appConfigEnvPaths();
    // An empty variable (`KEY=` in .env) counts as unset.
    const envEntries = Object.entries(env).reduce<
      Record<string, string | boolean | null>
    >((acc, [key, value]) => {
      if (value?.trim()) acc[key.toLowerCase()] = this.#parseEnvValue(value);
      return acc;
    }, {});

    function setNestedValue(
      obj: Record<string, any>,
      keys: string[],
      value: any,
    ) {
      const lastKey = keys.at(-1);
      if (!lastKey) return;

      let current = obj;
      for (const key of keys.slice(0, -1)) {
        if (!current[key]) current[key] = {};
        current = current[key];
      }
      current[lastKey] = value;
    }

    const envConfig: Record<string, any> = {};

    for (const path of configPaths) {
      const keyPathString = path.join('_').toLowerCase();
      if (keyPathString in envEntries) {
        const camelPath = path.map((key) => {
          return key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
        });
        setNestedValue(envConfig, camelPath, envEntries[keyPathString]);
      }
    }

    const currentConfig = await this.get();
    const merged = deepMerge(currentConfig, envConfig);
    const validConfig = appConfigSchema.safeParse(merged);
    if (!validConfig.success) {
      console.error('Invalid app config in .env:', validConfig.error.issues);
      process.exit(-1);
    }

    const nextConfig = currentConfig
      ? {
          ...validConfig.data,
          map: this.#reviseMapConfig(currentConfig.map, validConfig.data.map),
        }
      : validConfig.data;

    await db.updateTable('appConfig').set('config', nextConfig).execute();
    this.#appConfig = nextConfig;

    const allFields = deepSetAllValues(this.#appConfig, false);
    const envConfiguredFields = deepSetAllValues(envConfig, true);
    this.envConfigured = deepMerge(allFields, envConfiguredFields);

    this.configured = mapSetValues(this.#appConfig);

    console.log('Loaded config from .env');
  }

  isEnvConfigured<Path extends AppConfigPath>(configPath: Path): boolean {
    if (!this.envConfigured) {
      return false;
    }

    let current: any = this.envConfigured;

    for (const key of configPath) {
      if (current && typeof current === 'object' && key in current) {
        current = current[key];
      } else {
        return false;
      }
    }

    return current === true;
  }
}

export const appConfig = new AppConfig();
