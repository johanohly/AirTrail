import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/db/index.ts', () => ({ db: {}, pool: { query: vi.fn() } }));

import { sqlRouter } from './sql';

describe('sqlRouter', () => {
  // tRPC serves queries over GET, and a cross-site link carries the SameSite=Lax
  // session cookie. A mutation only accepts a JSON POST, which a cross-site page
  // cannot send without a CORS preflight that `/api/trpc` never approves.
  it('only runs SQL through a mutation', () => {
    expect(sqlRouter._def.procedures.execute._def.type).toBe('mutation');
  });
});
