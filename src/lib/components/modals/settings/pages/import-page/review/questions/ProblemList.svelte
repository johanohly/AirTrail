<script lang="ts">
  import type { ImportSession } from '../../import-session.svelte';

  import Fold from './Fold.svelte';
  import RowProblems from './RowProblems.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { codeOf } from '#lib/import/review/merge-results.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let { session }: { session: ImportSession } = $props();

  const SHOWN = 20;
  let showsAll = $state(false);

  const { files, flights, places, unread } = $derived(session.merged);
  const refused = $derived(
    session.statuses.flatMap(({ state, problem }, index) => {
      if (state !== 'refused') return [];
      const { file, row } = places[index]!;
      const route = `${codeOf(session.merged, index, 'from')} to ${codeOf(session.merged, index, 'to')}`;
      return [
        {
          index,
          title: `${flights[index]!.date}, ${route}`,
          place: [files.length > 1 && files[file]?.name, row && `row ${row}`]
            .filter(Boolean)
            .join(', '),
          problem,
        },
      ];
    }),
  );
  const shown = $derived(showsAll ? refused : refused.slice(0, SHOWN));

  const filesWithProblems = $derived(
    unread.flatMap((file, at) =>
      file.rowProblems.length || file.skippedRows
        ? [{ ...file, name: files[at]?.name }]
        : [],
    ),
  );
  const rows = $derived(
    filesWithProblems.reduce(
      (sum, { rowProblems, skippedRows }) =>
        sum + rowProblems.length + skippedRows,
      0,
    ),
  );
  const title = $derived(
    [
      rows &&
        `${rows.toLocaleString()} ${pluralize(rows, 'row')} with problems`,
      refused.length &&
        `${refused.length.toLocaleString()} ${pluralize(refused.length, 'flight')} can't be imported`,
    ]
      .filter(Boolean)
      .join(', '),
  );
</script>

{#if rows || refused.length}
  <Fold {title} isWarning>
    {#each filesWithProblems as { name, rowProblems, skippedRows }, index (index)}
      {#if filesWithProblems.length > 1}
        <p class="pt-2 text-xs text-muted-foreground">{name}</p>
      {/if}
      {#if rowProblems.length}<RowProblems problems={rowProblems} />{/if}
      {#if skippedRows}
        <p class="py-2 text-sm text-muted-foreground text-pretty">
          {skippedRows.toLocaleString()}
          {pluralize(skippedRows, 'row')} couldn't be read as a flight. The browser
          console has the details.
        </p>
      {/if}
    {/each}
    {#if refused.length}
      <ul
        class={[
          'divide-y text-sm',
          showsAll && 'max-h-96 overflow-y-auto overscroll-contain',
        ]}
      >
        {#each shown as { index, title, place, problem } (index)}
          <li class="py-2 [overflow-wrap:anywhere]">
            <span class="font-medium tabular-nums">{title}</span>
            {#if place}
              <span class="text-muted-foreground">({place})</span>
            {/if}
            <span class="block text-muted-foreground">{problem}</span>
          </li>
        {/each}
      </ul>
      {#if refused.length > shown.length}
        <Button
          variant="outline"
          size="sm"
          class="mt-2"
          onclick={() => (showsAll = true)}
        >
          Show all {refused.length.toLocaleString()} flights
        </Button>
      {/if}
    {/if}
  </Fold>
{/if}
