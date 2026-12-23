import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import { findAirportsPrimitive } from '#lib/db/queries.ts';
import type { Airport, CreateAirport } from '#lib/db/types.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { airportSchema } from '#lib/zod/airport.ts';

export const getAirport = async (input: number): Promise<Airport | null> => {
  return (
    (await db
      .selectFrom('airport')
      .selectAll()
      .where('id', 'ilike', input)
      .executeTakeFirst()) ?? null
  );
};

export const getAirportByIcao = async (
  input: string,
): Promise<Airport | null> => {
  return (
    (await db
      .selectFrom('airport')
      .selectAll()
      .where('icao', 'ilike', input)
      .executeTakeFirst()) ?? null
  );
};

export const getAirportByIata = async (
  input: string,
): Promise<Airport | null> => {
  return (
    (await db
      .selectFrom('airport')
      .selectAll()
      .where('iata', 'ilike', input)
      .executeTakeFirst()) ?? null
  );
};

export const findAirports = async (input: string): Promise<Airport[]> => {
  return await findAirportsPrimitive(db, input);
};

export const createAirport = async (data: CreateAirport) => {
  await db.insertInto('airport').values(data).execute();
};

export const updateAirport = async (data: Airport) => {
  const result = await db
    .updateTable('airport')
    .set(data)
    .where('id', '=', data.id)
    .where('custom', '=', true)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
};

export const validateAndSaveAirport = async (
  data: z.infer<typeof airportSchema>,
): Promise<ErrorActionResult> => {
  const pathError = (path: string, message: string) => {
    return { success: false, type: 'path', path, message } as const;
  };

  const { id, ...fields } = data;
  const airport = {
    ...fields,
    iata: data.iata || null,
    municipality: data.municipality || null,
    custom: true,
  };

  const conflict = await db
    .selectFrom('airport')
    .select('id')
    .where('icao', '=', airport.icao)
    .where('id', '!=', id ?? -1)
    .executeTakeFirst();
  if (conflict) {
    return pathError('icao', 'Code already used');
  }

  if (id) {
    const updated = await updateAirport({ ...airport, id }).catch(() => false);
    if (!updated) {
      return {
        success: false,
        type: 'error',
        message: 'Failed to update airport',
      };
    }

    return {
      success: true,
      message: 'Airport updated',
    };
  } else {
    try {
      await createAirport(airport);
    } catch {
      return {
        success: false,
        type: 'error',
        message: 'Failed to create airport',
      };
    }

    return {
      success: true,
      message: 'Airport created',
    };
  }
};
