<script lang="ts" module>
  import type { AppSource } from '#lib/import/sources/sources.ts';

  /** For app icons that are too small or too wide to fill the tile. */
  const INSETS: Partial<Record<AppSource, string>> = {
    openflights: 'size-[55%]',
    jetlog: 'size-[80%]',
    jetlovers: 'w-[72%]',
  };
</script>

<script lang="ts">
  import { Table2, TowerControl } from '@o7/icon/lucide';

  import { asset } from '$app/paths';
  import type { SourceValue } from '#lib/import/sources/sources.ts';
  import { cn } from '#lib/utils/index.ts';

  let { source, class: className }: { source: SourceValue; class?: string } =
    $props();
</script>

<span
  aria-hidden="true"
  class={cn(
    'relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[22.5%] bg-muted after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-black/10 dark:after:border-white/10',
    source === 'jetlovers' && 'bg-zinc-900',
    source === 'csv' && 'bg-emerald-600 text-white',
    source === 'airtrail' && 'bg-[#3c83f6] text-white',
    className,
  )}
>
  {#if source === 'csv'}
    <Table2 strokeWidth={2.25} class="size-[58%]" />
  {:else if source === 'airtrail'}
    <TowerControl class="size-[70%]" />
  {:else}
    <img
      src={asset(`source-icons/${source}.png`)}
      alt=""
      class={cn('object-contain', INSETS[source] ?? 'size-full')}
    />
  {/if}
</span>
