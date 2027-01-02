<script lang="ts">
  import type { Snippet } from 'svelte';

  import {
    type Box,
    type PassportData,
    INK,
    MONO,
    PAPER,
    SERIF,
  } from '#lib/components/recap/passport/passport-design.ts';

  import PassportBrand from './PassportBrand.svelte';

  const {
    data,
    h,
    title,
    no,
    left = false,
    share = false,
    pattern = 'rosette',
    foot = true,
    bare = false,
    label,
    children,
  }: {
    data: PassportData;
    h: number;
    title: string;
    no: number | null;
    /** A left page has its number and title at the other side. */
    left?: boolean;
    /** On its own as an image, with a frame and what book it is from. */
    share?: boolean;
    pattern?: 'rosette' | 'waves' | 'chart';
    /** Off where the foot of the page is used for something else. */
    foot?: boolean;
    /** The empty side of a sheet that is printed on one side. */
    bare?: boolean;
    label?: string;
    children: Snippet<[Box]>;
  } = $props();

  const uid = $props.id();
  const year = $derived(data.year.label);
  const tall = $derived(h > 800);
  const shareHeader = $derived(tall ? 262 : 172);
  const shareFooter = $derived(tall ? 96 : 60);
  const top = $derived(share ? shareHeader : 72);
  const bottom = $derived.by(() => {
    if (!share) return 58;
    return foot ? shareFooter : 14;
  });
  const box = $derived<Box>({
    x: share ? 46 : 30,
    y: top,
    w: share ? 448 : 480,
    h: h - top - (foot || share ? bottom : 0),
  });
  const upper = $derived(title.toUpperCase());
  const outer = $derived(left ? 30 : 510);
  const inner = $derived(left ? 510 : 30);
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 540 {h}"
  text-anchor="middle"
  role="img"
  aria-label={label}
>
  <defs>
    <radialGradient
      id="{uid}fibre"
      gradientUnits="userSpaceOnUse"
      cx="378"
      cy={h * 0.2}
      r="6"
      spreadMethod="repeat"
    >
      <stop stop-color="#887546" stop-opacity=".07" />
      <stop offset=".2" stop-color="#887546" stop-opacity=".07" />
      <stop offset=".24" stop-color="#887546" stop-opacity="0" />
    </radialGradient>
    <clipPath id="{uid}page"><rect width="540" height={h} /></clipPath>
  </defs>
  <rect width="540" height={h} fill={PAPER} />
  <rect width="540" height={h} fill="url(#{uid}fibre)" />
  <g
    stroke={INK}
    fill="none"
    opacity=".1"
    stroke-width=".75"
    clip-path="url(#{uid}page)"
  >
    {#if pattern === 'rosette'}
      {#each Array(70) as _, i (i)}
        <ellipse
          cx="270"
          cy={h / 2}
          rx="325"
          ry={h * 0.24}
          transform="rotate({i * 2.571} 270 {h / 2})"
        />
      {/each}
    {:else if pattern === 'waves'}
      {#each Array(34) as _, i (i)}
        <path
          d="M-60 {i * (h / 30) - 20}q75 -46 150 0t150 0t150 0t150 0t150 0"
          transform="translate({(i % 5) * -13} 0)"
        />
        <path
          d="M-60 {i * (h / 30) - 20}q75 46 150 0t150 0t150 0t150 0t150 0"
          transform="translate({(i % 5) * -13} 0)"
        />
      {/each}
    {:else}
      {#each Array(26) as _, i (i)}
        <ellipse cx="270" cy={h / 2} rx={i * 26} ry={h * 0.75} />
        <path
          d="M-10 {(i * h) / 24}Q270 {(i * h) / 24 + (i - 12) * 9} 550 {(i *
            h) /
            24}"
        />
      {/each}
    {/if}
  </g>

  {#if share}
    <g stroke={INK} fill="none">
      <rect
        x="14"
        y="14"
        width="512"
        height={h - 28}
        stroke-width="2"
        rx="16"
      />
      <rect
        x="20"
        y="20"
        width="500"
        height={h - 40}
        stroke-width=".8"
        rx="11"
      />
    </g>
    <PassportBrand y={tall ? 92 : 53} color={INK} />
    <g fill={INK}>
      <text
        x="270"
        y={tall ? 186 : 117}
        font-family={SERIF}
        font-size={tall ? 72 : 62}
        letter-spacing="-3.4"
      >
        Passport <tspan font-style="italic">{year}</tspan>
      </text>
      <text
        x="270"
        y={tall ? 230 : 149}
        font-family={MONO}
        font-size="15"
        font-weight="bold"
        letter-spacing="1.9"
      >
        {upper}
      </text>
    </g>
  {:else if !bare}
    <g
      fill={INK}
      font-family={MONO}
      font-size="12.5"
      font-weight="bold"
      letter-spacing="1.3"
    >
      <text x={outer} y="42" text-anchor={left ? 'start' : 'end'}>{upper}</text>
      <text x={inner} y="42" text-anchor={left ? 'end' : 'start'}>
        AIRTRAIL / {year}
      </text>
    </g>
    <path d="M30 56H510" stroke={INK} opacity=".3" />
    {#if foot}
      <path d="M30 {h - 48}H510" stroke={INK} opacity=".3" />
      <text
        x={outer}
        y={h - 25}
        text-anchor={left ? 'start' : 'end'}
        fill={INK}
        font-family={SERIF}
        font-size="19"
      >
        {no}
      </text>
    {/if}
  {/if}
  {@render children(box)}
</svg>
