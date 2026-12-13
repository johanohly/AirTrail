<script lang="ts">
  import { Calendar as CalendarPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: CalendarPrimitive.HeaderProps = $props();
</script>

<CalendarPrimitive.Header
  bind:ref
  class={cn(
    'relative flex w-full items-center justify-between pt-1',
    className,
  )}
  {...restProps}
/>
