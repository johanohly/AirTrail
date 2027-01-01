import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/db/index.ts', () => ({ db: {} }));

import { describeCustomFields } from './backup-custom-fields';

import { backupCustomFieldSchema } from '#lib/zod/custom-field.ts';

type Definition = Parameters<typeof describeCustomFields>[0][number];
type Row = Parameters<typeof describeCustomFields>[1][number];

const definition = (id: number, values: Partial<Definition>): Definition => ({
  id,
  entityType: 'flight',
  key: `field_${id}`,
  label: `Field ${id}`,
  description: null,
  fieldType: 'text',
  required: false,
  active: true,
  order: id,
  defaultValue: null,
  options: null,
  validationJson: null,
  ...values,
});
const row = (fieldId: number, value: unknown, entityId = '7'): Row => ({
  fieldId,
  entityType: 'flight',
  entityId,
  value,
});
const findEntity = (type: string, id: number) =>
  type === 'airport' && id === 1
    ? { icao: 'EKCH', name: 'Kastrup' }
    : undefined;
const describeAll = (
  definitions: Definition[],
  rows: Row[] = [],
  withInactive = false,
) => describeCustomFields(definitions, rows, findEntity, { withInactive });

describe('the custom fields of a backup', () => {
  it('says everything that is needed to create a field again', () => {
    const { definitions } = describeAll([
      definition(1, {
        description: 'Six letters',
        required: true,
        defaultValue: 'ABCDEF',
        validationJson: { regex: '^[A-Z]{6}$' },
      }),
    ]);
    expect(definitions).toEqual([
      {
        entityType: 'flight',
        key: 'field_1',
        label: 'Field 1',
        description: 'Six letters',
        fieldType: 'text',
        required: true,
        active: true,
        order: 1,
        options: null,
        defaultValue: 'ABCDEF',
        validation: { regex: '^[A-Z]{6}$' },
      },
    ]);
    expect(backupCustomFieldSchema.parse(definitions[0])).toEqual(
      definitions[0],
    );
  });

  it('writes out airports in values and defaults, without their ids', () => {
    const { definitions, valuesOf } = describeAll(
      [definition(1, { fieldType: 'airport', defaultValue: 1 })],
      [row(1, 1)],
    );
    const kastrup = { icao: 'EKCH', name: 'Kastrup' };
    expect(definitions[0]?.defaultValue).toEqual(kastrup);
    expect(valuesOf('flight', 7)).toEqual({
      customFields: { field_1: kastrup },
    });
  });

  it('keeps the values of each flight and passenger apart', () => {
    const { valuesOf } = describeAll(
      [definition(1, {}), definition(2, { entityType: 'flight_passenger' })],
      [
        row(1, 'one'),
        row(1, 'two', '8'),
        { ...row(2, 'seat'), entityType: 'flight_passenger' },
      ],
    );
    expect(valuesOf('flight', 7)).toEqual({ customFields: { field_1: 'one' } });
    expect(valuesOf('flight', 8)).toEqual({ customFields: { field_1: 'two' } });
    expect(valuesOf('flight_passenger', 7)).toEqual({
      customFields: { field_2: 'seat' },
    });
    expect(valuesOf('flight', 9)).toEqual({});
  });

  it('describes a field that is turned off only to those who manage fields', () => {
    const off = [definition(1, { active: false, label: 'Secret' })];
    const forOthers = describeAll(off, [row(1, 'x')]);
    expect(forOthers.definitions).toEqual([]);
    // The values were in every export before, too.
    expect(forOthers.valuesOf('flight', 7)).toEqual({
      customFields: { field_1: 'x' },
    });
    expect(describeAll(off, [row(1, 'x')], true).definitions).toMatchObject([
      { label: 'Secret', active: false },
    ]);
  });
});
