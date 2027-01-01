import { describe, expect, it } from 'vitest';

import type { CustomFieldDefinition } from './custom-fields';
import {
  newFieldKeys,
  validateCustomFieldDefinition,
  validateCustomFieldValue,
  withDefaults,
} from './custom-fields';

const definition = (
  overrides: Partial<CustomFieldDefinition> = {},
): CustomFieldDefinition => ({
  id: 1,
  entityType: 'flight_passenger',
  key: 'meal_preferences',
  label: 'Meal preferences',
  description: null,
  fieldType: 'multi-select',
  required: true,
  active: true,
  order: 0,
  options: ['Vegetarian', 'Gluten-free'],
  defaultValue: null,
  validationJson: null,
  ...overrides,
});

describe('validateCustomFieldValue', () => {
  it('checks length before running the pattern', () => {
    const field = definition({
      fieldType: 'text',
      required: false,
      validationJson: { maxLength: 10, regex: '^(a+)+$' },
    });

    expect(validateCustomFieldValue(field, 'a'.repeat(40) + '!')).toBe(
      'Must be at most 10 characters',
    );
  });

  it('does not run the pattern on very long values', () => {
    const field = definition({
      fieldType: 'textarea',
      required: false,
      validationJson: { regex: '^(a+)+$' },
    });

    expect(validateCustomFieldValue(field, 'a'.repeat(5000) + '!')).toBe(
      'Must be at most 1000 characters to match the required pattern',
    );
  });

  it('uses the same multi-select policy for every caller', () => {
    const field = definition();

    expect(validateCustomFieldValue(field, ['Vegetarian'])).toBeNull();
    expect(validateCustomFieldValue(field, ['Kosher'])).toBe(
      'Must use only the available options',
    );
    expect(validateCustomFieldValue(field, [])).toBe(
      'Meal preferences is required',
    );
  });

  it('applies text and number validation rules', () => {
    expect(
      validateCustomFieldValue(
        definition({
          fieldType: 'text',
          validationJson: { minLength: 3, regex: '^[A-Z]+$' },
        }),
        'abc',
      ),
    ).toBe('Does not match the required pattern');
    expect(
      validateCustomFieldValue(
        definition({
          fieldType: 'number',
          validationJson: { min: 2 },
        }),
        1,
      ),
    ).toBe('Must be at least 2');
  });

  it('accepts only real YYYY-MM-DD dates', () => {
    const field = definition({ fieldType: 'date' });

    expect(validateCustomFieldValue(field, '2024-02-29')).toBeNull();
    expect(validateCustomFieldValue(field, 'not-a-date')).toBe(
      'Must be a date',
    );
    expect(validateCustomFieldValue(field, '2023-02-29')).toBe(
      'Must be a date',
    );
    expect(validateCustomFieldValue(field, '2024-13-01')).toBe(
      'Must be a date',
    );
  });
});

describe('validateCustomFieldDefinition', () => {
  it('validates defaults with the shared value policy', () => {
    expect(
      validateCustomFieldDefinition(definition({ defaultValue: ['Kosher'] })),
    ).toBe('Default value: Must use only the available options');
  });

  it('rejects invalid ranges and regex patterns', () => {
    expect(
      validateCustomFieldDefinition(
        definition({
          fieldType: 'number',
          validationJson: { min: 10, max: 5 },
        }),
      ),
    ).toBe('Min value cannot be greater than max value');
    expect(
      validateCustomFieldDefinition(
        definition({ fieldType: 'text', validationJson: { regex: '[' } }),
      ),
    ).toBe('Regex pattern is invalid');
  });
});

describe('withDefaults', () => {
  const fields = [
    definition({ id: 1, defaultValue: 'Standard' }),
    definition({ id: 2, defaultValue: null }),
  ];

  it('fills in only fields without a value', () => {
    expect(withDefaults(fields, {})).toEqual({ 1: 'Standard' });
    expect(withDefaults(fields, { 1: 'Vegan' })).toEqual({ 1: 'Vegan' });
  });

  it('keeps a field the user cleared empty', () => {
    expect(withDefaults(fields, { 1: null })).toEqual({ 1: null });
  });

  it('leaves the values it was given alone', () => {
    const values = {};
    withDefaults(fields, values);
    expect(values).toEqual({});
  });
});

describe('newFieldKeys', () => {
  it('makes a key from each label', () => {
    expect(newFieldKeys(['Name PIC', 'Größe', 'Day-landings'], [])).toEqual([
      'name_pic',
      'groe',
      'day_landings',
    ]);
  });

  it('never repeats a key', () => {
    expect(
      newFieldKeys(['Night', 'night!', 'X', '夜', '昼'], ['night', 'field']),
    ).toEqual(['night_2', 'night_3', 'field_x', 'field_2', 'field_3']);
  });

  it('only makes keys that the server takes', () => {
    for (const key of newFieldKeys(['_', 'a'.repeat(80), 'a'.repeat(80)], [])) {
      expect(key).toMatch(/^[a-z0-9_]{2,50}$/);
    }
  });
});
