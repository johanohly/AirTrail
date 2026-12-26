import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flightInputSchema } from '#lib/api/v1/schemas.ts';
import type { ApiPrincipal } from '../principal';

const mocks = vi.hoisted(() => ({
  saveFlightAggregate: vi.fn(),
  airports: {
    1: { id: 1, tz: 'Europe/Copenhagen', lat: 55.6179, lon: 12.656 },
    2: { id: 2, tz: 'Europe/London', lat: 51.4706, lon: -0.4619 },
  } as Record<number, object>,
}));

vi.mock('#lib/db/index.ts', () => ({
  db: {
    selectFrom: () => ({
      selectAll: () => ({
        where: (_column: string, _operator: string, id: number) => ({
          executeTakeFirst: async () => mocks.airports[id],
        }),
      }),
    }),
  },
}));

vi.mock('#lib/server/flight/save-flight.ts', () => ({
  saveFlightAggregate: mocks.saveFlightAggregate,
}));

vi.mock('#lib/server/flight/flight-queries.ts', () => ({
  getFlight: async () => null,
  listFlightsInScope: async () => [],
}));

const { createFlight, updateFlight } = await import('./flights');

const principal = {
  user: { id: 'me' },
  authorization: { userId: 'me', isOwner: true, permissions: new Set() },
} as unknown as ApiPrincipal;

const body = (fields: object = {}) =>
  flightInputSchema.parse({
    date: '2026-01-01',
    fromId: 1,
    toId: 2,
    passengers: [{ userId: 'me' }],
    ...fields,
  });
const times = {
  departure: '2026-01-01T07:00:00Z',
  arrival: '2026-01-01T10:00:00+01:00',
};
const saved = () => {
  const { values, durationEstimated } =
    mocks.saveFlightAggregate.mock.calls[0]![1];
  return { duration: values.duration, durationEstimated };
};

beforeEach(() => {
  mocks.saveFlightAggregate.mockReset().mockResolvedValue(1);
});

describe('the duration of a flight written through the API', () => {
  it('is the time between departure and arrival', async () => {
    await createFlight(principal, body(times));
    expect(saved()).toEqual({ duration: 7200, durationEstimated: false });
  });

  it('is estimated from the distance without both times', async () => {
    await createFlight(principal, body({ departure: times.departure }));
    const { duration, durationEstimated } = saved();
    expect(duration).toBeGreaterThan(5400);
    expect(duration).toBeLessThan(7200);
    expect(durationEstimated).toBe(true);
  });

  it('is the one in the request when there is one', async () => {
    await createFlight(principal, body({ ...times, duration: 0 }));
    expect(saved()).toEqual({ duration: 0, durationEstimated: false });
  });

  it('is not replaced by a stored one when the request has one', async () => {
    // Reading the updated flight back fails on the stub; only the write matters.
    await updateFlight(principal, 1, body({ duration: 5000 })).catch(() => {});
    expect(saved()).toEqual({ duration: 5000, durationEstimated: false });
  });

  it('must fit its column', async () => {
    await expect(
      createFlight(
        principal,
        body({ ...times, arrival: '2206-01-01T09:00:00Z' }),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(mocks.saveFlightAggregate).not.toHaveBeenCalled();
  });
});
