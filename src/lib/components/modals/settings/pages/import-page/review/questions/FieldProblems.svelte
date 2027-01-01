<script lang="ts">
  import type { ImportSession } from '../../import-session.svelte';

  import Fold from './Fold.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { describeFlights } from '#lib/import/review/open-questions.ts';
  import { pluralize } from '#lib/utils/index.ts';

  /** Custom field values of a backup that have no place here, and why. */
  let { session }: { session: ImportSession } = $props();

  const SHOWN = 20;
  let showsAll = $state(false);

  const problems = $derived(session.merged.backupFields.problems);
  const shown = $derived(showsAll ? problems : problems.slice(0, SHOWN));
</script>

{#if problems.length}
  <Fold
    title="{problems.length.toLocaleString()} {pluralize(
      problems.length,
      'problem',
    )} with custom fields"
    note="The flights are imported without these values"
    isWarning
  >
    <ul
      class={[
        'divide-y text-sm',
        showsAll && 'max-h-96 overflow-y-auto overscroll-contain',
      ]}
    >
      {#each shown as { label, message, flights }, index (index)}
        <li class="py-2 [overflow-wrap:anywhere]">
          <span class="font-medium">{label}</span>
          <span class="block text-muted-foreground text-pretty">{message}</span>
          <span class="block text-xs tabular-nums text-muted-foreground">
            {describeFlights(
              flights.map((place) => session.merged.flights[place]!),
            )}
          </span>
        </li>
      {/each}
    </ul>
    {#if problems.length > shown.length}
      <Button
        variant="outline"
        size="sm"
        class="mt-2"
        onclick={() => (showsAll = true)}
      >
        Show all {problems.length.toLocaleString()} problems
      </Button>
    {/if}
  </Fold>
{/if}
