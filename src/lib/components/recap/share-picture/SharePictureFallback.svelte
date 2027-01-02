<script lang="ts">
  import { online } from 'svelte/reactivity/window';

  import { recapQuery, whose } from '#lib/components/recap/recap-url.ts';
  import { Button } from '#lib/components/ui/button/index.ts';

  import { openOffline } from './picture-options';

  let { label, src }: { label: number; src?: string } = $props();
</script>

<div class="grid justify-items-center gap-4 p-6">
  <h1>Share image</h1>
  {#if src}
    <img
      {src}
      class="max-h-[60dvh] rounded-lg"
      alt="{whose()} {label} picture"
    />
    <Button href={src} download="AirTrail-{label}-post.png">Save image</Button>
  {:else}
    <p role="status">
      {!online.current
        ? `Connect to the internet to draw ${whose('your')} map.`
        : `WebGL is needed to draw ${whose('your')} map.`}
    </p>
  {/if}
  <Button
    variant="outline"
    href={recapQuery(label)}
    data-sveltekit-preload-data={false}
    onclick={openOffline}
  >
    Back to {whose('your')} year
  </Button>
</div>
