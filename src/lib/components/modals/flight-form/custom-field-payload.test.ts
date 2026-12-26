import { describe, expect, it } from 'vitest';

import { customFieldPayload } from './custom-field-payload';

describe('customFieldPayload', () => {
  const definitions = [
    { id: 1, key: 'meal' },
    { id: 2, key: 'lounge' },
    { id: 3, key: 'rating' },
  ];

  it('names values by key and keeps cleared ones', () => {
    expect(customFieldPayload(definitions, { 1: 'Pasta', 3: null })).toEqual({
      meal: 'Pasta',
      rating: null,
    });
  });

  it('leaves out values of a field that no longer exists', () => {
    expect(customFieldPayload(definitions, { 9: 'old' })).toEqual({});
  });
});
