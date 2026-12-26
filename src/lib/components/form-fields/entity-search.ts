import { derived, type Readable } from 'svelte/store';

const TYPING_PAUSE_MS = 450;

type SearchState<T> = { results: T[]; loading: boolean; failed?: boolean };

/*
 * The results for the text in a combobox, searched once per text. A failed
 * search leaves no results, and only runs again for a new text or when the
 * list is opened again.
 */
export const entitySearch = <T>({
  states: { open, inputValue, touchedInput },
  query,
  cache,
}: {
  states: {
    open: Readable<boolean>;
    inputValue: Readable<string>;
    touchedInput: Readable<boolean>;
  };
  query: (text: string) => Promise<T[]>;
  cache: {
    get: (key: string) => T[] | undefined;
    set: (key: string, results: T[]) => unknown;
  };
}): Readable<SearchState<T>> =>
  derived(
    [open, inputValue, touchedInput],
    ([isOpen, text, typed], set, update) => {
      if (!isOpen || text === '') {
        set({ results: [], loading: false });
        return;
      }

      const key = text.toLowerCase();
      const cached = cache.get(key);
      if (cached) {
        set({ results: cached, loading: false });
        return;
      }

      update(({ results }) => ({ results, loading: true }));
      let current = true;
      const search = async () => {
        try {
          const results = await query(text);
          cache.set(key, results);
          if (current) set({ results, loading: false });
        } catch (error) {
          console.error('Search failed', error);
          if (current) set({ results: [], loading: false, failed: true });
        }
      };
      // A value that was already there when the list opened needs no pause.
      const timer = setTimeout(search, typed ? TYPING_PAUSE_MS : 0);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    },
    { results: [], loading: false } as SearchState<T>,
  );
