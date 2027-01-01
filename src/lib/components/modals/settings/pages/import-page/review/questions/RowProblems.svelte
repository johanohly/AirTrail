<script lang="ts">
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { RowProblem } from '#lib/import/model.ts';

  let { problems }: { problems: RowProblem[] } = $props();

  const SHOWN = 20;
  let showsAll = $state(false);
  const shown = $derived(showsAll ? problems : problems.slice(0, SHOWN));
</script>

<ul
  class={[
    'divide-y text-sm',
    showsAll && 'max-h-96 overflow-y-auto overscroll-contain',
  ]}
>
  {#each shown as problem, index (index)}
    <li
      class="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 py-2 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]"
    >
      <span class="font-medium tabular-nums">Row {problem.row}</span>
      <span class="text-muted-foreground text-pretty [overflow-wrap:anywhere]">
        {problem.message}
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
