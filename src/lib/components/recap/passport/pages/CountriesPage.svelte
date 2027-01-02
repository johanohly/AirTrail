<script lang="ts">
  import {
    type PassportData,
    type Box,
    INK,
    MONO,
    PAPER,
    RED,
    SANS,
    SERIF,
  } from '#lib/components/recap/passport/passport-design.ts';
  import type { CountryCell } from '#lib/components/recap/passport/passport-layout.ts';
  import { convertDistance } from '#lib/utils/preferences/index.ts';

  import PageFrame from './PageFrame.svelte';
  import { outline, placeCodes, scaleBar } from './country-outlines';

  const {
    data,
    cells,
    h,
    no,
    left,
    share = false,
  }: {
    data: PassportData;
    cells: CountryCell[];
    h: number;
    no: number | null;
    left: boolean;
    share?: boolean;
  } = $props();
  const uid = $props.id();

  const arrangeCells = (b: Box) => {
    let y = b.y;
    let col = 0;
    const row = b.h / 2;
    return cells.map((cell) => {
      const box: Box = {
        x: b.x + (cell.size === 'quarter' ? col * (b.w / 2) : 0),
        y,
        w: cell.size === 'quarter' ? b.w / 2 : b.w,
        h: cell.size === 'full' ? b.h : row,
      };
      if (cell.size === 'quarter' && col === 0) col = 1;
      else {
        col = 0;
        y += row;
      }
      return { cell, box };
    });
  };

  const capacity = (cell: CountryCell) =>
    ({ full: 12, half: 7, quarter: 2 })[cell.size];
  const cellLayout = (cell: CountryCell, b: Box) => {
    const names = Math.min(capacity(cell), cell.stops.length);
    const noteHeight = cell.size === 'quarter' ? 28 : 20;
    const note = cell.stops.every((stop) => stop.transit) ? noteHeight : 0;
    if (cell.size === 'half')
      return {
        name: Math.min(29, 300 / cell.name.length + 3),
        mapBox: { x: b.x + 178, y: b.y + 16, w: b.w - 192, h: b.h - 40 },
        code: 16,
      };
    if (cell.size === 'full') {
      const head = 60 + note + Math.ceil(names / 2) * 25;
      return {
        name: Math.min(38, 720 / cell.name.length),
        mapBox: { x: b.x + 24, y: b.y + head, w: b.w - 48, h: b.h - head - 34 },
        code: 19,
      };
    }
    const head = 40 + note + names * 19;
    return {
      name: Math.min(23, 330 / cell.name.length),
      mapBox: { x: b.x + 14, y: b.y + head, w: b.w - 28, h: b.h - head - 32 },
      code: 14,
    };
  };
  const cut = (text: string, max: number) =>
    text.length > max ? `${text.slice(0, max - 1)}.` : text;
</script>

<PageFrame {data} {h} {no} {left} {share} title="Countries" pattern="chart">
  {#snippet children(b)}
    <defs>
      <pattern
        id="{uid}hatch"
        width="5"
        height="5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(-38)"
      >
        <path d="M0 2.5H5" stroke={INK} stroke-width="1" opacity=".34" />
      </pattern>
    </defs>
    {#each arrangeCells(b) as { cell, box }, i (cell.country)}
      {@const layout = cellLayout(cell, box)}
      {@const lineHeight = cell.size === 'quarter' ? 19 : 25}
      {@const shape = outline(
        cell.country,
        cell.stops,
        layout.mapBox.w - 36,
        layout.mapBox.h - 12,
      )}
      {@const mx = layout.mapBox.x + layout.mapBox.w / 2}
      {@const my = layout.mapBox.y + layout.mapBox.h / 2}
      {#if i && box.x === b.x}
        <path d="M{b.x} {box.y}H{b.x + b.w}" stroke={INK} opacity=".3" />
      {/if}
      {#if box.x > b.x}
        <path
          d="M{box.x} {box.y + 14}V{box.y + box.h - 14}"
          stroke={INK}
          opacity=".2"
        />
      {/if}

      <g transform="translate({mx} {my})">
        {#if shape}
          {#if shape.islands}
            {@const r = Math.min(layout.mapBox.w, layout.mapBox.h) / 2}
            <circle {r} fill={PAPER} opacity=".7" />
            <circle
              {r}
              fill="none"
              stroke={INK}
              stroke-width="1.4"
              stroke-dasharray="2 5"
            />
          {/if}
          <path
            d={shape.d}
            fill={PAPER}
            stroke={PAPER}
            stroke-width="6"
            stroke-linejoin="round"
          />
          <path
            d={shape.d}
            fill={shape.islands ? INK : `url(#${uid}hatch)`}
            stroke={INK}
            stroke-width={shape.islands ? 4 : 1.7}
            stroke-linejoin="round"
          />
          {#each placeCodes(shape.spots, layout.code) as s (s.stop.id)}
            <circle
              cx={s.x}
              cy={s.y}
              r={layout.code * 0.38}
              fill={s.stop.first ? RED : INK}
              stroke={PAPER}
              stroke-width="2.4"
            />
            {#if s.label}<text
                x={s.tx}
                y={s.ty + layout.code * 0.36}
                font-family={SANS}
                font-weight="900"
                font-size={layout.code}
                fill={s.stop.first ? RED : INK}
                stroke={PAPER}
                stroke-width="4"
                stroke-linejoin="round"
                paint-order="stroke"
              >
                {s.stop.code}
              </text>{/if}
          {/each}
        {:else}
          <circle
            r={Math.min(layout.mapBox.w, layout.mapBox.h) * 0.36}
            fill="url(#{uid}hatch)"
            stroke={INK}
            stroke-width="1.7"
          />
          <text
            y="14"
            font-family={SERIF}
            font-size="44"
            font-weight="bold"
            fill={INK}
          >
            {cell.country}
          </text>
        {/if}
      </g>

      {#if shape}
        {@const bar = scaleBar(convertDistance(shape.km, data), 74)}
        {@const x = layout.mapBox.x + layout.mapBox.w - bar.w}
        {@const y = box.y + box.h - 14}
        <g opacity=".7">
          <path
            d="M{x} {y - 5}V{y}H{x + bar.w}V{y - 5}"
            fill="none"
            stroke={INK}
            stroke-width="1.3"
          />
          <text
            x={x - 7}
            y={y + 1}
            text-anchor="end"
            font-family={MONO}
            font-size="11"
            fill={INK}
          >
            {bar.distance.toLocaleString(undefined, {
              maximumFractionDigits: 4,
            })}
            {data.distanceUnit}
          </text>
        </g>
      {/if}

      <g fill={INK} text-anchor="start">
        <text
          x={box.x + (box.x > b.x ? 14 : 0)}
          y={box.y + (cell.size === 'full' ? 46 : 34)}
          font-family={SERIF}
          font-weight="bold"
          font-size={layout.name}
          letter-spacing="-.5"
        >
          {cell.name}
        </text>
        <g font-family={MONO} font-size={cell.size === 'quarter' ? 12.5 : 14}>
          {#each cell.stops.slice(0, capacity(cell)) as s, j (s.id)}
            {@const step = cell.size === 'quarter' ? 19 : 25}
            {@const col = cell.size === 'full' ? j % 2 : 0}
            {@const row = cell.size === 'full' ? Math.floor(j / 2) : j}
            <text
              x={box.x + (box.x > b.x ? 14 : 0) + col * 235}
              y={box.y + (cell.size === 'full' ? 76 : 57) + row * step}
            >
              {#if j === capacity(cell) - 1 && cell.stops.length > capacity(cell)}+
                {cell.stops.length - j} more{:else}<tspan
                  font-weight="bold"
                  fill={s.first ? RED : INK}
                >
                  {s.code}
                </tspan>
                <tspan dx="4">
                  {cut(s.city, cell.size === 'half' ? 15 : 19)}
                </tspan>{/if}
            </text>
          {/each}
          {#if cell.stops.every((s) => s.transit)}
            {@const count = Math.min(capacity(cell), cell.stops.length)}
            <text
              x={box.x + (box.x > b.x ? 14 : 0)}
              y={box.y +
                (cell.size === 'full'
                  ? 82 + Math.ceil(count / 2) * 25
                  : 63 + count * lineHeight)}
              font-size="12"
              opacity=".75"
            >
              Changed planes only
            </text>
          {/if}
        </g>
      </g>
    {/each}
  {/snippet}
</PageFrame>
