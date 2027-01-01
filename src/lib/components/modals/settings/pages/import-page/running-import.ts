import type { ImportSession } from './import-session.svelte';

import { page } from '$app/state';

let kept: { session: ImportSession; userId: string | undefined } | null = null;

/** Keeps an import that is still saving when Settings is closed. */
export const keepRunningImport = (session: ImportSession) => {
  if (session.run.isSaving) kept = { session, userId: page.data.user?.id };
};

/** The import that went on meanwhile, or its result, to show it once more. */
export const takeRunningImport = (): ImportSession | null => {
  const taken = kept;
  kept = null;
  // Someone else can have logged in since.
  return taken && taken.userId === page.data.user?.id ? taken.session : null;
};
