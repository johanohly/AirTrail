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
        // Data sent with the page stays fresh, so it isn't fetched again on
        // mount or window focus. Mutations invalidate the queries they change.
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
