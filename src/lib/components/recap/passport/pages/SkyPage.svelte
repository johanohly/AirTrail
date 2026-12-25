<script lang="ts">
  import {
    type PassportData,
    INK,
    MONO,
    PAPER,
  } from '#lib/components/recap/passport/passport-design.ts';
  import { skyLegs } from '#lib/components/recap/passport/passport-layout.ts';
  import { recapName } from '#lib/components/recap/recap-url.ts';
  import { MONTHS } from '#lib/recap/recap-year.ts';

  import PageFrame from './PageFrame.svelte';
  import { samples, stars } from './sky-samples';

  const {
    data,
    part,
    h,
    no,
    share = false,
  }: {
    data: PassportData;
    /** Half of a spread, or the whole sky on one page. */
    part: 'left' | 'right' | 'whole';
    h: number;
    no: number | null;
    share?: boolean;
  } = $props();

  const uid = $props.id();
  const MARGIN = $derived(share ? 84 : 62);
  const across = $derived(part === 'whole' ? 540 : 1080);
  const legs = $derived(skyLegs(data.year));
  const shift = $derived(part === 'right' ? -540 : 0);
  const note = $derived(
    legs.length < data.year.legs.length
      ? `${legs.length} of ${data.year.legs.length} flights shown.`
      : 'Darkest at night, warm at sunrise and sunset.',
  );

  const flightBands = (top: number, height: number) => {
    const gap = Math.min(5, (height / legs.length) * 0.14);
    const weight = legs.map((l) => 70 + l.minutes);
    const sum = weight.reduce((a, b) => a + b, 0);
    const room = height - gap * (legs.length - 1);
    let y = top;
    let lastLabel = -Infinity;
    return legs.map((l, i) => {
      const label =
        (!i || legs[i - 1]!.month !== l.month) && y - lastLabel >= 16;
      if (label) lastLabel = y;
      const band = { l, label, y, h: (room * weight[i]!) / sum };
      y += band.h + gap;
      return { ...band, sky: samples(l) };
    });
  };
  // Codes need a line each. In a full year the months do instead.
  const LETTERS = 14.5;
  const lettering = (bands: { h: number }[]) =>
    Math.min(LETTERS, Math.min(...bands.map((b) => b.h)) * 1.2);
</script>

<PageFrame
  {data}
  {h}
  {no}
  {share}
  left={part === 'left'}
  title={recapName() ? 'The sky on the way' : 'The sky you flew through'}
>
  {#snippet children(b)}
    {@const bands = flightBands(b.y + 10, b.h - 44)}
    {@const letters = lettering(bands)}
    {@const width = across - MARGIN * 2}
    <defs>
      {#each bands as band, i (band.l.i)}
        <linearGradient
          id="{uid}h{i}"
          gradientUnits="userSpaceOnUse"
          x1={MARGIN}
          x2={MARGIN + width}
        >
          {#each band.sky as s (s.t)}<stop
              offset={s.t}
              stop-color={s.high}
            />{/each}
        </linearGradient>
        <linearGradient
          id="{uid}l{i}"
          gradientUnits="userSpaceOnUse"
          x1={MARGIN}
          x2={MARGIN + width}
        >
          {#each band.sky as s (s.t)}<stop
              offset={s.t}
              stop-color={s.low}
            />{/each}
        </linearGradient>
      {/each}
      <linearGradient id="{uid}fade" x2="0" y2="1">
        <stop stop-color="#fff" stop-opacity="0" />
        <stop offset=".45" stop-color="#fff" stop-opacity=".35" />
        <stop offset="1" stop-color="#fff" />
      </linearGradient>
      <mask id="{uid}low" maskContentUnits="objectBoundingBox">
        <rect width="1" height="1" fill="url(#{uid}fade)" />
      </mask>
    </defs>
    <g transform="translate({shift} 0)">
      {#each bands as band, i (band.l.i)}
        <rect
          x={MARGIN}
          y={band.y}
          {width}
          height={band.h}
          fill="url(#{uid}h{i})"
        />
        <rect
          x={MARGIN}
          y={band.y}
          {width}
          height={band.h}
          fill="url(#{uid}l{i})"
          mask="url(#{uid}low)"
        />
        {#each stars(band.l, Math.min(90, Math.round(band.h * (across / 540) * 0.9))) as s, j (j)}
          <circle
            cx={MARGIN + s.t * width}
            cy={band.y + s.y * band.h * 0.85}
            r={s.s * (across > 540 ? 0.72 : 0.6)}
            fill="#fff"
            opacity={s.on * 0.85}
          />
        {/each}
        {#if letters > 11}
          {@const mid = band.y + band.h / 2 + letters * 0.35}
          <g
            font-family={MONO}
            font-weight="bold"
            font-size={letters}
            fill={INK}
          >
            <text x={MARGIN - 9} y={mid} text-anchor="end">
              {band.l.from.code}
            </text>
            <text x={MARGIN + width + 9} y={mid} text-anchor="start">
              {band.l.to.code}
            </text>
          </g>
        {:else if band.label}
          <g font-family={MONO} font-weight="bold" font-size="14.5" fill={INK}>
            <text x={MARGIN - 9} y={band.y + 10} text-anchor="end">
              {MONTHS[band.l.month]!.slice(0, 3)}
            </text>
          </g>
        {/if}
      {/each}
      <rect
        x={MARGIN}
        y={b.y + 10}
        {width}
        height={b.h - 44}
        fill="none"
        stroke={PAPER}
        stroke-width="2"
      />
    </g>
    <text
      x={part === 'right' ? 540 - MARGIN : MARGIN}
      y={b.y + b.h - 11}
      text-anchor={part === 'right' ? 'end' : 'start'}
      font-family={MONO}
      font-size="12.5"
      fill={INK}
      opacity=".8"
    >
      {part === 'right' ||
      (part === 'whole' && legs.length < data.year.legs.length)
        ? note
        : 'One band per flight, takeoff to landing.'}
    </text>
  {/snippet}
</PageFrame>
