import { findAll } from '../csv/find-references';
import { findMapped } from '../flight-collector';
import type { ImportMappings } from '../model';

import { referenceOf } from './field-types';

import type { FieldType } from '#lib/utils/custom-fields.ts';
import {
  getAircraftByIcao,
  getAircraftByName,
} from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIcao,
  getAirlineByName,
} from '#lib/utils/data/airlines.ts';
import { getAirportByIcao } from '#lib/utils/data/airports/cache.ts';

type Entity = { id: number; name: string };
type Find = (code: string) => Promise<Entity | null>;

const nothing: Find = async () => null;
/** An airline or aircraft can have no code, so those are also known by name. */
const KINDS: Partial<
  Record<
    FieldType,
    { mapping: keyof ImportMappings; byCode: Find; byName: Find }
  >
> = {
  airport: { mapping: 'airports', byCode: getAirportByIcao, byName: nothing },
  airline: {
    mapping: 'airlines',
    byCode: getAirlineByIcao,
    byName: getAirlineByName,
  },
  aircraft: {
    mapping: 'aircraft',
    byCode: getAircraftByIcao,
    byName: getAircraftByName,
  },
};

const keyOf = (type: FieldType, value: unknown) =>
  JSON.stringify([type, referenceOf(value)]);

/*
 * Finds the airports, airlines and aircraft in values here, by the same codes
 * as those of the flights. What the user chose for an unknown code of a flight
 * counts for the same code in a value.
 */
export const findEntities = async (
  values: readonly { type: FieldType; value: unknown }[],
  mappings: Partial<ImportMappings>,
) => {
  const wanted = new Map(
    values.map(({ type, value }) => [keyOf(type, value), { type, value }]),
  );
  const found = await findAll(
    wanted.keys(),
    async (key): Promise<Entity | null> => {
      const { type, value } = wanted.get(key)!;
      const kind = KINDS[type];
      const reference = referenceOf(value);
      if (!kind || !reference) return null;
      return await findMapped<Entity>(
        mappings[kind.mapping],
        reference.code,
        reference.isCode ? kind.byCode : kind.byName,
      );
    },
  );
  return (type: FieldType, value: unknown) =>
    found.get(keyOf(type, value)) ?? null;
};
