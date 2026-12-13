<script lang="ts">
  import { Command as CommandPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: CommandPrimitive.SeparatorProps = $props();
</script>

<CommandPrimitive.Separator
  class={cn('bg-border -mx-1 h-px', className)}
  bind:ref
  {...restProps}
/>
