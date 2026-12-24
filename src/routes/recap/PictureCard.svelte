<script lang="ts">
  import { ArrowRight } from '@o7/icon/lucide';
  import { Button } from '#lib/components/ui/button/index.ts';

  import { openOffline } from './picture';

  let {
    label,
    sofar,
    src,
    href,
  }: {
    label: number;
    sofar: boolean;
    src?: string;
    href: string;
  } = $props();
</script>

<Button
  {href}
  data-sveltekit-preload-data="off"
  onclick={openOffline}
  variant="ghost"
  class="picture-card"
>
  {#if src}
    <img {src} alt="" />
  {:else}
    <span class="year" aria-hidden="true">{label}</span>
  {/if}
  <span class="flex-1 text-left">
    <strong class="block tracking-tight">
      Your {label}
      {sofar ? 'so far' : 'picture'}
    </strong>
    <span class="block font-normal opacity-85">Ready to post or save</span>
  </span>
  <ArrowRight />
</Button>

<style>
  :global(a.picture-card) {
    display: flex;
    width: calc(100% - 32px);
    height: 124px;
    margin: 12px 16px 8px;
    gap: 16px;
    padding: 14px;
    border-radius: 14px;
    background: #1f59dc;
    color: white;
    white-space: normal;
    line-height: 1.5;
  }
  :global(a.picture-card:hover) {
    background: #184fcf;
  }
  :global(a.picture-card:focus-visible) {
    outline: 2px solid white;
    outline-offset: -5px;
  }
  strong {
    font-size: 17px;
  }
  img,
  .year {
    flex: none;
    width: min(24vw, 108px);
  }
  img {
    aspect-ratio: 4 / 5;
    rotate: -5deg;
    translate: 0 22px;
    border-radius: 7px;
    box-shadow:
      0 0 0 1.5px white,
      0 8px 18px rgb(0 0 0 / 0.35);
  }
  .year {
    font-size: min(10vw, 40px);
    font-weight: 700;
    letter-spacing: -0.055em;
  }
  @media (min-width: 900px) {
    :global(a.picture-card) {
      width: 100%;
      height: 92px;
      margin: 14px 0 0;
      gap: 14px;
      padding: 12px;
      border-radius: 12px;
      font-size: 13px;
    }
    strong {
      font-size: 15px;
    }
    img,
    .year {
      width: 80px;
    }
    img {
      translate: 0 14px;
    }
    .year {
      font-size: 32px;
    }
  }
  @media (min-width: 900px) and (max-height: 790px) {
    :global(a.picture-card) {
      margin-top: 2px;
      height: 78px;
    }
    img {
      width: 68px;
      translate: 0 12px;
    }
  }
</style>
