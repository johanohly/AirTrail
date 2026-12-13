import type { RequestHandler } from './$types';
import { protectedResourceMetadata } from '#lib/server/oauth/http.ts';

export const GET: RequestHandler = ({ url }) =>
  protectedResourceMetadata(url.origin, 'apiV1');
