<script lang="ts">
  import {
    type PassportData,
    GOLD,
    MONO,
    SERIF,
  } from '#lib/components/recap/passport/passport-design.ts';

  import PassportBrand from './PassportBrand.svelte';

  const {
    data,
    h,
    closing = false,
  }: {
    data: PassportData;
    h: number;
    /** The one inside the back cover, which has nothing to say. */
    closing?: boolean;
  } = $props();
  const x = $derived(closing ? 0 : 8);
  const uid = $props.id();
</script>

<!-- The inside of the cover: the cloth folded in, and a sheet glued over it. -->
<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 548 {h + 16}"
  text-anchor="middle"
>
  <defs>
    <clipPath id="{uid}sheet">
      <rect {x} y="8" width="540" height={h} rx="10" />
    </clipPath>
  </defs>
  <rect width="548" height={h + 16} fill="#0d3431" />
  <g clip-path="url(#{uid}sheet)">
    <rect {x} y="8" width="540" height={h} fill="#1f4d47" />
    <g fill="none" stroke={GOLD} opacity=".2" stroke-width=".8">
      {#each Array(48) as _, i (i)}
        <ellipse
          cx={x + 270}
          cy={h * 0.33}
          rx="226"
          ry="132"
          transform="rotate({i * 3.75} {x + 270} {h * 0.33})"
        />
      {/each}
    </g>
  </g>
  <g transform="translate({x} {h * 0.33})">
    <circle cx="270" r="92" fill="#1f4d47" stroke={GOLD} stroke-width="1.2" />
    <circle
      cx="270"
      r="85"
      fill="none"
      stroke={GOLD}
      stroke-width="1"
      stroke-dasharray="1 5"
    />
    <PassportBrand y={0} color={GOLD} lines={false} />
  </g>
  {#if !closing}
    <g fill={GOLD}>
      {#each data.contents as c, i (c.title)}
        {@const y = h * 0.79 + (i - data.contents.length / 2) * 34 + 26}
        <text
          x="118"
          {y}
          text-anchor="start"
          font-family={SERIF}
          font-size="22"
        >
          {c.title}
        </text>
        <path
          d="M{136 + c.title.length * 11} {y - 5}H400"
          stroke={GOLD}
          stroke-dasharray="1.5 6"
          opacity=".7"
        />
        <text x="438" {y} text-anchor="end" font-family={MONO} font-size="19">
          {c.no}
        </text>
      {/each}
    </g>
  {/if}
</svg>
