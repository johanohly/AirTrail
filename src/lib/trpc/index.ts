import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCSvelte } from 'trpc-svelte-query';

import { transformer } from './transformer';

import type { AppRouter } from '#lib/server/routes/_app.ts';

export const trpc = createTRPCSvelte<AppRouter>({
  links: [
    httpBatchLink({
      url: '/api/trpc',
      transformer,
    }),
  ],
  queryClientConfig: {
    defaultOptions: {
      queries: {
        // Without this, data the server sent with the page was stale on
        // arrival, so every query refetched on mount and again on each window
        // focus, downloading all flights and tracks a second time. Saves still
        // show at once: they invalidate the queries they change.
        staleTime: 5 * 60 * 1000,
      },
    },
  },
});

export const api = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: '/api/trpc',
      transformer,
    }),
  ],
});
