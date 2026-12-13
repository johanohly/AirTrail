import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

import { version } from '$app/env';
import { createApiDiscovery } from '#lib/api/v1/discovery.ts';

export const GET: RequestHandler = async () =>
  json(createApiDiscovery(version), {
    headers: { 'Cache-Control': 'public, max-age=60' },
  });
