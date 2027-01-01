import { findAll } from '../csv/find-references';
import { findMapped } from '../flight-collector';
import type { ImportMappings } from '../model';

import { referenceOf } from './field-types';

import type { EntityFieldType } from '#lib/utils/custom-fields.ts';
import {
  getAircraftByIcao,
  getAircraftByName,
} from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIcao,
  getAirlineByName,
} from '#lib/utils/data/airlines.ts';
import { getAirportByIcao } from '#lib/utils/data/airports/cache.ts';

type Entity = {
  id: number;
  name: string;
  icao: string | null;
  iata?: string | null;
};
type Find = (text: string) => Promise<Entity | null>;

/** Airports always have a code of their own, so a name adds nothing. */
const KINDS: Record<
  EntityFieldType,
  { mapping: keyof ImportMappings; byCode: Find; byName: Find | null }
> = {
  airport: { mapping: 'airports', byCode: getAirportByIcao, byName: null },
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

const findEntity = async (
  type: EntityFieldType,
  value: unknown,
  mappings: Partial<ImportMappings>,
): Promise<Entity | null> => {
  const reference = referenceOf(value);
  if (!reference) return null;
  const { mapping, byCode, byName } = KINDS[type];
  const { code, name, iata } = reference;
  return await findMapped<Entity>(mappings[mapping], code ?? name, async () => {
    const found = code ? await byCode(code) : null;
    if (!byName || !name || found?.name === name) return found;
    // Several can share a code: the MD-11 and its freighter are both MD11.
    const named = await byName(name);
    if (!code || named?.icao === code) return named;
    // Codes of airlines that are gone get used again: BER was Air Berlin's.
    const isReused = type === 'airline' && iata && found?.iata !== iata;
    return isReused ? null : found;
  });
};

const keyOf = (type: EntityFieldType, value: unknown) =>
  JSON.stringify([type, referenceOf(value)]);

/*
 * Finds the airports, airlines and aircraft in values here, each of them once.
 * What the user chose for an unknown code of a flight counts for the same code
 * in a value.
 */
export const findEntities = async (
  values: readonly { type: EntityFieldType; value: unknown }[],
  mappings: Partial<ImportMappings>,
) => {
  const wanted = new Map(
    values.map(({ type, value }) => [keyOf(type, value), { type, value }]),
  );
  const found = await findAll(wanted.keys(), (key) => {
    const { type, value } = wanted.get(key)!;
    return findEntity(type, value, mappings);
  });
  return (type: EntityFieldType, value: unknown) =>
    found.get(keyOf(type, value)) ?? null;
};
export type FindEntity = Awaited<ReturnType<typeof findEntities>>;
