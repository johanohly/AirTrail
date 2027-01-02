import { expect, it } from 'vitest';

import type { MissingField } from './model';
import { describeSettings } from './new-field';

const field = (definition: object, rest: Partial<MissingField> = {}) =>
  ({
    definition: { fieldType: 'number', required: false, ...definition },
    defaultText: null,
    isDefaultUnknown: false,
    ...rest,
  }) as MissingField;

it.each([
  [field({}), ''],
  [
    field({ required: true, validation: { min: 20, max: 90 } }),
    'Required, must be 20 to 90',
  ],
  [
    field({ validation: { max: 0 } }, { defaultText: '0' }),
    'Must be at most 0, default 0',
  ],
  [
    field({ validation: { minLength: 6, regex: '^(a+)+$' } }),
    'Must be at least 6 characters, must match ^(a+)+$',
  ],
  [field({}, { defaultText: 'Gone', isDefaultUnknown: true }), ''],
])('says what is set besides the name and type: %#', (missing, text) => {
  expect(describeSettings(missing, 'number')).toBe(text);
});

it('leaves out what another type does not keep', () => {
  const missing = field(
    { required: true, validation: { min: 1 } },
    { defaultText: '5' },
  );
  expect(describeSettings(missing, 'duration')).toBe('Required');
});
