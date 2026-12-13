import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isPublicDemo: vi.fn(() => false),
  getParsedMetar: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => {
  const query: Record<string, unknown> = {};
  for (const method of ['selectFrom', 'select', 'where', 'limit']) {
    query[method] = () => query;
  }
  query.executeTakeFirst = async () => ({ id: 1 });
  return { db: query };
});
vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: mocks.isPublicDemo,
}));
vi.mock('#lib/server/utils/metar.ts', () => ({
  getParsedMetar: mocks.getParsedMetar,
}));

const { weatherRouter } = await import('./weather');

const caller = weatherRouter.createCaller({
  session: {},
  user: { id: 'me' },
  authorization: {},
} as never);

beforeEach(() => {
  mocks.isPublicDemo.mockReset().mockReturnValue(false);
  mocks.getParsedMetar.mockReset().mockResolvedValue({ raw: 'EKCH' });
});

describe('weather.getMetar', () => {
  it('fetches METAR for an airport on one of your flights', async () => {
    expect(await caller.getMetar('EKCH')).toEqual({ raw: 'EKCH' });
  });

  it('makes no outbound request in the public demo', async () => {
    mocks.isPublicDemo.mockReturnValue(true);

    expect(await caller.getMetar('EKCH')).toBeNull();
    expect(mocks.getParsedMetar).not.toHaveBeenCalled();
  });
});
