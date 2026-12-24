<script lang="ts">
  import { X } from '@o7/icon/lucide';
  import { Button } from '#lib/components/ui/button/index.ts';

  import { openOffline } from './picture';

  let {
    label,
    src,
    href,
    close,
  }: {
    label: number;
    src?: string;
    href: string;
    close: () => void;
  } = $props();
</script>

<div class="finish" class:empty={!src}>
  <Button
    {href}
    data-sveltekit-preload-data="off"
    onclick={openOffline}
    variant="ghost"
    class="replay-picture"
  >
    {#if src}<img {src} alt="" />{/if}
    <span>Share your {label}</span>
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

<style>
  .finish {
    position: absolute;
    z-index: 3;
    bottom: 132px;
    right: 24px;
    width: max-content;
    animation: arrive 520ms cubic-bezier(0.18, 0.85, 0.25, 1) both;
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
  span,
  :global(button.dismiss-picture) {
    background: white;
    color: #0b1220;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  span {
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
  @keyframes arrive {
    from {
      opacity: 0;
      transform: translate(26px, -6px) rotate(7deg) scale(0.93);
    }
    55% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .finish {
      animation: none;
    }
  }
</style>
