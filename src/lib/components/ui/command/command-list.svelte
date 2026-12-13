<script lang="ts">
  import { Command as CommandPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: CommandPrimitive.ListProps = $props();
</script>

<CommandPrimitive.List
  class={cn(
    'max-h-[300px] scroll-py-1 overflow-y-auto overflow-x-hidden',
    className,
  )}
  {...restProps}
  bind:ref
/>
