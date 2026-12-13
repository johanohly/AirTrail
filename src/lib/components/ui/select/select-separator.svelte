<script lang="ts">
  import { Separator } from '#lib/components/ui/separator/index.ts';
  import type { Separator as SeparatorPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: SeparatorPrimitive.RootProps = $props();
</script>

<Separator
  bind:ref
  class={cn('bg-muted -mx-1 my-1 h-px', className)}
  {...restProps}
/>
