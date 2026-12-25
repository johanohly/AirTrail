<script lang="ts">
  import { X } from '@o7/icon/lucide';
  import type { Snippet } from 'svelte';

  import * as Dialog from './index.js';

  import {
    Dialog as DialogPrimitive,
    type WithoutChildrenOrChild,
  } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    closeButton = true,
    closeButtonDisabled = false,
    onClose,
    onOverlayClick,
    overlayClass,
    overlayStyle,
    children,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.ContentProps> & {
    closeButton?: boolean;
    closeButtonDisabled?: boolean;
    onClose?: () => void;
    onOverlayClick?: (event: MouseEvent) => void;
    overlayClass?: string;
    overlayStyle?: string;
    children: Snippet;
  } = $props();
</script>

<Dialog.Portal>
  <Dialog.Overlay
    class={overlayClass}
    style={overlayStyle}
    onclick={onOverlayClick}
  />
  <DialogPrimitive.Content
    bind:ref
    class={cn(
      'bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=closed]:fill-mode-forwards data-[state=closed]:pointer-events-none! data-[state=open]:zoom-in-95 fixed left-[50%] top-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] p-6 gap-4 sm:rounded-lg shadow-lg duration-200',
      className,
    )}
    {...restProps}
  >
    {@render children?.()}
    {#if closeButton}
      {#if onClose}
        <button
          type="button"
          disabled={closeButtonDisabled}
          onclick={onClose}
          class="absolute right-4 top-4 text-muted-foreground hover:bg-hover rounded-full p-2 transition-all duration-75 focus:outline-hidden"
        >
          <X size="20" />
          <span class="sr-only">Close</span>
        </button>
      {:else}
        <DialogPrimitive.Close
          disabled={closeButtonDisabled}
          class="absolute right-4 top-4 text-muted-foreground hover:bg-hover rounded-full p-2 transition-all duration-75 focus:outline-hidden"
        >
          <X size="20" />
          <span class="sr-only">Close</span>
        </DialogPrimitive.Close>
      {/if}
    {/if}
  </DialogPrimitive.Content>
</Dialog.Portal>
