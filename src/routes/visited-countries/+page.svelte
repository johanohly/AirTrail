<script lang="ts">
  import { browser } from '$app/env';
  import { RefreshCw } from '@o7/icon/lucide';
  import type * as maplibregl from 'maplibre-gl';
  import { mode } from 'mode-watcher';
  import { onDestroy } from 'svelte';
  import {
    MapLibre,
    Control,
    ControlGroup,
    ControlButton,
    GeolocateControl,
    NavigationControl,
    VectorTileSource,
    FillLayer,
    type LayerClickInfo,
  } from 'svelte-maplibre';
  import { toast } from 'svelte-sonner';

  import { OnResizeEnd } from '#lib/components/helpers/index.ts';
  import { MapCredits } from '#lib/components/map/index.ts';
  import {
    EditVisitedCountry,
    SetupVisitedCountries,
  } from '#lib/components/modals/index.ts';
  import type { VisitedCountryStatus } from '#lib/db/types.ts';
  import {
    getAppMapImages,
    getConfiguredAppMapStyleUrl,
  } from '#lib/map/app-style.ts';
  import { countryFit, type CountryBox } from '#lib/map/country-fit.ts';
  import { wholeGlobeCamera } from '#lib/map/globe-fit.ts';
  import { registerPmtilesProtocol } from '#lib/map/pmtiles.ts';
  import { exposeRenderState } from '#lib/map/render-state.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { api, trpc } from '#lib/trpc/index.ts';
  import { pluralize } from '#lib/utils/index.ts';
  import { countryFromAlpha2 } from '#lib/utils/data/countries.ts';

  const unregisterPmtiles = browser ? registerPmtilesProtocol() : null;

  onDestroy(() => unregisterPmtiles?.());

  const countriesResult = trpc.visitedCountries.list.query();
  const countries = $derived.by(() => $countriesResult.data || []);
  const livedCountries = $derived.by(() =>
    countries.filter((c) => c.status === 'lived'),
  );
  const visitedCountries = $derived.by(() =>
    countries.filter((c) => c.status === 'visited'),
  );
  const layoverCountries = $derived.by(() =>
    countries.filter((c) => c.status === 'layover'),
  );
  const wishlistCountries = $derived.by(() =>
    countries.filter((c) => c.status === 'wishlist'),
  );

  const buildFillColor = (): maplibregl.ExpressionSpecification | string =>
    countries.length
      ? ([
          'match',
          ['get', 'COUNTRY_CODE'],
          ...(livedCountries.length
            ? [livedCountries.map((country) => country.code), '#4ade80']
            : []),
          ...(visitedCountries.length
            ? [visitedCountries.map((country) => country.code), '#3C82F6']
            : []),
          ...(layoverCountries.length
            ? [layoverCountries.map((country) => country.code), '#66d9ef']
            : []),
          ...(wishlistCountries.length
            ? [wishlistCountries.map((country) => country.code), '#8b5cf6']
            : []),
          'rgba(0,0,0,0)',
        ] as unknown as maplibregl.ExpressionSpecification)
      : 'rgba(0,0,0,0)';

  let map: maplibregl.Map | undefined = $state(undefined);

  $effect(() => {
    if (map) return exposeRenderState(map);
  });
  let loaded = $state(false);
  const style = $derived(
    getConfiguredAppMapStyleUrl(mode.current, appConfig.config?.map),
  );
  const images = $derived(getAppMapImages());

  let editing = $state(false);
  let editingInfo: {
    code: string;
    status: (typeof VisitedCountryStatus)[number] | null;
    note: string | null;
  } | null = $state(null);

  let firstLabelLayerId = $state<string | undefined>(undefined);

  const updateLabelLayerId = (currentMap: maplibregl.Map) => {
    const layers = currentMap.getStyle().layers ?? [];
    firstLabelLayerId = layers.find(
      (layer) =>
        layer.type === 'symbol' && layer.layout && layer.layout['text-field'],
    )?.id;
  };

  const load = async () => {
    const currentMap = map;
    if (!currentMap) return;

    updateLabelLayerId(currentMap);
    currentMap.on('style.load', () => updateLabelLayerId(currentMap));

    await fitCountries();
  };

  const handleCountryClick = (event: LayerClickInfo) => {
    if (event.features?.length) {
      const country = event.features[0];
      const code = country?.properties?.['COUNTRY_CODE'];
      if (countryFromAlpha2(code)) {
        const countryData = countries.find((country) => country.code === code);
        editingInfo = {
          code,
          status: countryData?.status ?? null,
          note: countryData?.note ?? null,
        };
        editing = true;
      }
    }
  };

  const FIT_PADDING = 20;
  type CountryBounds = Record<string, CountryBox>;
  let countryBounds: CountryBounds | null = null;
  const fitCountries = async () => {
    const codes: string[] = [
      ...livedCountries,
      ...visitedCountries,
      ...layoverCountries,
      ...wishlistCountries,
    ].map((country) => country.code);

    if (!map || !codes.length) return;

    if (!countryBounds) {
      const response = await fetch('/countries-bounds.json');
      countryBounds = (await response.json()) as CountryBounds;
    }

    const boxes = codes
      .map((code) => countryBounds?.[code])
      .filter((box) => box !== undefined);
    const fit = countryFit(boxes);
    if (!fit) return;

    if ('bounds' in fit) {
      map.fitBounds(fit.bounds, { padding: FIT_PADDING, linear: false });
      return;
    }
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const padding = {
      top: FIT_PADDING,
      bottom: FIT_PADDING,
      left: FIT_PADDING,
      right: FIT_PADDING,
    };
    // The padding is even on every side, so it only shrinks the zoom. Passing
    // it to easeTo would keep it on the map and double it in later fits.
    map.easeTo(wholeGlobeCamera(fit.center, { width, height, padding }));
  };

  const syncFlights = async () => {
    const result = await api.visitedCountries.importFlights.mutate();
    if (result) {
      await trpc.visitedCountries.list.utils.invalidate();
      await fitCountries();
      toast.success(
        `Marked ${result} ${pluralize(result, 'country', 'countries')} as visited`,
      );
    } else {
      toast.error('No changes found.');
    }
  };
</script>

<OnResizeEnd callback={fitCountries} />
<SetupVisitedCountries {countries} {fitCountries} />
<EditVisitedCountry bind:open={editing} {editingInfo} />

<MapLibre
  {style}
  {images}
  projection={{ type: 'globe' }}
  diffStyleUpdates
  zoom={2}
  bind:map
  bind:loaded
  onload={load}
  attributionControl={false}
>
  <MapCredits besideDock />
  <NavigationControl />
  <GeolocateControl />

  <VectorTileSource
    id="countries"
    url="pmtiles:///countries.pmtiles"
    attribution="© EuroGeographics for the administrative boundaries"
  >
    <FillLayer
      id="countries"
      sourceLayer="countries"
      beforeId={firstLabelLayerId}
      beforeLayerType="symbol"
      hoverCursor="pointer"
      interactive
      paint={{ 'fill-color': buildFillColor() }}
      onclick={handleCountryClick}
    />
  </VectorTileSource>

  <Control position="top-left">
    <ControlGroup>
      <ControlButton
        onclick={syncFlights}
        title="Sync from flights (will never overwrite)"
      >
        <RefreshCw size={20} />
      </ControlButton>
    </ControlGroup>
  </Control>
</MapLibre>
