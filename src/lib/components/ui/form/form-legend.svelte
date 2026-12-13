<script lang="ts">
  import * as FormPrimitive from 'formsnap';

  import type { WithoutChild } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: WithoutChild<FormPrimitive.LegendProps> = $props();
</script>

<FormPrimitive.Legend
  bind:ref
  class={cn(
    'data-fs-error:text-destructive text-sm font-medium leading-none',
    className,
  )}
  {...restProps}
/>
