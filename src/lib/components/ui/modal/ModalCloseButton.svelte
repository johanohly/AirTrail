<script lang="ts">
  import { X } from '@o7/icon';

  import { getModalContext } from './Modal.svelte';

  import { cn } from '#lib/utils/index.ts';

  let { class: className }: { class?: string } = $props();

  const ctx = getModalContext();
</script>

<!-- For a modal that pins its own header: the dialog's built-in button sits in
     the scrolling content and scrolls away with it. -->
<button
  type="button"
  onclick={ctx.closeModal}
  disabled={ctx.isBusy()}
  class={cn(
    'text-muted-foreground hover:bg-hover rounded-full p-2 transition-all duration-75 focus:outline-hidden',
    className,
  )}
>
  <X size={20} />
  <span class="sr-only">Close</span>
</button>
