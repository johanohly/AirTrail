<script lang="ts">
  const {
    y,
    color: c,
    lines = true,
  }: { y: number; color: string; lines?: boolean } = $props();
</script>

<g transform="translate(270 {y})" fill={c} font-family="Arial, sans-serif">
  <g
    transform="translate(-69 -16) scale(1.3)"
    stroke={c}
    stroke-linejoin="round"
    stroke-linecap="round"
    stroke-width="2"
    fill="none"
  >
    <path
      d="M18 13L20 6H4L6 13ZM8 13V22M16 13V22M9 6L10 13M15 6L14 13M12 6V2M11 2H13"
    />
  </g>
  <text
    x="17"
    y="10"
    font-size="30"
    font-weight="750"
    letter-spacing="-1.4"
    text-anchor="middle"
  >
    AirTrail
  </text>
  {#if lines}
    {#each [-1, 1] as dir (dir)}
      <g transform="scale({dir} 1)" stroke={c} stroke-width="2">
        <path d="M87 -5H139M87 1H129M87 7H118" />
      </g>
    {/each}
  {/if}
</g>
