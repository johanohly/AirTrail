/// <reference types="vitest/config" />
import { preprocessMeltUI, sequence } from '@melt-ui/pp';
import { o7Icon } from '@o7/icon/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa';

const recapAssets = new Set<string>();

const pwaOptions = {
  // SvelteKit builds client asset URLs relatively. Keep the service worker at
  // the application root so registration also works from nested routes.
  base: '/',
  scope: '/',
  // SvelteKit 3 sets the client output directory per Vite environment, so the
  // plugin would fall back to `dist` and the adapter would never copy `sw.js`.
  outDir: '.svelte-kit/output/client',
  // SvelteKit doesn't run vite-plugin-pwa's HTML injection, so the service
  // worker is registered manually in src/routes/+layout.svelte.
  injectRegister: null,
  workbox: {
    manifestTransforms: [
      (entries) => ({
        manifest: entries.filter(({ url }) => !recapAssets.has(url)),
        warnings: [],
      }),
    ],
    maximumFileSizeToCacheInBytes: 3000000,
    // SvelteKit doesn't serve the separate workbox-*.js runtime chunk (it
    // 404s), which silently leaves the service worker inert. Inline it instead.
    inlineWorkboxRuntime: true,
    // adapter-node has no index.html, so the default `navigateFallback:
    // 'index.html'` makes Workbox throw and disables every route below.
    // Navigations are served by the Node server, not the service worker.
    navigateFallback: null,
    // Cache map tiles/styles as the user browses, so repeat views load from
    // cache instead of re-fetching them from external providers.
    runtimeCaching: [
      {
        // CARTO vector basemap resources. Keys are part of the request URL, so
        // rotating a key naturally creates a fresh cache entry.
        urlPattern: /^https:\/\/[^/]*\.?cartocdn\.com\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'carto-basemap-v2',
          expiration: {
            maxEntries: 3000,
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // OpenFreeMap styles, sprites, glyphs, and vector tiles.
        urlPattern: /^https:\/\/[^/]*\.?openfreemap\.org\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'openfreemap-basemap',
          expiration: {
            maxEntries: 3000,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // Protomaps hosted tiles and the official glyph/sprite assets. Direct
        // PMTiles range requests intentionally rely on the archive host cache.
        urlPattern:
          /^https:\/\/(api\.protomaps\.com|protomaps\.github\.io)\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'protomaps-basemap',
          expiration: {
            maxEntries: 3000,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // ArcGIS World Imagery tiles (satellite basemap).
        urlPattern: /^https:\/\/services\.arcgisonline\.com\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'arcgis-satellite',
          expiration: {
            maxEntries: 2000,
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        // OpenAIP overlay vector tiles (airspaces, airports, navaids,
        // reporting points) proxied same-origin. Reuse tiles for 30 days to
        // avoid spending OpenAIP quota on repeat views.
        // Must come before the generic /api/map-styles/ rule below (first match
        // wins).
        urlPattern: /\/api\/map-styles\/openaip\/tiles\//,
        handler: 'CacheFirst',
        options: {
          cacheName: 'openaip-tiles',
          expiration: {
            maxEntries: 3000,
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
          },
          cacheableResponse: { statuses: [0, 200, 204] },
          // The proxy sets `Vary: cookie, authorization` for auth
          // correctness, but a tile is identical for every user, so
          // ignore Vary to guarantee cache hits across cookie changes.
          matchOptions: { ignoreVary: true },
        },
      },
      {
        // Same-origin map-style route (map-style JSON).
        urlPattern: /\/api\/map-styles\//,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'map-styles',
          expiration: {
            maxEntries: 500,
            maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
          },
          cacheableResponse: { statuses: [0, 200] },
          // Workbox ignores Cache-Control, and the fallback style sent while
          // the provider is down must not replace the good one.
          plugins: [
            {
              cacheWillUpdate: async ({ response }) =>
                response.headers.get('cache-control')?.includes('no-store')
                  ? null
                  : response,
            },
          ],
        },
      },
    ],
  },
  registerType: 'autoUpdate',
  includeAssets: [
    'favicon.png',
    'favicon.svg',
    'apple-touch-icon.png',
    'icon-192.png',
    'icon-512.png',
    'icon-512-maskable.png',
    'countries-bounds.json',
  ],
  manifest: {
    id: '/',
    name: 'AirTrail',
    short_name: 'AirTrail',
    description: 'A modern, open-source personal flight tracking system',
    lang: 'en',
    categories: ['travel', 'navigation', 'utilities'],
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#000000',
    theme_color: '#000000',
    icons: [
      {
        src: '/favicon.png',
        sizes: '96x96',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  devOptions: {
    enabled: true,
    // The dev worker only exercises runtime caching; Vite serves application
    // modules directly, so an empty precache is expected.
    suppressWarnings: true,
  },
} satisfies Partial<VitePWAOptions>;

const meltUI = preprocessMeltUI();

export default defineConfig({
  resolve: {
    dedupe: ['@internationalized/date', 'maplibre-gl'],
  },
  test: {
    // Hundreds of files behind one entry point, which every test file would
    // load one by one.
    deps: { optimizer: { ssr: { enabled: true, include: ['date-fns'] } } },
  },
  plugins: [
    o7Icon(),
    tailwindcss(),
    sveltekit({
      preprocess: sequence([
        vitePreprocess(),
        {
          ...meltUI,
          // Without a svelte.config.js, Melt UI's preprocessor logs a failed
          // config lookup for every file, so it only gets files that use it.
          markup: (input) =>
            input.content.includes('use:melt')
              ? meltUI.markup?.(input)
              : undefined,
        },
      ]),
      compilerOptions: {
        // The vendored bits-ui source stays identical to upstream, so its
        // warnings are upstream's to fix.
        warningFilter: (warning) =>
          !/(^|[\\/])src[\\/]lib[\\/]primitives[\\/]/.test(
            warning.filename ?? '',
          ),
      },
      // Compressing the assets takes nearly as long as the rest of the build,
      // so CI skips it for the build it only tests.
      adapter: adapter({ precompress: process.env.PRECOMPRESS !== 'false' }),
      // `'*'` turns off SvelteKit's origin check, which is reimplemented in
      // src/hooks.server.ts so the OAuth token/revoke endpoints can accept
      // form-encoded POSTs from non-browser clients, which send no Origin
      // header (RFC 6749 §3.2, §4.1.3).
      csrf: { trustedOrigins: ['*'] },
      version: { name: process.env.npm_package_version },
    }),
    {
      // Workbox would otherwise fetch every recap chunk on the first visit
      // to the home map, even for people who never open their recap.
      name: 'recap-on-demand',
      generateBundle(_, bundle) {
        // The layout and the home map also use the stamp state. Keep shared
        // dependencies offline even when Vite combines them into one chunk.
        const shared = new Set<string>();
        const collect = (file: string, assets: Set<string>) => {
          const chunk = bundle[file];
          if (chunk?.type !== 'chunk' || assets.has(file)) return;
          assets.add(file);
          for (const css of chunk.viteMetadata?.importedCss ?? [])
            assets.add(css);
          for (const dependency of chunk.imports) collect(dependency, assets);
        };
        for (const chunk of Object.values(bundle)) {
          if (
            chunk.type !== 'chunk' ||
            (!chunk.isEntry && !chunk.isDynamicEntry)
          )
            continue;
          const recap =
            chunk.facadeModuleId?.includes('/src/lib/components/recap/') ||
            chunk.moduleIds.some((id) => id.includes('/src/routes/recap/'));
          collect(chunk.fileName, recap ? recapAssets : shared);
        }
        for (const file of shared) recapAssets.delete(file);
      },
    },
    VitePWA(pwaOptions),
  ],
});
