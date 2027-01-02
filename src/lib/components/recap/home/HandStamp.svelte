<script lang="ts">
  import { INKS } from '#lib/components/recap/passport/passport-design.ts';

  const { index }: { index: number } = $props();

  const uid = $props.id();
  const ink = $derived(INKS[index % 6]!);
  // The same outlines as the stamps themselves, a little larger.
  const outline = $derived(
    [
      'M-110 0A110 71 0 0 1 110 0A110 71 0 0 1 -110 0Z',
      'M-86 -65H86A18 18 0 0 1 104 -47V47A18 18 0 0 1 86 65H-86A18 18 0 0 1 -104 47V-47A18 18 0 0 1 -86 -65Z',
      'M-109 -41L-84 -67H84L109 -41V41L84 67H-84L-109 41Z',
    ][index % 3]!,
  );
</script>

<svg viewBox="-120 -80 240 160" aria-hidden="true">
  <defs>
    <linearGradient id="{uid}wood" x2=".35" y2="1">
      <stop stop-color="#c58b55" />
      <stop offset=".5" stop-color="#a56c3a" />
      <stop offset="1" stop-color="#7c4c25" />
    </linearGradient>
    <radialGradient id="{uid}knob" cx=".34" cy=".28" r=".85">
      <stop stop-color="#4f9186" />
      <stop offset=".3" stop-color="#1f5a52" />
      <stop offset="1" stop-color="#071d1a" />
    </radialGradient>
    <linearGradient id="{uid}brass" x2=".8" y2="1">
      <stop stop-color="#f8e3b0" />
      <stop offset=".5" stop-color="#cc9d4c" />
      <stop offset="1" stop-color="#8f6724" />
    </linearGradient>
    <clipPath id="{uid}plate">
      <path d={outline} transform="scale(.965)" />
    </clipPath>
  </defs>
  <g transform="rotate({[-9, 6, 5, -7, -4, 8][index % 6]})">
    <path d={outline} fill={ink} />
    <path d={outline} fill="#1c0f06" opacity=".45" />
    <path d={outline} transform="scale(.965)" fill="url(#{uid}wood)" />
    <g clip-path="url(#{uid}plate)" fill="none" stroke="#5a3416" opacity=".28">
      {#each Array(11) as _, n (n)}
        <path
          d="M-125 {n * 13 - 66}q60 {n % 2 ? 7 : -5} 125 1t125 {n % 3 ? -3 : 4}"
          stroke-width={n % 3 ? 1.1 : 2}
        />
      {/each}
    </g>
    <path
      d={outline}
      transform="scale(.94)"
      fill="none"
      stroke="#f1cf9f"
      stroke-width="1.5"
      opacity=".4"
    />
    <ellipse cx="9" cy="13" rx="44" ry="42" fill="#2c1605" opacity=".42" />
    <circle r="40" fill="#8d6420" />
    <circle r="38.5" fill="url(#{uid}brass)" />
    <circle r="32.5" fill="#0a211e" />
    <circle cx="-2.5" cy="-4" r="31" fill="url(#{uid}knob)" />
    <ellipse
      cx="-13"
      cy="-18"
      rx="11"
      ry="6"
      fill="#fff"
      opacity=".5"
      transform="rotate(-36 -13 -18)"
    />
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    overflow: visible;
  }
</style>
