<script lang="ts">
  import type { PassportData } from '#lib/components/recap/passport/passport-design.ts';
  import type { Page } from '#lib/components/recap/passport/passport-layout.ts';

  import CountriesPage from './CountriesPage.svelte';
  import CoverPage from './CoverPage.svelte';
  import Endpaper from './Endpaper.svelte';
  import PageFrame from './PageFrame.svelte';
  import PhotoPage from './PhotoPage.svelte';
  import SkyPage from './SkyPage.svelte';
  import StampsPage from './StampsPage.svelte';

  const {
    page,
    data,
    h,
    left = false,
    share = false,
  }: {
    page: Page;
    data: PassportData;
    h: number;
    left?: boolean;
    share?: boolean;
  } = $props();
</script>

{#if page.kind === 'cover'}
  <CoverPage label={data.year.label} soFar={data.soFar} />
{:else if page.kind === 'endpaper'}
  <Endpaper {data} {h} closing={page.closing} />
{:else if page.kind === 'photo'}
  <PhotoPage {data} {h} no={page.no} {share} />
{:else if page.kind === 'stamps'}
  <StampsPage {data} stops={page.stops} {h} no={page.no} {left} {share} />
{:else if page.kind === 'countries'}
  <CountriesPage {data} cells={page.cells} {h} no={page.no} {left} {share} />
{:else if page.kind === 'sky'}
  <SkyPage {data} part={share ? 'whole' : page.part} {h} no={page.no} {share} />
{:else}
  <PageFrame {data} {h} no={page.no} {left} title="" bare={page.no === null}>
    {#snippet children()}{/snippet}
  </PageFrame>
{/if}
