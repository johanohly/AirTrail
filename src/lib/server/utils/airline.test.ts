import { beforeEach, describe, expect, it, vi } from 'vitest';

const { inserted } = vi.hoisted(() => ({
  inserted: [] as Record<string, unknown>[],
}));

vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/db', () => ({
  db: {
    insertInto: () => ({
      values: (data: Record<string, unknown>) => {
        inserted.push(data);
        return {
          returning: () => ({
            executeTakeFirstOrThrow: async () => ({ id: 7 }),
          }),
        };
      },
    }),
  },
}));

import { validateAndSaveAirline } from './airline';

describe('validateAndSaveAirline', () => {
  beforeEach(() => {
    inserted.length = 0;
  });

  it('ignores a client-supplied icon path when creating an airline', async () => {
    const result = await validateAndSaveAirline({
      id: null,
      name: 'Evil Air',
      icao: null,
      iata: null,
      iconPath: '../../.env',
    });

    expect(result).toMatchObject({ success: true, id: 7 });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.iconPath).toBeNull();
  });
});
