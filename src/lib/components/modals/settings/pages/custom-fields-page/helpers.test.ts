import { describe, expect, it } from 'vitest';

import type { EditingState } from './types';
import {
  buildPayload,
  createBlankEditing,
  getDefaultValue,
  newFieldKeys,
  validatePayload,
} from './helpers';

const multiSelectEditing = (defaultValue: unknown): EditingState => ({
  ...createBlankEditing(0),
  fieldType: 'multi-select',
  defaultValue,
});

describe('getDefaultValue', () => {
  it('normalizes an empty multi-select default to null', () => {
    expect(getDefaultValue(multiSelectEditing([]))).toBeNull();
  });

  it('keeps selected multi-select defaults', () => {
    expect(
      getDefaultValue(multiSelectEditing(['Vegetarian', 'Gluten-free'])),
    ).toEqual(['Vegetarian', 'Gluten-free']);
  });

  it('points out a duration default that cannot be read', () => {
    const check = (defaultValue: unknown) => {
      const editing: EditingState = {
        ...createBlankEditing(0),
        key: 'night',
        label: 'Night',
        fieldType: 'duration',
        defaultValue,
      };
      const payload = buildPayload(editing, 'flight');
      return [payload.defaultValue, validatePayload(editing, payload)];
    };
    expect(check(93)).toEqual([93, null]);
    expect(check('1:3')[1]).toEqual({
      message: 'The default value must be a duration like 1:33',
    });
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
