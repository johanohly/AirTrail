<script lang="ts">
  import type { ImportSession } from '../../import-session.svelte';

  import Fold from './Fold.svelte';
  import LongList from './LongList.svelte';

  import { describeFlights } from '#lib/import/review/open-questions.ts';
  import { pluralize } from '#lib/utils/index.ts';

  /** Custom field values of a backup that have no place here, and why. */
  let { session }: { session: ImportSession } = $props();

  const problems = $derived(session.merged.backupFields.problems);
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
    <LongList items={problems} noun="problems">
      {#snippet row({ label, message, flights })}
        <li class="py-2 [overflow-wrap:anywhere]">
          <span class="font-medium">{label}</span>
          <span class="block text-muted-foreground text-pretty">{message}</span>
          <span class="block text-xs tabular-nums text-muted-foreground">
            {describeFlights(
              flights.map((place) => session.merged.flights[place]!),
            )}
          </span>
        </li>
      {/snippet}
    </LongList>
  </Fold>
{/if}
