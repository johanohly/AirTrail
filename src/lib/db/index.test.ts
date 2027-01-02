import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({
  DB_URL: 'postgres://airtrail@localhost/airtrail',
}));

const { pool } = await import('./index');

afterEach(() => vi.restoreAllMocks());

describe('database pool', () => {
  it('survives losing an idle connection', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error(
      'terminating connection due to administrator command',
    );

    // Without a listener, emitting an error throws and ends the process.
    expect(() => pool.emit('error', error, {} as never)).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.any(String), error.message);
  });
});
