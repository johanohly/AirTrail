<script lang="ts">
  import { ChevronLeft, ChevronRight, Share, X } from '@o7/icon/lucide';

  import { Button } from '#lib/components/ui/button/index.ts';

  let {
    single,
    position,
    total,
    where,
    turnTo,
    onclose,
    onshare,
    canShare,
  }: {
    single: boolean;
    position: number;
    total: number;
    where: string;
    turnTo: (page: number) => void;
    onclose?: () => void;
    onshare: () => void;
    canShare: boolean;
  } = $props();
</script>

<div class="bar" class:single>
  <Button
    variant="outline"
    size="icon"
    class="rounded-full"
    aria-label={position === 1 && !single
      ? 'Close the passport'
      : 'Previous page'}
    disabled={position === 0}
    onclick={() => turnTo(position - 1)}
  >
    <ChevronLeft />
  </Button>
  <span class="where text-muted-foreground tabular-nums">{where}</span>
  <Button
    variant="outline"
    size="icon"
    class="rounded-full"
    aria-label="Next page"
    disabled={position === total}
    onclick={() => turnTo(position + 1)}
  >
    <ChevronRight />
  </Button>
  <span class="grow"></span>
  <Button variant="outline" disabled={!canShare} onclick={onshare}>
    <Share size={16} />
    {single ? 'Share' : 'Share page'}
  </Button>
  {#if onclose}
    <Button
      variant="ghost"
      size="icon"
      aria-label="Close passport"
      onclick={onclose}
    >
      <X size={20} />
    </Button>
  {/if}
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 46px;
    font-size: 14px;
  }
  .bar :global(button) {
    flex: none;
  }
  .single.bar {
    gap: 6px;
    margin-top: 34px;
  }
  .where {
    min-width: 142px;
    text-align: center;
  }
  .single.bar .where {
    min-width: 88px;
  }
  .grow {
    flex: 1;
  }
</style>
