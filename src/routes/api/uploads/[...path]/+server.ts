import * as fs from 'node:fs';
import * as path from 'node:path';

import type { RequestHandler } from './$types';

import { uploadManager } from '#lib/server/utils/uploads.ts';

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

export const GET: RequestHandler = async ({ params }) => {
  const relativePath = params.path;

  if (!relativePath || !uploadManager.uploadLocation) {
    return new Response('Not found', { status: 404 });
  }

  const fullPath = uploadManager.getFilePath(relativePath);
  if (!fullPath) {
    return new Response('Forbidden', { status: 403 });
  }

  if (!fs.existsSync(fullPath)) {
    return new Response('Not found', { status: 404 });
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  const fileBuffer = fs.readFileSync(fullPath);

  return new Response(fileBuffer, {
    headers: {
      'Content-Type': contentType,
      // Short-lived: a replaced file keeps its path, and a cached copy keeps
      // whatever headers it was first served with.
      'Cache-Control': 'public, max-age=86400',
      // Airline icons may be SVGs with scripts in them. `<img>` never runs
      // those, but opening the URL directly would, on the app's origin.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
};
