import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isPublicDemo: vi.fn(() => false),
  getFlightRoute: vi.fn(),
  getAircraftFromReg: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: mocks.isPublicDemo,
}));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: async () => ({ integrations: { aeroDataBoxKey: 'key' } }) },
}));
vi.mock('#lib/server/utils/flight-lookup/aerodatabox.ts', () => ({
  getFlightRoute: mocks.getFlightRoute,
  getAircraftFromReg: mocks.getAircraftFromReg,
}));

const { flightRouter } = await import('./flight');

const caller = flightRouter.createCaller({
  session: {},
  user: { id: 'me' },
  authorization: {},
} as never);

beforeEach(() => {
  mocks.isPublicDemo.mockReset().mockReturnValue(false);
  mocks.getFlightRoute.mockReset().mockResolvedValue([]);
  mocks.getAircraftFromReg.mockReset().mockResolvedValue(null);
});

describe('flight lookups in the public demo', () => {
  beforeEach(() => {
    mocks.isPublicDemo.mockReturnValue(true);
  });

  it('does not look up a flight number', async () => {
    expect(await caller.lookup({ flightNumber: 'SK1' })).toEqual([]);
    expect(mocks.getFlightRoute).not.toHaveBeenCalled();
  });

  it('does not look up an aircraft registration', async () => {
    expect(await caller.lookupAircraftByReg('OY-KBO')).toBeNull();
    expect(mocks.getAircraftFromReg).not.toHaveBeenCalled();
  });
});

describe('flight lookups outside the demo', () => {
  it('looks up a flight number', async () => {
    await caller.lookup({ flightNumber: 'SK1' });
    expect(mocks.getFlightRoute).toHaveBeenCalledOnce();
  });

  it('looks up an aircraft registration', async () => {
    await caller.lookupAircraftByReg('OY-KBO');
    expect(mocks.getAircraftFromReg).toHaveBeenCalledWith('OY-KBO');
  });
});
