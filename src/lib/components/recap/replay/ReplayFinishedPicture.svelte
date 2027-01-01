<script lang="ts">
  import { X } from '@o7/icon/lucide';

  import { fly } from '#lib/components/recap/fly-transition.ts';
  import { whose } from '#lib/components/recap/recap-url.ts';
  import { openOffline } from '#lib/components/recap/share-picture/picture-options.ts';
  import { Button } from '#lib/components/ui/button/index.ts';

  let {
    finished,
    label,
    src,
    loading,
    href,
    close,
  }: {
    finished: boolean;
    label: number;
    src?: string;
    loading: boolean;
    href: string;
    close: () => void;
  } = $props();

  // It sets off while the map still moves back to the whole year, so that both
  // come to rest together. A picture still being drawn gets a little longer.
  let due = $state(false);
  let late = $state(false);
  $effect(() => {
    if (!finished) return;
    const timers = [
      setTimeout(() => {
        due = true;
      }, 500),
      setTimeout(() => {
        late = true;
      }, 3000),
    ];
    return () => {
      timers.forEach(clearTimeout);
      due = late = false;
    };
  });
  const shown = $derived(finished && due && (!!src || !loading || late));
</script>

<p class="sr-only" role="status">
  {shown ? `${whose()} ${label} picture is ready to share` : ''}
</p>
{#if shown}
  <div
    class="finish"
    class:empty={!src}
    in:fly={{ beyond: 160 }}
    out:fly={{ out: true, beyond: 160 }}
  >
    <Button
      {href}
      data-sveltekit-preload-data={false}
      onclick={openOffline}
      variant="ghost"
      class="replay-picture"
    >
      {#if src}<img {src} alt="" />{/if}
      <span class="label">
        Share <span class="truncate">{whose('your')}</span>
        {label}
      </span>
    </Button>
    <Button
      size="icon-sm"
      variant="ghost"
      class="dismiss-picture"
      aria-label="Close picture"
      onclick={close}
    >
      <X />
    </Button>
  </div>
{/if}

<style>
  .finish {
    position: absolute;
    z-index: 3;
    bottom: 132px;
    right: 24px;
    width: max-content;
    max-width: calc(100% - 84px);
  }
  :global(a.replay-picture) {
    display: flex;
    flex-direction: column;
    padding: 0;
    height: auto;
    gap: 12px;
    overflow: visible;
    background: transparent;
  }
  img {
    width: min(48vw, 216px, max(104px, calc((54dvh - 206px) * 0.8)));
    rotate: 2.5deg;
    border-radius: 9px;
    box-shadow:
      0 0 0 1px rgb(0 0 0 / 0.1),
      0 24px 50px -12px rgb(0 0 0 / 0.5);
  }
  .label,
  :global(button.dismiss-picture) {
    background: white;
    color: #0b1220;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .label {
    display: flex;
    gap: 4px;
    max-width: 100%;
    padding: 9px 16px;
    font-weight: 600;
    border-radius: 9px;
  }
  :global(button.dismiss-picture) {
    position: absolute;
    top: -8px;
    right: -12px;
    border-radius: 50%;
  }
  .empty {
    right: 60px;
  }
  .empty :global(button) {
    top: 3px;
    right: -40px;
  }
  @media (min-width: 900px) {
    .finish {
      bottom: 150px;
      right: 64px;
    }
    img {
      width: 270px;
    }
  }
</style>
