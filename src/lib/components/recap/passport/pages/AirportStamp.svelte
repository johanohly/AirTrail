<script lang="ts">
  import {
    INK,
    INKS,
    MONO,
    PLANE,
    SANS,
  } from '#lib/components/recap/passport/passport-design.ts';

  const {
    code,
    country,
    name,
    year,
    index,
    first,
    x = 0,
    y = 0,
    scale = 1,
  }: {
    code: string;
    country: string;
    name: string;
    year: number;
    /** Place on the page, which sets the shape, tilt and ink. */
    index: number;
    /** A return visit gets a plain stamp in the passport's own ink. */
    first: boolean;
    x?: number;
    y?: number;
    scale?: number;
  } = $props();

  const ink = $derived(first ? INKS[index % 6]! : INK);
</script>

<g
  transform={'translate(' +
    x +
    ' ' +
    y +
    ') rotate(' +
    [-9, 6, 5, -7, -4, 8][index] +
    ') scale(' +
    scale +
    ')'}
  fill={ink}
  font-family={MONO}
  font-weight="bold"
>
  <g stroke={ink} fill="none">
    {#if index % 3 === 0}
      <ellipse rx="101" ry="62" stroke-width="3" /><ellipse
        rx="95"
        ry="56"
        stroke-width="1.4"
      />
      <ellipse rx="90" ry="51" stroke-width="1.5" stroke-dasharray="1 4" />
    {:else if index % 3 === 1}
      <rect x="-94" y="-56" width="188" height="112" rx="14" stroke-width="3" />
      <rect
        x="-88"
        y="-50"
        width="176"
        height="100"
        rx="10"
        stroke-width="1.3"
      />
      <path d="M-86 -24H86M-86 24H86" stroke-width="1.5" />
    {:else}
      <path
        d="M-99 -37L-77 -58H77L99 -37V37L77 58H-77L-99 37Z"
        stroke-width="3"
      />
      <path
        d="M-93 -34L-74 -52H74L93 -34V34L74 52H-74L-93 34Z"
        stroke-width="1.5"
      />
      <path d="M-76 -28H76M-76 28H76" stroke-dasharray="3 3" />
    {/if}
  </g>
  <path d={PLANE} transform="translate(0 -36) scale(.56) rotate(45)" />
  <text font-size="12" x="-35" y="-32">{year}</text><text
    x="35"
    y="-32"
    font-size="12"
  >
    {country}
  </text>
  <text
    y="16"
    font-family={SANS}
    font-weight="900"
    font-size={Math.min(46, 170 / code.length)}
    letter-spacing="2"
  >
    {code}
  </text>
  <text
    y="42"
    font-size={Math.min(12, 169 / Math.min(24, name.length))}
    letter-spacing=".55"
  >
    {name.length > 24
      ? name.slice(0, 23).toUpperCase() + '…'
      : name.toUpperCase()}
  </text>
</g>
