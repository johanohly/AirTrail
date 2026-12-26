import { writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entitySearch } from './entity-search';

const setup = (query: (text: string) => Promise<string[]>) => {
  const open = writable(false);
  const inputValue = writable('');
  const touchedInput = writable(false);
  const cache = new Map<string, string[]>();
  let state: { results: string[]; loading: boolean; failed?: boolean } = {
    results: [],
    loading: false,
  };
  entitySearch({
    states: { open, inputValue, touchedInput },
    query,
    cache,
  }).subscribe((next) => (state = next));
  return {
    cache,
    state: () => state,
    type: (text: string) => {
      open.set(true);
      touchedInput.set(true);
      inputValue.set(text);
    },
    openWith: (text: string) => {
      inputValue.set(text);
      open.set(true);
    },
  };
};

describe('entitySearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('searches once after typing pauses and caches under the typed text', async () => {
    const query = vi.fn(async (text: string) => [text]);
    const search = setup(query);

    search.type('S');
    await vi.advanceTimersByTimeAsync(200);
    search.type('SA');
    expect(search.state()).toEqual({ results: [], loading: true });
    await vi.advanceTimersByTimeAsync(5000);

    expect(query.mock.calls).toEqual([['SA']]);
    expect(search.state()).toEqual({ results: ['SA'], loading: false });
    expect([...search.cache]).toEqual([['sa', ['SA']]]);
  });

  it('searches for a value that was already there', async () => {
    const query = vi.fn(async (text: string) => [text]);
    const search = setup(query);

    search.openWith('SAS');
    await vi.advanceTimersByTimeAsync(0);

    expect(search.state()).toEqual({ results: ['SAS'], loading: false });
  });

  it('ignores an answer for a text that has changed', async () => {
    const query = vi.fn(
      (text: string) =>
        new Promise<string[]>((resolve) =>
          setTimeout(() => resolve([text]), text === 'S' ? 2000 : 10),
        ),
    );
    const search = setup(query);

    search.type('S');
    await vi.advanceTimersByTimeAsync(500);
    search.type('SA');
    await vi.advanceTimersByTimeAsync(5000);

    expect(search.state()).toEqual({ results: ['SA'], loading: false });
  });

  it('drops the results for the previous text when a search fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const query = vi
      .fn<(text: string) => Promise<string[]>>()
      .mockResolvedValueOnce(['CPH'])
      .mockRejectedValueOnce(new Error('offline'));
    const search = setup(query);

    search.type('CPH');
    await vi.advanceTimersByTimeAsync(1000);
    expect(search.state().results).toEqual(['CPH']);
    search.type('JFK');
    await vi.advanceTimersByTimeAsync(1000);

    expect(search.state()).toEqual({
      results: [],
      loading: false,
      failed: true,
    });
  });

  it.each(['type', 'openWith'] as const)(
    'stops after one failed request (%s)',
    async (start) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const query = vi.fn(async (): Promise<string[]> => {
        throw new Error('offline');
      });
      const search = setup(query);

      search[start]('SAS');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(query).toHaveBeenCalledTimes(1);
      expect(search.state()).toMatchObject({ results: [], failed: true });

      search.type('SA');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(query).toHaveBeenCalledTimes(2);
    },
  );
});
