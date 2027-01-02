<script lang="ts">
  import {
    INK,
    MONO,
    PAPER,
    RED,
  } from '#lib/components/recap/passport/passport-design.ts';
  import type { PassportAirport } from '#lib/components/recap/passport/passport-year.ts';

  import AirportStamp from './AirportStamp.svelte';
  import type { stampPositions } from './stamp-layout';

  const {
    stop,
    index,
    year,
    position,
  }: {
    stop: PassportAirport;
    /** Place on the page. */
    index: number;
    year: number;
    position: ReturnType<typeof stampPositions>[number];
  } = $props();

  const under = $derived(position.y + 64 * position.scale + 24);
  const city = $derived(
    stop.city.length > 22 ? stop.city.slice(0, 21) + '…' : stop.city,
  );
  const size = $derived(
    Math.min(17, (stop.first ? 250 : 300) / Math.max(12, city.length)),
  );
  const w = $derived(city.length * size * 0.602);
</script>

<AirportStamp
  code={stop.code}
  country={stop.country}
  name={stop.countryName}
  {year}
  {index}
  first={stop.first}
  x={position.x}
  y={position.y}
  scale={position.scale}
/>
<g class="city" font-family={MONO} font-weight="bold" font-size={size}>
  {#if stop.first}
    <text x={position.x - 24} y={under} fill={INK}>{city}</text>
    <rect
      x={position.x - 24 + w / 2 + 8}
      y={under - 14}
      width="40"
      height="19"
      rx="4"
      fill={RED}
    />
    <text
      x={position.x - 24 + w / 2 + 28}
      y={under}
      font-size="13"
      fill={PAPER}
    >
      New
    </text>
  {:else}
    <text x={position.x} y={under} fill={INK} opacity=".7">{city}</text>
  {/if}
</g>
