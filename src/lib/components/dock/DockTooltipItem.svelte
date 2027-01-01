<script lang="ts">
  import DockItem from './DockItem.svelte';

  import * as Tooltip from '#lib/components/ui/tooltip/index.ts';

  let {
    item,
  }: {
    item: {
      label: string;
      icon: any;
      id?: string;
      testId?: string;
      onClick?: () => void;
    };
  } = $props();
</script>

<DockItem>
  <Tooltip.Root delayDuration={0}>
    <Tooltip.Trigger
      id={item.id}
      data-testid={item.testId}
      onclick={item.onClick}
      aria-label={item.label}
      class="hover:bg-zinc-200/80 dark:hover:bg-zinc-800/80 transition-all duration-200 rounded-full p-3 mx-0"
    >
      <item.icon />
    </Tooltip.Trigger>
    <Tooltip.Content sideOffset={8}>
      <p>{item.label}</p>
    </Tooltip.Content>
  </Tooltip.Root>
</DockItem>
