<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { writable } from 'svelte/store';
  import { toast } from 'svelte-sonner';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import {
    createDefaultFilters,
    flightMatcher,
  } from '#lib/components/flight-filters/model.ts';
  import {
    createDefaultTempFilters,
    type TempFilters,
  } from '#lib/flight/drill-down-filters.ts';
  import { type FlightFilters } from '#lib/components/flight-filters/types.ts';
  import { Map } from '#lib/components/map/index.ts';
  import { MapDetailsPane } from '#lib/components/map-details/index.ts';
  import {
    ListFlightsModal,
    StatisticsModal,
  } from '#lib/components/modals/index.ts';
  import FlightsOnboarding from '#lib/components/onboarding/FlightsOnboarding.svelte';
  import { createFlightNavigator } from '#lib/flight/navigation.ts';
  import { matchesTimeView } from '#lib/flight/time-view.ts';
  import { readFlightLink, stripFlightLink } from '#lib/flight/link.ts';
  import {
    canShowFlightOnMap,
    includeFocusedFlightInList,
  } from '#lib/flight/visibility.ts';
  import { waitForModalHistoryIdle } from '#lib/components/ui/modal/modal-history.ts';
  import {
    closeMapDetails,
    flightScopeState,
    flightTimeViewState,
    focusFlightInList,
    mapDetailsState,
    openAirportDetails,
    openFlightDetails,
    openModalsState,
    restoreFlightScope,
    scopeSeatUserId,
    setFlightScope,
  } from '#lib/state.svelte.ts';
  import HomeRecap from '#lib/components/recap/home/HomeRecap.svelte';
  import { trpc } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import type { FlightScope } from '#lib/flight/scope.ts';
  import { prepareFlightData } from '#lib/utils/index.ts';
  import type { MoveDirection } from '#lib/flight/order.ts';
  import { readViewFromPath, stripViewPath } from '#lib/view-paths.ts';

  const user = $derived(page.data.user);
  const canReadOwnFlightsAtLoad = hasClientPermission(
    page.data.authorization,
    'flight.read.own',
  );
  const canReadOwnFlights = $derived(
    hasClientPermission(page.data.authorization, 'flight.read.own'),
  );
  const canReadAnyFlights = $derived(
    hasClientPermission(page.data.authorization, 'flight.read.any'),
  );
  const canOnboardFlights = $derived(
    hasClientPermission(page.data.authorization, 'flight.create.own') ||
      hasClientPermission(page.data.authorization, 'flight.import.own'),
  );

  // A flight link opens one of the user's own flights, which another scope can
  // leave out, so that visit starts on their own.
  const restoreScope = () => {
    const user = page.data.user;
    if (!user) return;
    restoreFlightScope(
      user.id,
      {
        canReadAny: hasClientPermission(
          page.data.authorization,
          'flight.read.any',
        ),
        userIds: new Set(page.data.users.map(({ id }) => id)),
      },
      { ownFlightsThisVisit: readFlightLink() !== null },
    );
  };
  // Before the first request, so a reload asks for the chosen flights at once,
  // and again if another user takes over this page.
  restoreScope();
  $effect.pre(restoreScope);

  const flightListInput = writable<FlightScope>(flightScopeState.current);

  $effect(() => {
    let scope = flightScopeState.current;
    if (scope.scope !== 'mine' && !canReadAnyFlights) {
      scope = { scope: 'mine' };
      setFlightScope(scope);
    }
    flightListInput.set(scope);
  });

  const rawFlights = trpc.flight.list.query(flightListInput, {
    enabled: canReadOwnFlightsAtLoad,
  });
  const rawFlightTracks = trpc.flightTrack.list.query(flightListInput, {
    enabled: canReadOwnFlightsAtLoad,
  });
  const rawVisitedCountries = trpc.visitedCountries.list.query(undefined, {
    enabled: canReadOwnFlightsAtLoad,
  });

  const flights = $derived.by(() => {
    const data = $rawFlights.data;
    if (!data || !data.length) return [];

    return prepareFlightData(data);
  });

  $effect(() => {
    const selection = mapDetailsState.selection;
    if ($rawFlights.isLoading || selection?.type !== 'flight') return;
    if (flights.some((flight) => flight.id === selection.flightId)) return;
    closeMapDetails();
  });

  const visitedCountriesData = $derived.by(() => {
    const data = $rawVisitedCountries.data;
    if (!data || !data.length) return [];

    return data;
  });

  const flightTracks = $derived.by(() => {
    const data = $rawFlightTracks.data;
    if (!data || !data.length) return [];

    return data;
  });

  const trackedFlightIds = $derived(
    new Set(flightTracks.map((track) => track.flightId)),
  );

  let filters: FlightFilters = $state(createDefaultFilters());
  let tempFilters: TempFilters = $state(createDefaultTempFilters());

  const effectiveSeatUserId = $derived(scopeSeatUserId(user?.id));

  const showPassengerDetails = $derived(
    flightScopeState.current.scope !== 'mine',
  );
  const showCountryStats = $derived(flightScopeState.current.scope === 'mine');
  let focusedListFlightId = $state<number | null>(null);

  $effect(() => {
    if (!openModalsState.listFlights) {
      tempFilters = createDefaultTempFilters();
      focusedListFlightId = null;
    }
  });

  const timeView = $derived(flightTimeViewState.current);

  // Taken again whenever the view, the flights or what's on screen changes, so
  // a flight that lands while the page is open moves over without a refetch.
  let returnedToPage = $state(0);
  const timeViewNow = $derived.by(() => {
    void [
      timeView,
      flights,
      openModalsState.listFlights,
      openModalsState.statistics,
      returnedToPage,
    ];
    return new Date();
  });

  const inTimeView = $derived(
    timeView === 'all' ? null : matchesTimeView(timeView, timeViewNow),
  );

  const flightsInTimeView = $derived(
    inTimeView ? flights.filter(inTimeView) : flights,
  );

  const filteredFlights = $derived(
    flightsInTimeView.filter(
      flightMatcher(filters, { seatUserId: effectiveSeatUserId }),
    ),
  );

  const filteredDrilldownFlights = $derived(
    flightsInTimeView.filter(
      flightMatcher(filters, { seatUserId: effectiveSeatUserId, tempFilters }),
    ),
  );

  const focusedListResult = $derived.by(() =>
    includeFocusedFlightInList(
      filteredDrilldownFlights,
      flights,
      focusedListFlightId,
    ),
  );
  const drilldownFlights = $derived(focusedListResult.flights);
  const focusedFlightOutsideFilters = $derived(
    focusedListResult.focusedFlightOutsideFilters,
  );

  const invalidator = {
    onSuccess: () => {
      void invalidateFlightData({ tracks: false });
    },
  };
  const deleteFlightMutation = trpc.flight.delete.mutation(invalidator);
  const moveFlightMutation = trpc.flight.move.mutation(invalidator);

  const moveFlight = async (id: number, direction: MoveDirection) => {
    try {
      await $moveFlightMutation.mutateAsync({
        id,
        direction,
        scope: flightScopeState.current,
      });
    } catch (error) {
      console.error(error);
      toast.error('Failed to move flight');
    }
  };

  const deleteFlight = async (id: number) => {
    const toastId = toast.loading('Deleting flight...');
    try {
      await $deleteFlightMutation.mutateAsync(id);
      toast.success('Flight deleted', { id: toastId });
    } catch (error) {
      console.error(error);
      toast.error('Failed to delete flight', { id: toastId });
    }
  };

  const navigateFlights = createFlightNavigator({
    getState: () => ({
      tempFilters,
      focusedListFlightId,
      listOpen: openModalsState.listFlights,
      statisticsOpen: openModalsState.statistics,
    }),
    commitState: (next) => {
      tempFilters = next.tempFilters;
      focusedListFlightId = next.focusedListFlightId;
      Object.assign(openModalsState, {
        listFlights: next.listOpen,
        statistics: next.statisticsOpen,
      });
    },
    focusFlightInList,
    waitForModalClose: async () => {
      await tick();
      await waitForModalHistoryIdle();
    },
    openFlightDetails,
    openAirportDetails,
  });

  const restoreViewFromPath = () => {
    const view = readViewFromPath();
    if (view === undefined) return;
    const viewOpen =
      view === 'flights'
        ? openModalsState.listFlights
        : openModalsState.statistics;
    if (viewOpen) return;
    // The view path is present only while a modal history entry exists, so
    // strip it before the modal re-pushes its own entry (this keeps a prior
    // entry for the browser back button to land on).
    stripViewPath();
    // Never flip modal flags when the modals are unmounted -- the map
    // navigator reads them to decide where to route.
    if (!canReadOwnFlights) return;
    if (view === 'flights') {
      openModalsState.listFlights = true;
    } else {
      openModalsState.statistics = true;
    }
  };

  onMount(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') returnedToPage += 1;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  });

  onMount(() => {
    restoreViewFromPath();
    // Browser forward can land on the entry of a modal that has since been
    // closed, leaving a view path in the address bar with no modal open.
    const onPopstate = () => {
      void waitForModalHistoryIdle().then(restoreViewFromPath);
    };
    window.addEventListener('popstate', onPopstate);
    return () => window.removeEventListener('popstate', onPopstate);
  });

  // A link to one flight opens its details once the flights have loaded. A
  // flight the user can't see reads the same as one that doesn't exist. If
  // loading fails, the link stays pending, since the flight may well exist.
  let linkedFlightId = $state(readFlightLink());
  $effect(() => {
    const flightId = linkedFlightId;
    if (flightId === null || !$rawFlights.data) return;
    linkedFlightId = null;
    stripFlightLink();
    const flight = flights.find((flight) => flight.id === flightId);
    if (!flight) {
      toast.error('Flight not found');
      return;
    }
    void navigateFlights({
      destination: canShowFlightOnMap(flight) ? 'map' : 'list',
      focus: { type: 'flight', flightId },
    });
  });

  const openStatisticsFlight = (flightId: number) => {
    return navigateFlights({
      destination: 'list',
      focus: { type: 'flight', flightId },
    });
  };

  const openStatisticsAirport = (airportId: number) => {
    return navigateFlights({
      destination: 'map',
      focus: { type: 'airport', airportId },
    });
  };
</script>

{#if canReadOwnFlights}
  {#if !$rawFlights.isLoading && canOnboardFlights}
    <FlightsOnboarding flightsCount={flights.length} />
  {/if}
  <ListFlightsModal
    bind:open={openModalsState.listFlights}
    bind:filters
    bind:tempFilters
    {flights}
    filteredFlights={drilldownFlights}
    {timeView}
    referenceTime={timeViewNow}
    {focusedFlightOutsideFilters}
    {deleteFlight}
    {moveFlight}
    seatUserId={effectiveSeatUserId}
    {showPassengerDetails}
    {trackedFlightIds}
    onNavigate={navigateFlights}
  />
  <StatisticsModal
    bind:open={openModalsState.statistics}
    {flights}
    {filteredFlights}
    {timeView}
    inTimeView={inTimeView ?? undefined}
    bind:filters
    visitedCountries={showCountryStats ? visitedCountriesData : []}
    seatUserId={effectiveSeatUserId}
    {showCountryStats}
    onOpenFlight={openStatisticsFlight}
    onOpenAirport={openStatisticsAirport}
  />

  <Map
    bind:filters
    bind:tempFilters
    {flights}
    {filteredFlights}
    {flightTracks}
    {timeView}
    onNavigate={navigateFlights}
  />
  {#if user && flightScopeState.current.scope === 'mine' && $rawFlights.isSuccess}
    {#key user.id}
      <HomeRecap {flights} userId={user.id} now={timeViewNow} />
    {/key}
  {/if}
  <MapDetailsPane
    {flights}
    bind:filters
    seatUserId={effectiveSeatUserId}
    {trackedFlightIds}
    onNavigate={navigateFlights}
  />
{:else}
  <Map
    bind:filters
    bind:tempFilters
    flights={[]}
    filteredFlights={[]}
    flightTracks={[]}
    onNavigate={navigateFlights}
  />
  <div
    class="pointer-events-none fixed inset-0 z-10 grid place-items-center p-6"
  >
    <Card level="2" class="max-w-md p-6 text-center shadow-lg">
      <h1 class="text-lg font-semibold">Flight access is unavailable</h1>
      <p class="mt-2 text-sm text-muted-foreground">
        Your role does not grant access to flight data. You can still use the
        settings and tools available to your role.
      </p>
    </Card>
  </div>
{/if}
