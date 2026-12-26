<script lang="ts">
  import { online } from 'svelte/reactivity/window';

  import { Button } from '#lib/components/ui/button/index.ts';

  import { openOffline } from './picture-options';

  let { label, src }: { label: number; src?: string } = $props();
</script>

<div class="grid justify-items-center gap-4 p-6">
  <h1>Share image</h1>
  {#if src}
    <img {src} class="max-h-[60dvh] rounded-lg" alt="Your {label} picture" />
    <Button href={src} download="AirTrail-{label}-post.png">Save image</Button>
  {:else}
    <p role="status">
      {!online.current
        ? 'Connect to the internet to draw your map.'
        : 'WebGL is needed to draw your map.'}
    </p>
  {/if}
  <Button
    variant="outline"
    href="?year={label}"
    data-sveltekit-preload-data={false}
    onclick={openOffline}
  >
    Back to your year
  </Button>
</div>
