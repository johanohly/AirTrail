<script lang="ts">
  import type { Snippet } from 'svelte';

  import { cn } from '#lib/utils/index.ts';

  let {
    class: className,
    children,
  }: {
    class?: string;
    children: Snippet;
  } = $props();
</script>

<div class={cn('flex items-center w-full', className)}>
  <div class="h-px w-full rounded-full bg-zinc-300 dark:bg-zinc-800"></div>
  <div class="text-gray-600 uppercase w-fit dark:text-gray-300 text-nowrap">
    {@render children()}
  </div>
  <div class="h-px w-full rounded-full bg-zinc-300 dark:bg-zinc-800"></div>
</div>
