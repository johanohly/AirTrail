<script lang="ts">
  let {
    single,
    left,
    edges,
  }: { single: boolean; left: boolean; edges: number[] } = $props();
</script>

<div class="ground" class:single aria-hidden="true"></div>
{#each ['left', 'right'] as const as side (side)}
  {#if side === 'right' || left}
    <div class="half {side}" class:single aria-hidden="true">
      <div class="board"></div>
      {#each edges as e (e)}
        <div class="edge" style:--e="{e}px"></div>
      {/each}
    </div>
  {/if}
{/each}

<style>
  .half {
    position: absolute;
    top: 0;
    width: var(--w);
    height: var(--h);
  }
  .right {
    left: 50%;
  }
  .left {
    right: 50%;
  }
  .single.right {
    left: 0;
  }
  .single.left {
    right: 100%;
  }
  /* Everything under the page stays joined at the spine, and shows at the
     outer edge and the foot as much as there are sheets below. The pile is as
     deep as its last sheet, and the ones above it follow at even steps. */
  .right {
    --deep: var(--right, 0px);
  }
  .left {
    --deep: var(--left, 0px);
  }
  .board,
  .edge {
    --d: max(0px, var(--deep) - var(--e, 0px));
    position: absolute;
    top: calc(var(--d) * 0.5);
    bottom: calc(var(--d) * -0.5);
    left: 0;
    right: calc(var(--d) * -1);
    border-radius: 0 10px 10px 0;
  }
  .board {
    top: calc(var(--over) * -1);
    bottom: calc(var(--over) * -1 - var(--d) * 0.5);
    right: calc(var(--over) * -1 - var(--d));
    background: #0d3431;
    border-radius: 0 20px 20px 0;
  }
  .left .board,
  .left .edge {
    left: calc(var(--d) * -1);
    right: 0;
    border-radius: 10px 0 0 10px;
  }
  .left .board {
    left: calc(var(--over) * -1 - var(--d));
    border-radius: 20px 0 0 20px;
  }
  .edge {
    background: #f6ebcd;
    box-shadow: 0 0 0 0.5px #8f7a4a88;
  }
  .ground {
    position: absolute;
    --half: calc(var(--spread, 0) * (var(--w) + var(--over)));
    left: calc(50% - var(--half));
    top: 0;
    width: calc(var(--w) + var(--over) + var(--half));
    height: calc(var(--h) + var(--over));
    border-radius: 20px;
    box-shadow:
      0 4px 6px rgb(0 0 0 / 0.22),
      0 26px 40px -8px rgb(0 0 0 / 0.36);
  }
  .single.ground {
    left: calc(var(--half) * -1);
  }
</style>
