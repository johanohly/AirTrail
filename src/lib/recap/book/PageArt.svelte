<script lang="ts">
  import type { BookData } from './art';
  import Countries from './Countries.svelte';
  import CoverArt from './CoverArt.svelte';
  import Endpaper from './Endpaper.svelte';
  import Paper from './Paper.svelte';
  import Photo from './Photo.svelte';
  import type { Page } from './plan';
  import Sky from './Sky.svelte';
  import Stamps from './Stamps.svelte';

  const {
    page,
    data,
    h,
    left = false,
    share = false,
  }: {
    page: Page;
    data: BookData;
    h: number;
    left?: boolean;
    share?: boolean;
  } = $props();
</script>

{#if page.kind === 'cover'}
  <CoverArt label={data.year.label} soFar={data.soFar} />
{:else if page.kind === 'endpaper'}
  <Endpaper {data} {h} closing={page.closing} />
{:else if page.kind === 'photo'}
  <Photo {data} {h} no={page.no} {share} />
{:else if page.kind === 'stamps'}
  <Stamps {data} stops={page.stops} {h} no={page.no} {left} {share} />
{:else if page.kind === 'countries'}
  <Countries {data} cells={page.cells} {h} no={page.no} {left} {share} />
{:else if page.kind === 'sky'}
  <Sky {data} part={share ? 'whole' : page.part} {h} no={page.no} {share} />
{:else}
  <Paper {data} {h} no={page.no} {left} title="" bare={page.no === null}>
    {#snippet children()}{/snippet}
  </Paper>
{/if}
