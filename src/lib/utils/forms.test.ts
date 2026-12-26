import { describe, expect, it } from 'vitest';

import { formErrorMessage, saveErrorMessage } from './forms';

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

describe('save error message', () => {
  it('shows what the server answered', () => {
    expect(saveErrorMessage({ message: 'Not logged in', status: 401 })).toBe(
      'Not logged in',
    );
  });

  it("says the save failed when SvelteKit doesn't know why", () => {
    expect(
      saveErrorMessage({
        type: 'error',
        error: { message: 'Internal Error', status: 500 },
      }),
    ).toBe('Failed to save');
  });

  it('says the save failed when a proxy answers without a message', () => {
    expect(
      saveErrorMessage({ type: 'error', error: { message: '', status: 502 } }),
    ).toBe('Failed to save');
  });
});
