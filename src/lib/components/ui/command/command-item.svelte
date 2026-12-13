<script lang="ts">
  import { Command as CommandPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: CommandPrimitive.ItemProps = $props();
</script>

<CommandPrimitive.Item
  class={cn(
    'aria-selected:bg-accent transition-colors aria-selected:text-accent-foreground relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-hidden data-disabled:pointer-events-none data-disabled:opacity-50',
    className,
  )}
  bind:ref
  {...restProps}
/>
