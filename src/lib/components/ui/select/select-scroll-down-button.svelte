<script lang="ts">
  import { ChevronDown } from '@o7/icon/lucide';

  import {
    Select as SelectPrimitive,
    type WithoutChildrenOrChild,
  } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: WithoutChildrenOrChild<SelectPrimitive.ScrollDownButtonProps> = $props();
</script>

<SelectPrimitive.ScrollDownButton
  bind:ref
  class={cn('flex cursor-default items-center justify-center py-1', className)}
  {...restProps}
>
  <ChevronDown class="size-4" />
</SelectPrimitive.ScrollDownButton>
