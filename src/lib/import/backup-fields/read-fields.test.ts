import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MissingField } from './model';
import { newFieldFrom } from './new-field';
import { readBackupFields } from './read-fields';

import type {
  CustomFieldDefinition,
  EntityType,
  FieldType,
} from '#lib/utils/custom-fields.ts';
import {
  newCustomFieldSchema,
  type BackupCustomField,
} from '#lib/zod/custom-field.ts';

const mocks = vi.hoisted(() => ({
  here: [] as object[],
  airport: vi.fn(),
  only: (code: string, id: number, name: string) => async (text: string) =>
    text === code ? { id, name } : null,
}));
vi.mock('#lib/trpc/index.ts', () => ({
  api: {
    customField: {
      listDefinitions: {
        query: async ({ entityType }: { entityType: string }) =>
          (mocks.here as { entityType: string }[]).filter(
            (field) => field.entityType === entityType,
          ),
      },
    },
  },
}));
vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIcao: mocks.airport,
}));
vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIcao: async (code: string) =>
    code === 'SAS'
      ? { id: 22, name: 'Scandinavian', icao: code, iata: 'SK' }
      : null,
  getAirlineByName: mocks.only('Village Air', 23, 'Village Air'),
}));
vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao: mocks.only('A20N', 33, 'Airbus A320neo'),
  getAircraftByName: async (text: string) =>
    text === 'Airbus A320neo CJ' ? { id: 34, name: text, icao: 'A20N' } : null,
}));

const EKCH = { icao: 'EKCH', iata: 'CPH', name: 'Kastrup', tz: 'UTC' };
const airport = (icao: string) => ({ ...EKCH, icao, name: `Field ${icao}` });
const SAS = { name: 'Scandinavian', icao: 'SAS', iata: 'SK' };
const A20N = { name: 'Airbus A320neo', icao: 'A20N', sourceId: null };

const described = (
  key: string,
  fieldType: FieldType,
  values: Partial<BackupCustomField> = {},
): BackupCustomField => ({
  entityType: 'flight',
  key,
  label: key,
  description: null,
  fieldType,
  required: false,
  active: true,
  order: 0,
  options: null,
  defaultValue: null,
  validation: null,
  ...values,
});
let nextId = 1;
const here = (
  key: string,
  fieldType: FieldType,
  values: Partial<CustomFieldDefinition> = {},
): CustomFieldDefinition => ({
  id: nextId++,
  entityType: 'flight',
  key,
  label: key,
  description: null,
  fieldType,
  required: false,
  active: true,
  order: 0,
  options: null,
  defaultValue: null,
  validationJson: null,
  ...values,
});
const flight = (
  customFields: Record<string, unknown>,
  ...passengers: Record<string, unknown>[]
) => ({
  customFields,
  passengers: passengers.map((own) => ({ customFields: own })),
});
const read = async (
  flights: ReturnType<typeof flight>[],
  definitions: unknown[] = [],
  options: Parameters<typeof readBackupFields>[2] = {},
) => {
  const result = await readBackupFields(flights, definitions, options);
  return { ...result.backupFields, flights: result.flights };
};

/** Creates a missing field the way the server does. */
const create = (
  field: MissingField,
  order = 0,
  type = field.definition.fieldType,
) => {
  const label = field.definition.label;
  const input = newCustomFieldSchema.parse(
    newFieldFrom(field, { label, type }),
  );
  return here(input.key!, input.fieldType, {
    ...input,
    key: input.key!,
    order,
    description: input.description ?? null,
    options: input.options ?? null,
    defaultValue: input.defaultValue ?? null,
    validationJson: input.validationJson ?? null,
  });
};

beforeEach(() => {
  mocks.here = [];
  mocks.airport
    .mockReset()
    .mockImplementation(mocks.only('EKCH', 11, 'Kastrup'));
});

const EVERY_TYPE: [FieldType, unknown, unknown, Partial<BackupCustomField>][] =
  [
    ['text', 'ABC123', 'ABC123', { validation: { regex: '^[A-Z0-9]{6}$' } }],
    ['textarea', 'Two\nlines', 'Two\nlines', { description: 'Anything' }],
    ['number', 0, 0, { validation: { min: 0, max: 5 }, required: true }],
    ['duration', 93, 93, { defaultValue: 60 }],
    ['boolean', false, false, { defaultValue: false }],
    ['date', '2024-02-29', '2024-02-29', {}],
    ['select', 'B', 'B', { options: ['A', 'B'], defaultValue: 'A' }],
    ['multi-select', ['B', 'A'], ['B', 'A'], { options: ['A', 'B', 'C'] }],
    ['airport', EKCH, 11, { defaultValue: EKCH }],
    ['airline', SAS, 22, {}],
    ['aircraft', A20N, 33, {}],
  ];

it('brings back every type for flights and passengers, with all settings', async () => {
  const definitions = (['flight', 'flight_passenger'] as EntityType[]).flatMap(
    (entityType) =>
      EVERY_TYPE.map(([type, , , rest], order) =>
        described(`my_${type.replace('-', '_')}`, type, {
          entityType,
          order,
          label: `My ${type}`,
          ...rest,
        }),
      ),
  );
  const valuesAt = (column: 1 | 2) =>
    Object.fromEntries(
      EVERY_TYPE.map((one) => [`my_${one[0].replace('-', '_')}`, one[column]]),
    );
  const flights = [flight(valuesAt(1), valuesAt(1), {})];

  const before = await read(flights, definitions);
  expect(before.missing).toHaveLength(22);
  expect(before.flights).toEqual([flight({}, {}, {})]);

  // Behind each other in the list of flights and in that of passengers.
  mocks.here = before.missing.map((field, index) => create(field, index % 11));
  const after = await read(flights, definitions);
  expect(after.flights).toEqual([flight(valuesAt(2), valuesAt(2), {})]);
  expect(after).toMatchObject({
    missing: [],
    missingOptions: [],
    problems: [],
    names: { 'airport:11': 'Kastrup', 'aircraft:33': 'Airbus A320neo' },
  });
  // What the server stored is what the backup said, apart from the ids.
  expect(
    (mocks.here as CustomFieldDefinition[]).map(
      ({ id: _, validationJson, ...field }) => ({
        ...field,
        validation: validationJson,
        ...(field.fieldType === 'airport' && { defaultValue: EKCH }),
      }),
    ),
  ).toEqual(definitions);
});

describe('fields that are here', () => {
  it('asks nothing about a backup without custom fields', async () => {
    const flights = [flight({ empty: null, none: [] }, {})];
    expect(await read(flights)).toMatchObject({ flights, missing: [] });
  });

  it('uses a field with the same key for the same kind of owner', async () => {
    mocks.here = [here('meal', 'text', { entityType: 'flight_passenger' })];
    const result = await read([flight({ meal: 'x' }, { meal: 'y' })]);
    expect(result.flights).toEqual([flight({}, { meal: 'y' })]);
    expect(result.missing.map(({ id }) => id)).toEqual(['flight:meal']);
  });

  it.each([
    ['select', 'text', 'VFR', null],
    ['date', 'textarea', '2024-01-01', null],
    ['number', 'duration', 3, 'Duration here, but Number in the backup'],
    ['text', 'number', 'x', 'Number here, but Short text in the backup'],
    ['text', 'date', '2024-01-01', 'Date here, but Short text in the backup'],
  ] as [FieldType, FieldType, unknown, string | null][])(
    'puts a %s into a %s only if that keeps every value',
    async (there, now, value, problem) => {
      mocks.here = [here('rules', now)];
      const result = await read(
        [flight({ rules: value }), flight({ rules: value })],
        [described('rules', there, { options: ['VFR'] })],
      );
      if (problem) {
        expect(result.flights).toEqual([flight({}), flight({})]);
        expect(result.problems).toEqual([
          {
            label: 'rules',
            message: expect.stringContaining(problem),
            flights: [0, 1],
          },
        ]);
      } else expect(result.flights[0]).toEqual(flight({ rules: value }));
    },
  );

  it('names a field that is turned off, once', async () => {
    mocks.here = [here('meal', 'text', { active: false })];
    const result = await read([flight({ meal: 'x' }), flight({ meal: 'y' })]);
    expect(result.flights).toEqual([flight({}), flight({})]);
    expect(result.missing).toEqual([]);
    expect(result.problems).toMatchObject([
      { message: expect.stringContaining('turned off'), flights: [0, 1] },
    ]);
  });

  it('names values that break the rules here, and keeps the others', async () => {
    mocks.here = [
      here('pitch', 'number', { validationJson: { max: 40 } }),
      here('night', 'duration'),
    ];
    const result = await read([
      flight({ pitch: 31, night: 93 }),
      flight({ pitch: 90, night: '1:33' }),
    ]);
    expect(result.flights).toEqual([
      flight({ pitch: 31, night: 93 }),
      flight({}),
    ]);
    expect(result.problems.map(({ message }) => message)).toEqual([
      '“90” must be at most 40',
      "“1:33” doesn't fit the type of this field here, Duration",
    ]);
  });
});

describe('airports, airlines and aircraft in values', () => {
  it('names an unknown one, or uses what it was mapped to', async () => {
    mocks.here = [here('alternate', 'airport')];
    const flights = [flight({ alternate: airport('XXXX') })];
    const unknown = await read(flights);
    expect(unknown.flights).toEqual([flight({})]);
    expect(unknown.problems).toMatchObject([
      { message: "AirTrail doesn't know the airport “Field XXXX” (XXXX)" },
    ]);
    const airports = { XXXX: { id: 99, name: 'Mapped' } } as never;
    const mapped = await read(flights, [], { mappings: { airports } });
    expect(mapped.flights).toEqual([flight({ alternate: 99 })]);
  });

  it('never takes an id from the other instance', async () => {
    mocks.here = [here('alternate', 'airport')];
    const result = await read([flight({ alternate: 11 })]);
    expect(result.flights).toEqual([flight({})]);
    expect(result.problems[0]?.message).toContain('was deleted before');
  });

  it('finds an airline without a code by its name', async () => {
    mocks.here = [here('operator', 'airline')];
    const village = { name: 'Village Air', icao: null, iata: null };
    const result = await read([flight({ operator: village })]);
    expect(result.flights).toEqual([flight({ operator: 23 })]);
  });

  it('tells aircraft apart that share a code', async () => {
    mocks.here = [here('plane', 'aircraft')];
    const plane = { name: 'Airbus A320neo CJ', icao: 'A20N' };
    const other = { name: 'Made up', icao: 'A20N' };
    const result = await read([flight({ plane }), flight({ plane: other })]);
    expect(result.flights).toEqual([
      flight({ plane: 34 }),
      flight({ plane: 33 }),
    ]);
  });

  it('never takes an airline that uses the code of another one now', async () => {
    mocks.here = [here('operator', 'airline')];
    const gone = { name: 'Gone Air', icao: 'SAS', iata: 'GA' };
    const renamed = { name: 'SAS Group', icao: 'SAS', iata: 'SK' };
    const result = await read([
      flight({ operator: gone }),
      flight({ operator: renamed }),
    ]);
    expect(result.flights).toEqual([flight({}), flight({ operator: 22 })]);
    expect(result.problems).toMatchObject([
      { message: "AirTrail doesn't know the airline “Gone Air” (SAS)" },
    ]);
  });

  it('looks each of several hundred up once, and names all unknown ones', async () => {
    mocks.here = [here('alternate', 'airport')];
    const flights = Array.from({ length: 1200 }, (_, index) =>
      flight({ alternate: airport(`X${index % 400}`) }),
    );
    const { problems } = await read(flights);
    expect(mocks.airport).toHaveBeenCalledTimes(400);
    expect(problems).toHaveLength(400);
    expect(problems[0]?.flights).toEqual([0, 400, 800]);
  });
});

describe('options that are missing here', () => {
  const flights = [
    flight({ rules: 'IFR', meals: ['Vegan', 'Kosher'] }),
    flight({ rules: 'VFR' }),
  ];
  beforeEach(() => {
    mocks.here = [
      here('rules', 'select', { options: ['VFR'] }),
      here('meals', 'multi-select', { options: ['Vegan'] }),
    ];
  });

  it('are asked about, and the other values are kept', async () => {
    const result = await read(flights);
    expect(result.flights).toEqual([
      flight({ meals: ['Vegan'] }),
      flight({ rules: 'VFR' }),
    ]);
    expect(result.missingOptions).toMatchObject([
      { id: 'flight:rules', values: ['IFR'], flights: [0] },
      { id: 'flight:meals', values: ['Kosher'], flights: [0] },
    ]);
    expect(result.problems).toEqual([]);
  });

  it('become the option that was chosen', async () => {
    const choices = {
      'flight:rules': { IFR: 'VFR' },
      'flight:meals': { Kosher: null },
    } as const;
    const result = await read(flights, [], { choices });
    expect(result.flights[0]).toEqual(
      flight({ rules: 'VFR', meals: ['Vegan'] }),
    );
  });
});

describe('fields that are missing here', () => {
  it('lists them in the order of the backup, flights first', async () => {
    const { missing } = await read(
      [
        flight({ second: 'x', first: 'x' }, { meal: 'x' }),
        flight({ first: 'y' }),
      ],
      [
        described('meal', 'text', { entityType: 'flight_passenger' }),
        described('first', 'text', { order: -1 }),
        described('second', 'text', { order: 2 }),
      ],
    );
    expect(missing.map(({ id }) => id)).toEqual([
      'flight:first',
      'flight:second',
      'flight_passenger:meal',
    ]);
  });

  it('names a field whose key nobody can create', async () => {
    const result = await read([flight({ 'Booking Ref': 'x' })]);
    expect(result.missing).toEqual([]);
    expect(result.problems).toMatchObject([{ label: 'Booking Ref' }]);
  });

  it.each([
    [
      ['2024-01-01', '2024-01-02'],
      'date',
      ['text', 'textarea', 'date', 'select'],
    ],
    [['ABC', 'DEF'], 'text', ['text', 'textarea', 'date', 'select']],
    [['Two\nlines'], 'textarea', ['text', 'textarea', 'date', 'select']],
    [[93, 15], 'number', ['number', 'duration']],
    [[true], 'boolean', ['boolean']],
    [[['A'], ['B', 'A']], 'multi-select', ['multi-select']],
    [[EKCH], 'airport', ['airport']],
    [[SAS], 'airline', ['airline']],
    [[A20N], 'aircraft', ['aircraft']],
  ])('suggests what %j was in an older backup', async (values, type, types) => {
    const flights = values.map((value) => flight({ booking_ref: value }));
    const [field] = (await read(flights)).missing;
    expect(field).toMatchObject({
      definition: { label: 'Booking ref', fieldType: type },
      types,
    });
    mocks.here = [create(field!)];
    const after = await read(flights);
    expect(after.problems).toEqual([]);
    expect(after.missingOptions).toEqual([]);
    expect(Object.keys(after.flights[0]!.customFields)).toEqual([
      'booking_ref',
    ]);
  });

  it('offers a list of options only for a handful of values', async () => {
    const flights = Array.from({ length: 300 }, (_, index) =>
      flight({ booking_ref: `Code ${index}` }),
    );
    const [field] = (await read(flights)).missing;
    expect(field?.types).toEqual(['text', 'textarea', 'date']);
    expect(field?.samples).toEqual(['Code 0', 'Code 1', 'Code 2']);
    expect(
      newFieldFrom(field!, { label: 'x', type: 'text' }),
    ).not.toHaveProperty('options');
  });

  it('says when it is created without its default', async () => {
    const flights = [flight({ alternate: EKCH })];
    const defaultValue = airport('XXXX');
    const [field] = (
      await read(flights, [described('alternate', 'airport', { defaultValue })])
    ).missing;
    expect(field).toMatchObject({
      defaultText: 'Field XXXX',
      isDefaultUnknown: true,
      definition: { defaultValue: null },
    });
  });

  it('drops limits and the default with the type they were for', async () => {
    const [field] = (
      await read(
        [flight({ rules: 'VFR' })],
        [
          described('rules', 'select', {
            options: ['VFR'],
            defaultValue: 'VFR',
            validation: {},
          }),
        ],
      )
    ).missing;
    expect(newFieldFrom(field!, { label: 'Rules', type: 'text' })).toEqual({
      entityType: 'flight',
      key: 'rules',
      label: 'Rules',
      fieldType: 'text',
      description: null,
      required: false,
    });
  });
});
