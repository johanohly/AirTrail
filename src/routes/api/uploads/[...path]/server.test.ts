import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { env } = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
}));

vi.mock('$app/env/private', () => ({
  get UPLOAD_LOCATION() {
    return env.UPLOAD_LOCATION;
  },
}));

import { uploadManager } from '#lib/server/utils/uploads.ts';

const { GET } = await import('./+server');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airtrail-uploads-route-'));
const root = path.join(tmp, 'uploads');

const get = (relativePath: string) =>
  GET({ params: { path: relativePath } } as Parameters<typeof GET>[0]);

describe('GET /api/uploads/[...path]', () => {
  beforeAll(async () => {
    fs.mkdirSync(path.join(root, 'airlines'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'uploads-other'));
    fs.writeFileSync(
      path.join(root, 'airlines/1.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    fs.writeFileSync(path.join(tmp, 'uploads-other/secret.svg'), '<svg/>');
    env.UPLOAD_LOCATION = root;
    await uploadManager.init();
  });

  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('serves SVG icons with a sandboxing CSP and nosniff', async () => {
    const response = await get('airlines/1.svg');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const csp = response.headers.get('Content-Security-Policy');
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain('sandbox');
  });

  it('refuses a sibling directory that shares the root as a prefix', async () => {
    const response = await get('../uploads-other/secret.svg');
    expect(response.status).toBe(403);
  });
});
