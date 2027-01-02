import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  existing: undefined as { id: number; custom: boolean } | undefined,
  inserted: [] as unknown[],
  updated: [] as unknown[],
}));

const chain = (result: () => unknown) => {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'selectAll', 'where'])
    builder[method] = () => builder;
  builder.execute = async () => [result()];
  builder.executeTakeFirst = async () => result();
  return builder;
};

vi.mock('#lib/db/index.ts', () => ({
  db: {
    selectFrom: () => chain(() => mocks.existing),
    insertInto: () => ({
      values: (data: unknown) => chain(() => mocks.inserted.push(data)),
    }),
    updateTable: () => ({
      set: (data: unknown) =>
        chain(() => {
          mocks.updated.push(data);
          return { numUpdatedRows: 1n };
        }),
    }),
  },
}));

import { validateAndSaveAirport } from './airport';

const airport = {
  id: null,
  icao: 'QQQB',
  type: 'small_airport' as const,
  name: 'Bush strip',
  municipality: '',
  lat: 10,
  lon: 20,
  continent: 'AF' as const,
  country: 'TD',
  iata: '',
  tz: 'Africa/Ndjamena',
};

describe('validateAndSaveAirport', () => {
  beforeEach(() => {
    mocks.existing = undefined;
    mocks.inserted.length = 0;
    mocks.updated.length = 0;
  });

  it('updates the edited airport when its code changes', async () => {
    const result = await validateAndSaveAirport({ ...airport, id: 12 });

    expect(result).toMatchObject({ success: true });
    expect(mocks.inserted).toEqual([]);
    expect(mocks.updated).toMatchObject([{ id: 12, icao: 'QQQB' }]);
  });

  it('refuses a code another custom airport uses', async () => {
    mocks.existing = { id: 11, custom: true };
    const result = await validateAndSaveAirport(airport);

    expect(result).toMatchObject({ success: false, path: 'icao' });
    expect(mocks.updated).toEqual([]);
  });
});
