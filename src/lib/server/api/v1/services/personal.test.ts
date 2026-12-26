import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shareInputSchema } from '#lib/api/v1/schemas.ts';
import type { ApiPrincipal } from '../principal';

const mocks = vi.hoisted(() => ({ stored: {} as Record<string, unknown> }));

/* One stored share. Like Kysely, an update skips undefined and writes null. */
vi.mock('#lib/db/index.ts', () => {
  const find = (exceptId = false) => {
    const query = {
      select: () => query,
      where: (_column: string, operator: string) =>
        operator === '!=' ? find(true) : query,
      forUpdate: () => query,
      executeTakeFirst: async () => (exceptId ? undefined : mocks.stored),
    };
    return query;
  };
  const query = {
    set: (values: Record<string, unknown>) => {
      for (const [column, value] of Object.entries(values))
        if (value !== undefined) mocks.stored[column] = value;
      return query;
    },
    where: () => query,
    returningAll: () => query,
    executeTakeFirst: async () => mocks.stored,
  };
  const trx = { selectFrom: () => find(), updateTable: () => query };
  const transaction = () => ({
    execute: (run: (connection: typeof trx) => unknown) => run(trx),
  });
  return { db: { transaction } };
});

const { updateShare } = await import('./personal');

const principal = { user: { id: 'me' } } as unknown as ApiPrincipal;
const update = (body: object) =>
  updateShare(principal, 1, shareInputSchema.parse(body));

const june = {
  flightSelection: 'custom',
  dateFrom: '2026-06-01',
  dateTo: '2026-06-30',
};
const all = { flightSelection: 'all', dateFrom: null, dateTo: null };
const past = { ...all, flightSelection: 'past' };
const upcoming = { ...all, flightSelection: 'upcoming' };
const openRange = { ...all, flightSelection: 'custom' };

beforeEach(() => {
  mocks.stored = { id: 1, slug: 'trip', showMap: true, ...june };
});

describe('updating a share through the API', () => {
  it.each([{}, { slug: null }])('keeps the link for %j', async (body) => {
    expect((await update(body)).slug).toBe('trip');
  });

  it('changes the link when a slug is given', async () => {
    expect((await update({ slug: 'summer' })).slug).toBe('summer');
  });

  it.each([
    [{ showStats: true }, june],
    [{ flightSelection: 'custom' }, june],
    [{ dateFrom: '2026-06-10' }, { ...june, dateFrom: '2026-06-10' }],
    [{ dateTo: '2026-06-20' }, { ...june, dateTo: '2026-06-20' }],
    [{ dateFrom: null }, { ...june, dateFrom: null }],
    [{ flightSelection: 'all' }, all],
    [{ flightSelection: 'past' }, past],
    [{ flightSelection: 'upcoming' }, upcoming],
  ])('applies %j to a custom range', async (body, expected) => {
    expect(await update(body)).toMatchObject(expected);
  });

  it.each([all, past, upcoming, openRange])(
    'keeps showing the same flights for %j',
    async (stored) => {
      Object.assign(mocks.stored, stored);
      expect(await update({ showStats: true })).toMatchObject(stored);
    },
  );

  it('turns a share without a range into one when a date is sent', async () => {
    Object.assign(mocks.stored, past);
    expect(await update({ dateFrom: '2026-06-01' })).toMatchObject({
      ...june,
      dateTo: null,
    });
  });

  it.each([
    [june, { dateFrom: null, dateTo: null }],
    [june, openRange],
    [past, { flightSelection: 'custom' }],
    [past, openRange],
    [upcoming, openRange],
    [{ ...june, dateTo: null }, { dateFrom: null }],
  ])('refuses to open %j to every flight for %j', async (stored, body) => {
    Object.assign(mocks.stored, stored);
    await expect(update(body)).rejects.toMatchObject({
      code: 'validation_failed',
    });
    expect(mocks.stored).toMatchObject(stored);
  });

  it('refuses a date that ends the range before it starts', async () => {
    await expect(update({ dateFrom: '2026-07-01' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    expect(mocks.stored).toMatchObject(june);
  });
});
