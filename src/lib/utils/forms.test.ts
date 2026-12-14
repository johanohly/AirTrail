import { describe, expect, it } from 'vitest';

import { formErrorMessage } from './forms';

describe('form error message', () => {
  it('reads an App.Error', () => {
    expect(formErrorMessage({ message: 'Blocked' })).toBe('Blocked');
  });

  it('reads the error Superforms wraps in its own result', () => {
    expect(
      formErrorMessage({ type: 'error', error: { message: 'Blocked' } }),
    ).toBe('Blocked');
  });

  it('falls back when there is no message', () => {
    expect(formErrorMessage(undefined)).toBe('Unknown error');
  });
});
