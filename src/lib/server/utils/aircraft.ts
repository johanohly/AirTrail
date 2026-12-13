import { z } from 'zod';
import { sql } from 'kysely';

import { db } from '#lib/db/index.ts';
import type { Aircraft } from '#lib/db/types.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { aircraftSchema } from '#lib/zod/aircraft.ts';

export const getAircraft = async (id: number): Promise<Aircraft | null> => {
  return (
    (await db
      .selectFrom('aircraft')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()) ?? null
  );
};

export const getAircraftByIcao = async (
  input: string,
): Promise<Aircraft | null> => {
  return (
    (await db
      .selectFrom('aircraft')
      .selectAll()
      .where('icao', 'ilike', input)
      .executeTakeFirst()) ?? null
  );
};

export const getAircraftByName = async (
  input: string,
): Promise<Aircraft | null> => {
  return (
    (await db
      .selectFrom('aircraft')
      .selectAll()
      .where('name', 'ilike', input)
      .executeTakeFirst()) ?? null
  );
};

/*
 * AeroDataBox names models slightly differently ("Airbus A320 NEO" for
 * "Airbus A320neo"), so names are compared on letters and digits only.
 */
export const getAircraftByLooseName = async (
  input: string,
): Promise<Aircraft | null> => {
  const normalized = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normalized) return null;

  return (
    (await db
      .selectFrom('aircraft')
      .selectAll()
      .where(
        sql<string>`regexp_replace(lower(name), '[^a-z0-9]', '', 'g')`,
        '=',
        normalized,
      )
      .orderBy('id')
      .executeTakeFirst()) ?? null
  );
};

export const findAircraft = async (
  input: string,
): Promise<Aircraft[] | null> => {
  const pattern = `%${input}%`;

  return await db
    .selectFrom('aircraft')
    .selectAll()
    .where((eb) =>
      eb.or([eb('name', 'ilike', pattern), eb('icao', 'ilike', input)]),
    )
    .select(
      sql`CASE
            WHEN "icao" ILIKE ${input} THEN 1
            WHEN "name" ILIKE ${pattern} THEN 2
            ELSE 3
          END`.as('match_rank'),
    )
    .orderBy('match_rank', 'asc')
    .orderBy('name')
    .limit(10)
    .execute();
};

export const createAircraft = async (data: Omit<Aircraft, 'id'>) => {
  await db.insertInto('aircraft').values(data).execute();
};

export const updateAircraft = async (data: Aircraft) => {
  await db
    .updateTable('aircraft')
    .set(data)
    .where('id', '=', data.id)
    .execute();
};

export const validateAndSaveAircraft = async (
  aircraft: z.infer<typeof aircraftSchema>,
): Promise<ErrorActionResult> => {
  const existingAircraft = aircraft.id ? await getAircraft(aircraft.id) : null;

  if (existingAircraft) {
    try {
      await updateAircraft({
        ...existingAircraft,
        ...aircraft,
        id: existingAircraft.id,
        sourceId: existingAircraft.sourceId,
      });
    } catch (_) {
      return {
        success: false,
        type: 'error',
        message: 'Failed to update aircraft',
      };
    }

    return {
      success: true,
      message: 'Aircraft updated',
    };
  } else {
    try {
      await createAircraft({
        name: aircraft.name,
        icao: aircraft.icao,
        sourceId: null,
      });
    } catch (_) {
      return {
        success: false,
        type: 'error',
        message: 'Failed to create aircraft',
      };
    }

    return {
      success: true,
      message: 'Aircraft created',
    };
  }
};
