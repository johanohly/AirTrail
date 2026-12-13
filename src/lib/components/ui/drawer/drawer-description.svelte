<script lang="ts">
  import type { Snippet } from 'svelte';

  import {
    Dialog as DialogPrimitive,
    type WithoutChildrenOrChild,
  } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.DescriptionProps> & {
    children?: Snippet;
  } = $props();
</script>

<DialogPrimitive.Description
  bind:ref
  class={cn('text-muted-foreground text-sm', className)}
  {...restProps}
>
  {@render children?.()}
</DialogPrimitive.Description>
