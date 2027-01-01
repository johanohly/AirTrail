import { ImportSession } from './import-session.svelte';

import { page } from '$app/state';

/*
 * A new import. What it works out from its state would stop with the component
 * that created it, and an import goes on when Settings is closed.
 */
export const newImport = (): ImportSession => {
  let session: ImportSession | undefined;
  $effect.root(() => {
    session = new ImportSession();
  });
  // Effects don't run on the server.
  return session ?? new ImportSession();
};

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
