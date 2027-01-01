<script lang="ts">
  import { LoaderCircle } from '@o7/icon/lucide';

  import type { ImportSession } from '../../import-session.svelte';

  /** The counts of the map's lines, which also say in text what it shows. */
  let { session }: { session: ImportSession } = $props();

  const { counts, run, isDone } = $derived(session);
  const LINE = 'w-4 border-t-2';
  const DOT = 'size-2 rounded-full';
  const items = $derived(
    [
      {
        count: counts.new,
        text: 'new',
        mark: `${LINE} border-dashed border-primary`,
      },
      { count: counts.added, text: 'added', mark: `${LINE} border-primary` },
      {
        // The result says it in words once the import is done.
        count: isDone ? 0 : counts.known + counts.completed + counts.updated,
        text: 'already in AirTrail',
        mark: `${LINE} border-zinc-500`,
      },
      {
        count: counts.repeated,
        text: 'twice in your files',
        mark: `${LINE} border-border`,
      },
      {
        count: counts.blocked,
        text: 'without an airport',
        mark: `${DOT} bg-amber-600 dark:bg-amber-500`,
      },
      {
        count: counts.refused,
        text: "can't be imported",
        mark: `${DOT} bg-destructive`,
      },
      {
        count: counts.unchecked,
        text: 'not compared',
        mark: `${LINE} border-dashed border-primary`,
      },
    ].filter(({ count }) => count),
  );
  const isComparing = $derived(
    !run.checkFailed && !run.checks.size && counts.unchecked > 0,
  );
</script>

<div class="space-y-1 text-sm" aria-live="polite">
  {#if run.checkFailed}
    <p class="text-muted-foreground text-pretty">
      AirTrail couldn't compare these with the flights you have. {session
        .options.dedupe
        ? 'Importing still skips the ones you already have.'
        : ''}
    </p>
  {/if}
  {#if isComparing}
    <p class="flex items-center gap-2 text-muted-foreground">
      <LoaderCircle size={14} class="animate-spin motion-reduce:animate-none" />
      Comparing with the flights you have
    </p>
  {:else}
    <ul class="flex min-h-5 flex-wrap gap-x-5 gap-y-1 tabular-nums">
      {#each items as { count, text, mark } (text)}
        <li class="flex items-center gap-2">
          <span class={mark} aria-hidden="true"></span>
          {count.toLocaleString()}
          {text}
        </li>
      {/each}
    </ul>
  {/if}
</div>
