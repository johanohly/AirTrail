<script lang="ts">
  import { ArrowRight } from '@o7/icon/lucide';

  import { whose } from '#lib/components/recap/recap-url.ts';
  import { Button } from '#lib/components/ui/button/index.ts';

  import { openOffline } from './picture-options';

  let {
    label,
    sofar,
    src,
    loading,
    href,
  }: {
    label: number;
    sofar: boolean;
    src?: string;
    loading: boolean;
    href: string;
  } = $props();
</script>

<Button
  {href}
  data-sveltekit-preload-data={false}
  onclick={openOffline}
  variant="ghost"
  class="picture-card"
>
  <span class="picture" class:loading={loading && !src} aria-hidden="true">
    {#if src}
      <img {src} alt="" />
    {:else if !loading}
      <span class="year">{label}</span>
    {/if}
  </span>
  <span class="min-w-0 flex-1 text-left">
    <strong class="flex flex-wrap gap-x-1 tracking-tight">
      <span class="max-w-full truncate">{whose()}</span>
      <span>{label} {sofar ? 'so far' : 'picture'}</span>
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
  .picture {
    flex: none;
    position: relative;
    width: min(24vw, 108px);
    aspect-ratio: 4 / 5;
    rotate: -5deg;
    translate: 0 22px;
    border-radius: 7px;
    overflow: hidden;
    container-type: inline-size;
    background: #3f7af2;
    box-shadow:
      0 0 0 1.5px white,
      0 8px 18px rgb(0 0 0 / 0.35);
  }
  .loading {
    animation: wait 1.4s ease-in-out infinite alternate;
  }
  img {
    width: 100%;
    animation: develop 0.35s ease-out;
  }
  .year {
    position: absolute;
    inset: auto 0 12%;
    text-align: center;
    font-size: 38cqw;
    line-height: 1;
    font-weight: 700;
    letter-spacing: -0.055em;
  }
  @keyframes wait {
    from {
      background: #2f68e6;
    }
    to {
      background: #5b91fa;
    }
  }
  @keyframes develop {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .loading,
    img {
      animation: none;
    }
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
    .picture {
      width: 80px;
      translate: 0 14px;
    }
  }
  @media (min-width: 900px) and (max-height: 790px) {
    :global(a.picture-card) {
      margin-top: 2px;
      height: 78px;
    }
    .picture {
      width: 68px;
      translate: 0 12px;
    }
  }
</style>
