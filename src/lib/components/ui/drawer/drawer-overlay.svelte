<script lang="ts">
  import { getDrawerState } from './drawer.svelte';

  import {
    Dialog as DialogPrimitive,
    type WithoutChildrenOrChild,
  } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    style,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.OverlayProps> = $props();

  const state = getDrawerState();
</script>

<DialogPrimitive.Overlay
  bind:ref
  data-drawer-overlay=""
  data-dragging={state.isDraggingVisual ? '' : undefined}
  class={cn('fixed inset-0 z-50 bg-black/80', className)}
  style="{state.overlayStyleVars}{style ?? ''}"
  {...restProps}
/>
