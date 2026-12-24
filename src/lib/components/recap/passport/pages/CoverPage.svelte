<script lang="ts">
  import {
    GOLD,
    MONO,
    PLANE,
    SERIF,
  } from '#lib/components/recap/passport/passport-design.ts';

  import PassportBrand from './PassportBrand.svelte';

  const { label: year, soFar = false }: { label: number; soFar?: boolean } =
    $props();
  const uid = $props.id();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 360 470"
  preserveAspectRatio="none"
  fill={GOLD}
  text-anchor="middle"
>
  <defs>
    <linearGradient id="{uid}cloth" x2="1" y2=".7">
      <stop stop-color="#285851" /><stop offset=".85" stop-color="#0a2e2b" />
    </linearGradient>
    <linearGradient id="{uid}spine">
      <stop stop-color="#081d1c" /><stop offset=".02" stop-color="#28514a" />
      <stop offset=".04" stop-color="#092a29" />
      <stop offset=".07" stop-color="#092a29" stop-opacity="0" />
    </linearGradient>
    <radialGradient
      id="{uid}grain"
      gradientUnits="userSpaceOnUse"
      cx="108"
      cy="94"
      r="3"
      spreadMethod="repeat"
    >
      <stop stop-color="#fff" stop-opacity=".035" />
      <stop offset=".33" stop-color="#fff" stop-opacity=".035" />
      <stop offset=".4" stop-color="#fff" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="360" height="470" fill="url(#{uid}cloth)" />
  <rect width="360" height="470" fill="url(#{uid}grain)" />
  <rect width="360" height="470" fill="url(#{uid}spine)" />
  <g fill="none" stroke={GOLD}>
    <rect x="20" y="13" width="326" height="444" rx="14" opacity=".8" />
    <rect x="24" y="17" width="318" height="436" rx="11" opacity=".4" />
  </g>
  <g transform="translate(2 2) scale(.66)">
    <PassportBrand y={79} color={GOLD} />
  </g>
  <text x="182" y="126" font-family={SERIF} font-size="52" letter-spacing="-2">
    Passport
  </text>
  <g transform="translate(182 252)" fill="none" stroke={GOLD}>
    {#each Array(36) as _, j (j)}<ellipse
        rx="101"
        ry="76"
        transform="rotate({j * 5})"
        opacity=".24"
        stroke-width=".75"
      />{/each}
    <circle r="77" /><circle r="71" stroke-dasharray="1 4" />
    <circle r="59" /><ellipse rx="28" ry="59" /><ellipse rx="47" ry="59" />
    <path d="M-59 0H59M-50 -30 Q0 -17 50 -30 M-50 30 Q0 17 50 30 M0 -59V59" />
    <g transform="rotate(-32)">
      <ellipse rx="124" ry="27" stroke-width="2" /><path
        d={PLANE}
        transform="translate(109 13) rotate(68) scale(1.05)"
        fill={GOLD}
      />
    </g>
  </g>
  <text x="182" y="399" font-family={SERIF} font-style="italic" font-size="48">
    {year}
  </text>
  <text x="182" y="429" font-family={MONO} font-size="10" letter-spacing="3">
    {soFar ? 'YEAR SO FAR' : 'YEAR IN REVIEW'}
  </text>
</svg>
