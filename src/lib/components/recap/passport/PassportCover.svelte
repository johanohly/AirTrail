<script lang="ts">
  import CoverPage from '#lib/components/recap/passport/pages/CoverPage.svelte';

  const {
    label,
    soFar = false,
    width,
    leaves,
  }: {
    label: number;
    soFar?: boolean;
    width: number;
    leaves: number;
  } = $props();

  // Drawn small, a book this thick would be a block.
  const deep = $derived(
    Math.min(18, 1.5 + leaves * 0.95) * Math.min(1, width / 190),
  );
  // The cover reaches a little past the pages, but never by more than they show.
  const lip = $derived(Math.min(3, deep * 0.35));
  const sheets = $derived(Math.min(9, Math.ceil(deep / 1.4)));
</script>

<span
  class="book"
  style:width="{width}px"
  style:--deep="{deep}px"
  style:--lip="{lip}px"
  style:--r="{width * 0.068}px"
  aria-hidden="true"
>
  <span class="board" style:translate="{deep}px {deep * 0.6}px"></span>
  {#each Array(sheets) as _, i (i)}
    {@const d = (deep * (sheets - i)) / sheets}
    <span class="edge" style:translate="{d}px {d * 0.6}px"></span>
  {/each}
  <span class="front"><CoverPage {label} {soFar} /></span>
</span>

<style>
  .book {
    position: relative;
    display: block;
    aspect-ratio: 546 / 717;
  }
  .book > span {
    position: absolute;
    inset: 0;
    display: block;
    border-radius: 2px var(--r) var(--r) 2px;
    overflow: hidden;
  }
  .board {
    background: #0d3431;
    box-shadow:
      0 4px 8px rgb(0 0 0 / 0.25),
      0 calc(16px + var(--deep)) 34px -8px rgb(0 0 0 / 0.42);
  }
  .book > .edge {
    /* Bound on the left, so nothing shows past the spine. */
    inset: var(--lip) var(--lip) var(--lip) 4px;
    background: #f6ebcd;
    box-shadow: 0 0 0 0.5px #8f7a4a88;
  }
  .front :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
