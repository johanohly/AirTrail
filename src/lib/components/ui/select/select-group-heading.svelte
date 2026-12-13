<script lang="ts">
  import { Select as SelectPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: SelectPrimitive.GroupHeadingProps = $props();
</script>

<SelectPrimitive.GroupHeading
  bind:ref
  class={cn('py-1.5 pl-8 pr-2 text-sm font-semibold', className)}
  {...restProps}
/>
