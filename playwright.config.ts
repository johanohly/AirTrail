import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const isCI = !!process.env.CI;

// Nothing outside this machine can slow down or fail a test, so the map gets
// an empty style instead of downloading real tiles.
const BLANK_MAP_STYLE =
  'data:application/json,{"version":8,"sources":{},"layers":[]}';
const LOCAL_ONLY =
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1';

const SETUP = /setup\/.+\.spec\.ts/;
const NEEDS_WEBGL = /tests\/(map|recap)\/.+\.spec\.ts/;

/*
 * CI has no GPU, and drawing the map in software takes several seconds of CPU
 * time on every visit. The other tests run without WebGL, where AirTrail shows
 * a message in place of the map and everything around it works the same.
 */
const withoutWebGL = {
  ...devices['Desktop Chrome'],
  launchOptions: { args: [LOCAL_ONLY, '--disable-3d-apis'] },
};
const withWebGL = {
  ...devices['Desktop Chrome'],
  launchOptions: { args: [LOCAL_ONLY] },
};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  // The retry records a trace. A test that needs it still fails the run, so
  // flaky tests are fixed rather than hidden.
  retries: isCI ? 1 : 0,
  failOnFlakyTests: isCI,
  workers: isCI ? '100%' : undefined,
  reporter: isCI ? [['list'], ['github']] : [['list'], ['html']],
  timeout: 30_000,
  expect: { timeout: 10_000, toPass: { timeout: 10_000 } },
  use: {
    baseURL: 'http://localhost:3000',
    trace: isCI ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
    timezoneId: 'UTC',
    // Every test has a fresh browser profile, where the service worker would
    // download the whole app again.
    serviceWorkers: 'block',
    contextOptions: { reducedMotion: 'reduce' },
  },

  webServer: [
    {
      command: 'bun tests/e2e/oauth/fake-oidc-server.ts',
      url: 'http://127.0.0.1:3001/.well-known/openid-configuration',
      reuseExistingServer: !isCI,
    },
    {
      command: 'node build',
      url: 'http://localhost:3000/api/ping',
      reuseExistingServer: !isCI,
      timeout: 120_000,
      stdout: 'pipe',
      env: {
        PORT: '3000',
        ORIGIN: 'http://localhost:3000',
        // Every test signs in from the same address.
        DISABLE_RATE_LIMITS: 'true',
        MAP_LIGHT_STYLE_URL: BLANK_MAP_STYLE,
        MAP_DARK_STYLE_URL: BLANK_MAP_STYLE,
        OAUTH_ENABLED: 'true',
        OAUTH_ALLOW_INSECURE_HTTP: 'true',
        OAUTH_ISSUER_URL:
          'http://127.0.0.1:3001/.well-known/openid-configuration',
        OAUTH_CLIENT_ID: 'airtrail-e2e',
        OAUTH_CLIENT_SECRET: 'airtrail-e2e',
        OAUTH_TOKEN_ENDPOINT_AUTH_METHOD: 'client_secret_basic',
        OAUTH_PROMPT: 'select_account',
        OAUTH_ROLE_MAPPING_MODE: 'on_create',
        OAUTH_ROLE_CLAIM: 'groups',
        OAUTH_ROLE_MAPPINGS: 'airtrail-e2e-admins=Administrator',
      },
    },
  ],

  projects: [
    { name: 'setup', testMatch: SETUP, use: withoutWebGL },
    {
      name: 'webgl',
      testMatch: NEEDS_WEBGL,
      use: withWebGL,
      dependencies: ['setup'],
    },
    {
      name: 'chromium',
      testIgnore: [SETUP, NEEDS_WEBGL],
      use: withoutWebGL,
      dependencies: ['setup'],
    },
  ],
});
