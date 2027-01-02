<script lang="ts" generics="Item">
  import type { Snippet } from 'svelte';

  import { Button } from '#lib/components/ui/button/index.ts';

  /** A list that starts short, as a file can have thousands of problems. */
  let {
    items,
    noun,
    row,
  }: {
    items: readonly Item[];
    /** What the items are, in the plural. */
    noun: string;
    row: Snippet<[Item]>;
  } = $props();

  const SHOWN = 20;
  let showsAll = $state(false);
  const shown = $derived(showsAll ? items : items.slice(0, SHOWN));
</script>

<ul
  class={[
    'divide-y text-sm',
    showsAll && 'max-h-96 overflow-y-auto overscroll-contain',
  ]}
>
  {#each shown as item, index (index)}
    {@render row(item)}
  {/each}
</ul>
{#if items.length > shown.length}
  <Button
    variant="outline"
    size="sm"
    class="mt-2"
    onclick={() => (showsAll = true)}
  >
    Show all {items.length.toLocaleString()}
    {noun}
  </Button>
{/if}
