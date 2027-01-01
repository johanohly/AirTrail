<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';

  import type { ImportSession } from '../import-session.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { openModalsState } from '#lib/state.svelte.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    session,
    onimport,
    onreset,
  }: {
    session: ImportSession;
    onimport: () => void;
    /** Starts over with other files. */
    onreset: () => void;
  } = $props();

  const { run, counts, fresh, waitingAirports } = $derived(session);
  /** What has to be answered before anything can be imported. */
  const hint = $derived.by(() => {
    if (session.unmatched)
      return `Choose the columns of ${session.unmatched.name} first`;
    return session.unknownAccounts.length ? 'Choose your account first' : null;
  });
  const label = $derived.by(() => {
    const count = fresh || counts.completed;
    return `${fresh ? 'Import' : 'Complete'} ${count.toLocaleString()} ${pluralize(count, 'flight')}`;
  });

  const showQuestions = () => {
    const card = document.getElementById('import-questions');
    card?.scrollIntoView({
      block: 'center',
      behavior: prefersReducedMotion.current ? 'auto' : 'smooth',
    });
    card?.focus({ preventScroll: true });
  };
</script>

<div
  class="sticky bottom-0 z-10 -mx-1 flex min-h-14 items-center justify-between gap-3 border-t bg-background px-1 py-2.5 after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-background"
>
  <div
    id="import-hint"
    class="min-w-0 text-xs text-muted-foreground text-balance [overflow-wrap:anywhere]"
  >
    {#if hint}
      {hint}
    {:else if waitingAirports && !run.isSaving}
      <button
        type="button"
        class="rounded-sm py-2 text-left text-amber-700 outline-none underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-500"
        onclick={showQuestions}
      >
        {waitingAirports.toLocaleString()}
        {pluralize(waitingAirports, 'airport')} to choose
      </button>
    {/if}
  </div>
  <div class="flex shrink-0 gap-2">
    {#if run.progress}
      <Button loading class="tabular-nums">
        {run.progress.done.toLocaleString()} of {run.progress.total.toLocaleString()}
      </Button>
    {:else if hint}
      <Button disabled aria-describedby="import-hint">Import</Button>
    {:else if session.isBusy}
      <Button loading>Checking</Button>
    {:else if fresh || counts.completed}
      <Button class="tabular-nums" onclick={onimport}>{label}</Button>
    {:else if session.isDone}
      <Button variant="ghost" onclick={onreset}>Import more</Button>
      <Button onclick={() => (openModalsState.settings = false)}>
        See your map
      </Button>
    {:else if waitingAirports}
      <Button disabled aria-describedby="import-hint">Import</Button>
    {:else}
      <Button variant="outline" onclick={onreset}>Choose another file</Button>
    {/if}
  </div>
</div>
