<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    level = 3,
    ...restProps
  }: AlertDialogPrimitive.TitleProps = $props();
</script>

<AlertDialogPrimitive.Title
  bind:ref
  class={cn('text-lg font-semibold', className)}
  {level}
  {...restProps}
/>
