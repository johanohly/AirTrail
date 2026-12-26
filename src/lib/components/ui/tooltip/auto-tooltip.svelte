<script lang="ts">
  import * as Tooltip from '#lib/components/ui/tooltip/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let { text, class: className }: { text: string; class?: string } = $props();
  let open = $state(false);

  let trigger: HTMLParagraphElement;
  $effect(() => {
    if (open) {
      if (trigger.scrollWidth <= trigger.clientWidth) {
        open = false;
      }
    }
  });
</script>

<Tooltip.Root bind:open delayDuration={0}>
  <Tooltip.Trigger
    class={cn('text-left', { 'select-text cursor-text': !open })}
  >
    <p bind:this={trigger} class={className}>{text}</p>
  </Tooltip.Trigger>
  <Tooltip.Content>
    {text}
  </Tooltip.Content>
</Tooltip.Root>
