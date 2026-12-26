import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shareInputSchema } from '#lib/api/v1/schemas.ts';
import type { ApiPrincipal } from '../principal';

const mocks = vi.hoisted(() => ({ stored: {} as Record<string, unknown> }));

/* One stored share. Like Kysely, an update skips undefined and writes null. */
vi.mock('#lib/db/index.ts', () => {
  const find = (exceptId = false) => {
    const query = {
      select: () => query,
      selectAll: () => query,
      where: (_column: string, operator: string) =>
        operator === '!=' ? find(true) : query,
      forUpdate: () => query,
      executeTakeFirst: async () => (exceptId ? undefined : mocks.stored),
    };
    return query;
  };
  const query = {
    set: (values: Record<string, unknown>) => {
      if (Object.values(values).every((value) => value === undefined))
        throw new Error('syntax error: nothing to set');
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

/*
 * `stored` differs from what a new share gets, so that a reset shows. Sending
 * one field changes that field, and what `also` says follows from it.
 */
const fields: Record<
  keyof typeof shareInputSchema.shape,
  { stored: unknown; sent: unknown; also?: object }
> = {
  slug: { stored: 'trip', sent: 'summer' },
  expiresAt: { stored: new Date('2027-01-01T00:00:00Z'), sent: null },
  showMap: { stored: true, sent: false, also: { showTracks: false } },
  showStats: { stored: true, sent: false },
  showFlightList: { stored: true, sent: false },
  flightSelection: {
    stored: 'custom',
    sent: 'past',
    also: { dateFrom: null, dateTo: null },
  },
  dateFrom: { stored: '2026-06-01', sent: '2026-06-10' },
  dateTo: { stored: '2026-06-30', sent: '2026-06-20' },
  showFlightNumbers: { stored: false, sent: true },
  showAirlines: { stored: false, sent: true },
  showAircraft: { stored: true, sent: false },
  showTimes: { stored: true, sent: false },
  showTracks: { stored: true, sent: false },
  showDates: { stored: true, sent: false, also: { showTimes: false } },
  showSeat: { stored: true, sent: false },
};

describe('the fields an update leaves out', () => {
  const stored = Object.fromEntries(
    Object.entries(fields).map(([field, value]) => [field, value.stored]),
  );
  beforeEach(() => {
    mocks.stored = { id: 1, ...stored };
  });

  it('have no default in the schema, which would reset them', () => {
    expect(shareInputSchema.parse({})).toEqual({});
    expect(Object.keys(fields).sort()).toEqual(
      Object.keys(shareInputSchema.shape).sort(),
    );
  });

  it.each(Object.entries(fields))(
    'stay the same when only %s is sent',
    async (field, { sent, also }) => {
      expect(await update({ [field]: sent })).toMatchObject({
        ...stored,
        [field]: sent,
        ...also,
      });
    },
  );

  it.each([{}, { slug: null }])('stay the same for %j', async (body) => {
    expect(await update(body)).toMatchObject(stored);
  });

  // The map and dates are on for a new share, so a reset would show here.
  it.each([
    ['showMap', 'showTracks'],
    ['showDates', 'showTimes'],
  ])('keep %s off, and %s off when it is on again', async (parent, child) => {
    await update({ [parent]: false });
    expect(await update({ showStats: false })).toMatchObject({
      [parent]: false,
      [child]: false,
    });
    expect(await update({ [parent]: true })).toMatchObject({
      [parent]: true,
      [child]: false,
    });
  });
});

describe('updating the flights a share includes', () => {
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
