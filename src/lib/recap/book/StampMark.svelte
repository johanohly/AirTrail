<script lang="ts">
  import type { Stop } from './data';
  import { INK, MONO, PAPER, RED } from './art';
  import type { stampSlots } from './slots';
  import Stamp from './Stamp.svelte';

  const {
    stop,
    i,
    year,
    at,
  }: {
    stop: Stop;
    /** Place on the page. */
    i: number;
    year: number;
    at: ReturnType<typeof stampSlots>[number];
  } = $props();

  const under = $derived(at.y + 64 * at.scale + 24);
  const city = $derived(
    stop.city.length > 22 ? stop.city.slice(0, 21) + '…' : stop.city,
  );
  const size = $derived(
    Math.min(17, (stop.first ? 250 : 300) / Math.max(12, city.length)),
  );
  const w = $derived(city.length * size * 0.602);
</script>

<Stamp
  code={stop.code}
  country={stop.country}
  name={stop.countryName}
  {year}
  {i}
  first={stop.first}
  x={at.x}
  y={at.y}
  scale={at.scale}
/>
<g class="city" font-family={MONO} font-weight="bold" font-size={size}>
  {#if stop.first}
    <text x={at.x - 24} y={under} fill={INK}>{city}</text>
    <rect
      x={at.x - 24 + w / 2 + 8}
      y={under - 14}
      width="40"
      height="19"
      rx="4"
      fill={RED}
    />
    <text x={at.x - 24 + w / 2 + 28} y={under} font-size="13" fill={PAPER}>
      New
    </text>
  {:else}
    <text x={at.x} y={under} fill={INK} opacity=".7">{city}</text>
  {/if}
</g>
