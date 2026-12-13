<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: AlertDialogPrimitive.DescriptionProps = $props();
</script>

<AlertDialogPrimitive.Description
  bind:ref
  class={cn('text-muted-foreground text-sm', className)}
  {...restProps}
/>
