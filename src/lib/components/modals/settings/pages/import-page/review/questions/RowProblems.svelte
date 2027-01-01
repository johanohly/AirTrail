<script lang="ts">
  import LongList from './LongList.svelte';

  import type { RowProblem } from '#lib/import/model.ts';

  let { problems }: { problems: RowProblem[] } = $props();
</script>

<LongList items={problems} noun="problems">
  {#snippet row(problem)}
    <li
      class="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 py-2 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]"
    >
      <span class="font-medium tabular-nums">Row {problem.row}</span>
      <span class="text-muted-foreground text-pretty [overflow-wrap:anywhere]">
        {problem.message}
      </span>
    </li>
  {/snippet}
</LongList>
