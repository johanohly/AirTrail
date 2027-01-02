<script lang="ts">
  import { ChevronDown, CircleAlert } from '@o7/icon/lucide';
  import type { Snippet } from 'svelte';
  import { slide } from 'svelte/transition';

  import { unfold } from '../unfold';

  import { cn } from '#lib/utils/index.ts';

  let {
    title,
    note,
    isWarning = false,
    children,
  }: {
    title: string;
    note?: string;
    isWarning?: boolean;
    children: Snippet;
  } = $props();

  let isOpen = $state(false);
</script>

<div>
  <button
    type="button"
    class="flex w-full items-center gap-3 p-4 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    aria-expanded={isOpen}
    onclick={() => (isOpen = !isOpen)}
  >
    {#if isWarning}
      <CircleAlert
        size={18}
        class="shrink-0 text-amber-600 dark:text-amber-500"
      />
    {:else}
      <span class="flex w-[18px] shrink-0 justify-center" aria-hidden="true">
        <span class="size-2 rounded-full bg-muted-foreground/40"></span>
      </span>
    {/if}
    <span class="flex-1">
      <span class="font-medium tabular-nums">{title}</span>
      {#if note}
        <span class="block text-xs text-muted-foreground">{note}</span>
      {/if}
    </span>
    <ChevronDown
      size={16}
      class={cn(
        'text-muted-foreground transition-transform motion-reduce:transition-none',
        isOpen && 'rotate-180',
      )}
    />
  </button>
  {#if isOpen}
    <div transition:slide={unfold()} class="px-4 pb-3 sm:pl-11">
      {@render children()}
    </div>
  {/if}
</div>
