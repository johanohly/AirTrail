<script lang="ts">
  import autoAnimate from '@formkit/auto-animate';
  import {
    ArrowDown,
    ArrowLeftRight,
    ArrowUp,
    EllipsisVertical,
    MapPin,
    Plane,
    PlaneTakeoff,
    PlaneLanding,
    Trash2,
    X,
  } from '@o7/icon/lucide';
  import { tick } from 'svelte';

  import DeleteFlightModal from './DeleteFlightModal.svelte';
  import EditFlightAction from './EditFlightAction.svelte';
  import EmptyFlightsState from './EmptyFlightsState.svelte';
  import { buildFlightIndicators } from './flight-indicators';
  import FlightIndicators from './FlightIndicators.svelte';
  import {
    buildFlightListYears,
    paginateFlightListYears,
    sortByDepartureDesc,
  } from './flight-list-groups';
  import { createFlightListAccess } from './flight-list-access';
  import MobileFlightList from './MobileFlightList.svelte';
  import PastFlightsDivider from './PastFlightsDivider.svelte';
  import TailNumberLink from './TailNumberLink.svelte';
  import Toolbar from './Toolbar.svelte';

  import { page as appPage } from '$app/state';
  import type { Airport } from '$lib/db/types';
  import { AirlineIcon, TimeDisplay } from '$lib/components/display';
  import {
    clearTempFilters as clearTempFilterValues,
    hasTempFilters as hasActiveTempFilters,
    routeMatchesEndpoints,
    type FlightFilters,
    type TempFilters,
  } from '$lib/components/flight-filters/types';
  import { AddFlightModal, EditFlightModal } from '$lib/components/modals';
  import { Badge } from '$lib/components/ui/badge';
  import { Button } from '$lib/components/ui/button';
  import { Card } from '$lib/components/ui/card';
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
  import { Modal } from '$lib/components/ui/modal';
  import { ScrollArea } from '$lib/components/ui/scroll-area';
  import { LabelledSeparator, Separator } from '$lib/components/ui/separator';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import type { NavigateFlights } from '$lib/flight-navigation';
  import { canShowFlightOnMap } from '$lib/flight-visibility';
  import {
    appConfig,
    flightAddedState,
    flightListFocusState,
  } from '$lib/state.svelte';
  import {
    cn,
    cancelHighlight,
    formatSeatForUser,
    getFlightPassengerLabels,
    highlightElement,
    scrollElementIntoView,
    type FlightData,
  } from '$lib/utils';
  import { formatAircraft } from '$lib/utils/data/aircraft';
  import {
    listMoveOptions,
    type MoveDirection,
    type MoveOptions,
  } from '$lib/utils/data/flight-order';
  import {
    buildTimingSummary,
    type TimingStatus,
  } from '$lib/utils/flight-timing';
  import { Duration, parseLocalizeISO } from '$lib/utils/datetime';
  import { formatFlightDate, getPreferences } from '$lib/utils/preferences';
  import { isMediumScreen } from '$lib/utils/size';
  import { urlForView } from '$lib/view-paths';

  let {
    open = $bindable<boolean>(),
    filters = $bindable<FlightFilters | undefined>(),
    tempFilters = $bindable<TempFilters | undefined>(),
    flights,
    filteredFlights,
    focusedFlightOutsideFilters = false,
    deleteFlight,
    moveFlight,
    readonly = false,
    seatUserId,
    showPassengerDetails = false,
    trackedFlightIds,
    onNavigate,
  }: {
    open?: boolean;
    filters?: FlightFilters;
    tempFilters?: TempFilters;
    flights: FlightData[];
    filteredFlights: FlightData[];
    focusedFlightOutsideFilters?: boolean;
    deleteFlight?: (id: number) => Promise<void>;
    moveFlight?: (id: number, direction: MoveDirection) => Promise<void>;
    readonly?: boolean;
    seatUserId?: string;
    showPassengerDetails?: boolean;
    trackedFlightIds?: Set<number>;
    onNavigate?: NavigateFlights;
  } = $props();

  const parseRunwayTime = (value: string | null, airport: Airport | null) =>
    value && airport ? parseLocalizeISO(value, airport.tz) : null;

  const timingClass = (status: TimingStatus) => ({
    'text-green-600 dark:text-green-400': status === 'early',
    'text-red-600 dark:text-red-400': status === 'late',
  });

  const prefs = $derived(getPreferences(appPage.data.user));

  const access = $derived(
    createFlightListAccess({
      authorization: appPage.data.authorization,
      userId: appPage.data.user?.id ?? null,
      readonly,
    }),
  );
  const canCreateFlight = $derived(access.canCreateFlight);
  const canUpdateFlight = (flight: FlightData) =>
    access.canUpdateFlight(flight);
  const canDeleteFlight = (flight: FlightData) =>
    access.canDeleteFlight(flight);
  const canBulkDelete = $derived(access.canBulkDelete(filteredFlights));

  const formattedFlights = $derived.by(() => {
    const data = filteredFlights;
    if (!data) return [];

    const preferScheduled = prefs.flightTimeSource === 'scheduled';

    return sortByDepartureDesc(
      data.map((f) => {
        const depDate = f.departure;
        const arrDate = f.arrival;

        // Compare actual vs scheduled times
        const depScheduled =
          f.raw.departureScheduled && f.from
            ? parseLocalizeISO(f.raw.departureScheduled, f.from.tz)
            : null;
        const arrScheduled =
          f.raw.arrivalScheduled && f.to
            ? parseLocalizeISO(f.raw.arrivalScheduled, f.to.tz)
            : null;

        const takeoffActual = parseRunwayTime(f.raw.takeoffActual, f.from);
        const landingActual = parseRunwayTime(f.raw.landingActual, f.to);
        const takeoffScheduled = parseRunwayTime(
          f.raw.takeoffScheduled,
          f.from,
        );
        const landingScheduled = parseRunwayTime(f.raw.landingScheduled, f.to);
        const depTiming = buildTimingSummary({
          gateActual: depDate,
          gateScheduled: depScheduled,
          runwayActual: takeoffActual,
          runwayScheduled: takeoffScheduled,
          side: 'departure',
        });
        const arrTiming = buildTimingSummary({
          gateActual: arrDate,
          gateScheduled: arrScheduled,
          runwayActual: landingActual,
          runwayScheduled: landingScheduled,
          side: 'arrival',
        });

        // Which instant the list displays; the other one stays available for
        // the time tooltip. Reference equality with depDate/arrDate is what
        // marks the displayed time as actual — don't clone dates in between.
        const depAt = (
          preferScheduled
            ? (depScheduled ?? depDate)
            : (depDate ?? depScheduled)
        ) as Date | null;
        const arrAt = (
          preferScheduled
            ? (arrScheduled ?? arrDate)
            : (arrDate ?? arrScheduled)
        ) as Date | null;

        return {
          ...f,
          from: f.from,
          to: f.to,
          durationDisplay: f.duration
            ? Duration.fromSeconds(f.duration).toString()
            : '',
          hasDateDisplay: !!f.date,
          depAt,
          depFallback:
            !(depDate ?? depScheduled) && f.date
              ? formatFlightDate(f.date, f.datePrecision, prefs)
              : null,
          arrAt,
          depIsActual: depAt === depDate,
          arrIsActual: arrAt === arrDate,
          depScheduled,
          arrScheduled,
          depTiming,
          arrTiming,
          seat: formatSeatForUser(f, seatUserId),
          passengerLabels: showPassengerDetails
            ? getFlightPassengerLabels(f)
            : [],
          indicators: buildFlightIndicators(f, {
            hasTrack: trackedFlightIds?.has(f.id) ?? false,
            viewerId: seatUserId ?? null,
            includePassengers: !showPassengerDetails,
            datePrefs: prefs,
          }),
        };
      }),
    );
  });

  const flightsPerPage = 20;
  let page = $state(1);
  let flightListReferenceTime = $state(new Date());

  $effect(() => {
    if (open) flightListReferenceTime = new Date();
  });

  const flightListPages = $derived.by(() => {
    const years = buildFlightListYears(
      formattedFlights,
      flightListReferenceTime,
    );
    return paginateFlightListYears(years, flightsPerPage);
  });
  const currentFlightListPage = $derived(flightListPages[page - 1]);
  const flightsByYear = $derived(currentFlightListPage?.years ?? []);
  const showingFrom = $derived(
    currentFlightListPage ? currentFlightListPage.firstFlightIndex + 1 : 0,
  );
  const showingTo = $derived(
    currentFlightListPage
      ? currentFlightListPage.firstFlightIndex +
          currentFlightListPage.flights.length
      : 0,
  );

  let selecting = $state(false);

  // Worked out on the whole list rather than the filtered one, the same set
  // the server moves a flight within.
  const moveOptions = $derived(
    readonly || !moveFlight
      ? new Map<number, MoveOptions>()
      : listMoveOptions(sortByDepartureDesc(flights).map((f) => f.raw)),
  );
  // Share visitors aren't signed in, so they can't look up photos, and the
  // links would only get in the way of picking rows while selecting.
  const showTailNumberLinks = $derived(
    !readonly &&
      !selecting &&
      (appConfig.config?.integrations?.aircraftPhotosEnabled ?? false),
  );
  let selectedFlights = $state<number[]>([]);
  let handledFocusRequest = 0;

  // Add flight state
  let addFlightOpen = $state(false);

  $effect(() => {
    if (flightAddedState.added && addFlightOpen) {
      addFlightOpen = false;
    }
  });

  $effect(() => {
    if (!open || flightListFocusState.request === handledFocusRequest) return;

    const flightId = flightListFocusState.flightId;
    handledFocusRequest = flightListFocusState.request;
    if (!flightId) return;

    let cancelled = false;
    let highlightedRow: HTMLElement | null = null;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const schedule = (callback: () => void, delay: number) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!cancelled) callback();
      }, delay);
      timers.add(timer);
    };

    const targetPage = flightListPages.findIndex((candidate) =>
      candidate.flights.some((flight) => flight.id === flightId),
    );
    if (targetPage >= 0) page = targetPage + 1;

    // Poll until the row is mounted (on mobile the list opens in a drawer that
    // animates in, so it isn't in the DOM for the first few frames), then scroll
    // to it and highlight. Re-scroll once more after a beat because the desktop
    // grid paginates via auto-animate, so the row's position isn't final yet.
    const focusRow = (attempts = 0) => {
      const row = document.getElementById(`flight-list-row-${flightId}`);
      if (row && row.getBoundingClientRect().height > 0) {
        highlightedRow = row;
        highlightElement(row, {
          duration: 1900,
          pulses: 3,
          scrollOffset: 0,
        }).catch(() => {});
        schedule(() => scrollElementIntoView(row), 300);
        return;
      }
      if (attempts < 25) schedule(() => focusRow(attempts + 1), 80);
    };

    tick().then(() => {
      if (!cancelled) focusRow();
    });

    return () => {
      cancelled = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      if (highlightedRow) cancelHighlight(highlightedRow);
    };
  });

  // Mobile edit state
  let mobileEditFlight = $state<FlightData | null>(null);
  let mobileEditOpen = $state(false);

  // Reference to MobileFlightList for resetting swipeable rows
  let mobileFlightListRef: MobileFlightList | undefined = $state();

  const handleMobileEdit = (flight: { id: number }) => {
    const originalFlight = filteredFlights.find((f) => f.id === flight.id);
    if (originalFlight) {
      mobileEditFlight = originalFlight;
      mobileEditOpen = true;
    }
  };

  // Delete state (used for both mobile and desktop)
  type DeleteFlight = {
    id: number;
    from: (typeof filteredFlights)[0]['from'];
    to: (typeof filteredFlights)[0]['to'];
    airline: (typeof filteredFlights)[0]['airline'];
  };
  let deleteFlightData = $state<DeleteFlight | null>(null);
  let deleteModalOpen = $state(false);

  // Track previous modal state to detect close transitions
  let prevModalOpen = $state(false);

  // Reset swipeable rows when modals close (transition from open -> closed)
  $effect(() => {
    const isOpen = mobileEditOpen || deleteModalOpen;
    if (prevModalOpen && !isOpen) {
      mobileFlightListRef?.resetAllRows();
    }
    prevModalOpen = isOpen;
  });

  const handleDelete = (flight: { id: number }) => {
    const originalFlight = filteredFlights.find((f) => f.id === flight.id);
    if (originalFlight) {
      deleteFlightData = {
        id: originalFlight.id,
        from: originalFlight.from,
        to: originalFlight.to,
        airline: originalFlight.airline,
      };
      deleteModalOpen = true;
    }
  };

  const confirmDelete = async () => {
    if (deleteFlightData !== null) {
      await deleteFlight?.(deleteFlightData.id);
      deleteFlightData = null;
    }
  };

  const showFlightOnMap = (flight: FlightData) => {
    if (!canShowFlightOnMap(flight)) return;
    onNavigate?.({
      destination: 'map',
      focus: { type: 'flight', flightId: flight.id },
    });
  };

  const hasTempFilters = $derived.by(() => hasActiveTempFilters(tempFilters));

  const clearTempFilters = () => {
    if (!tempFilters) return;
    clearTempFilterValues(tempFilters);
  };

  const findAirportById = (airportId: string) => {
    const flight = flights.find(
      (f) =>
        f.from?.id.toString() === airportId ||
        f.to?.id.toString() === airportId,
    );
    return flight?.from?.id.toString() === airportId ? flight.from : flight?.to;
  };

  const tempFilterAirport = $derived.by(() => {
    if (tempFilters?.departureAirports.length) {
      return {
        label: 'Departures',
        airport: findAirportById(tempFilters.departureAirports[0]!),
      };
    }
    if (tempFilters?.arrivalAirports.length) {
      return {
        label: 'Arrivals',
        airport: findAirportById(tempFilters.arrivalAirports[0]!),
      };
    }
    if (tempFilters?.airportsEither.length) {
      return {
        label: 'Airport',
        airport: findAirportById(tempFilters.airportsEither[0]!),
      };
    }
    return null;
  });

  const tempFilterRoute = $derived.by(() => {
    if (!tempFilters?.routes.length) return null;
    const route = tempFilters.routes[0]!;
    const flight = flights.find((f) =>
      routeMatchesEndpoints(f.from?.id, f.to?.id, route),
    );
    if (!flight?.from || !flight.to) return null;
    return {
      from: flight.from,
      to: flight.to,
    };
  });
</script>

<Modal
  bind:open
  class="md:max-w-full flex flex-col md:h-full md:rounded-none!"
  drawerNoPadding
  historyUrl={() => urlForView('flights')}
>
  <div class="max-md:max-h-[calc(100dvh-200px)] max-md:overflow-auto">
    <div class="flex flex-col gap-2 max-md:px-4 max-md:py-4">
      {#if hasTempFilters}
        <div class="flex flex-col gap-1">
          {#if tempFilterAirport?.airport}
            <h3 class="text-sm font-thin text-muted-foreground">
              {tempFilterAirport.label}
            </h3>
            <h2
              class="flex items-center gap-2 text-2xl font-bold tracking-tight"
            >
              <img
                src="https://flagcdn.com/{tempFilterAirport.airport.country.toLowerCase()}.svg"
                alt={tempFilterAirport.airport.country}
                class="h-5 w-8"
              />
              {tempFilterAirport.airport.iata ?? tempFilterAirport.airport.icao}
              <span class="text-base font-normal text-muted-foreground">
                {tempFilterAirport.airport.name}
              </span>
            </h2>
          {:else if tempFilterRoute}
            <h3 class="text-sm font-thin text-muted-foreground">Route</h3>
            <h2
              class="text-2xl font-bold tracking-tight flex items-center gap-2"
            >
              <img
                src="https://flagcdn.com/{tempFilterRoute.from.country.toLowerCase()}.svg"
                alt={tempFilterRoute.from.country}
                class="w-6 h-4"
              />
              {tempFilterRoute.from.iata ?? tempFilterRoute.from.icao}
              <ArrowLeftRight class="text-muted-foreground" />
              <img
                src="https://flagcdn.com/{tempFilterRoute.to.country.toLowerCase()}.svg"
                alt={tempFilterRoute.to.country}
                class="w-6 h-4"
              />
              {tempFilterRoute.to.iata ?? tempFilterRoute.to.icao}
            </h2>
          {/if}
        </div>
      {:else}
        <h2 class="text-3xl font-bold tracking-tight">All Flights</h2>
      {/if}

      {#if focusedFlightOutsideFilters}
        <p class="text-xs text-muted-foreground">
          Selected flight is shown outside the active filters.
        </p>
      {/if}

      <Toolbar
        bind:filters
        bind:tempFilters
        bind:flights
        bind:selecting
        bind:selectedFlights
        bind:page
        pageCount={flightListPages.length}
        {showingFrom}
        {showingTo}
        {hasTempFilters}
        numOfFlights={filteredFlights.length}
        canSelect={canBulkDelete}
        modalOpen={open &&
          !addFlightOpen &&
          !mobileEditOpen &&
          !deleteModalOpen}
        onAddFlight={!canCreateFlight
          ? undefined
          : () => {
              addFlightOpen = true;
            }}
      />
    </div>
    {#if flightsByYear.length === 0}
      <EmptyFlightsState
        {flights}
        {hasTempFilters}
        onShowAllFlights={hasTempFilters ? clearTempFilters : undefined}
        onAddFlight={!canCreateFlight
          ? undefined
          : () => {
              addFlightOpen = true;
            }}
      />
    {:else if !$isMediumScreen}
      <MobileFlightList
        bind:this={mobileFlightListRef}
        {flightsByYear}
        selecting={canBulkDelete ? selecting : false}
        bind:selectedFlights
        onEdit={handleMobileEdit}
        onDelete={handleDelete}
        {canUpdateFlight}
        {canDeleteFlight}
        onShowOnMap={readonly || !onNavigate ? undefined : showFlightOnMap}
        {moveOptions}
        onMove={(flight, direction) => moveFlight?.(flight.id, direction)}
        {readonly}
      />
      <div class="h-[130px] sm:h-[90px]"></div>
    {:else}
      <ScrollArea type="hover">
        <div
          class={cn(
            'hidden gap-y-2 md:grid md:grid-cols-[max-content_12px_minmax(12rem,1fr)_12px_auto] lg:grid-cols-[max-content_12px_minmax(0,12rem)_12px_minmax(16rem,1fr)_12px_auto] xl:grid-cols-[max-content_12px_minmax(0,12rem)_12px_minmax(0,12rem)_12px_minmax(18rem,1fr)_12px_auto]',
            {
              'gap-y-4': showPassengerDetails,
            },
          )}
          use:autoAnimate
        >
          {#each flightsByYear as { year, groups } (year)}
            {#if groups[0]?.startsPastSection}
              <PastFlightsDivider class="col-span-full" />
            {/if}
            {#if year !== 0}
              <LabelledSeparator class="col-span-full mt-4">
                <h3
                  class="border px-4 py-1 rounded-full border-dashed text-sm font-medium leading-7"
                >
                  {year}
                </h3>
              </LabelledSeparator>
            {/if}
            {#each groups as group, groupIndex (group.key)}
              {#if group.startsPastSection && groupIndex > 0}
                <PastFlightsDivider class="col-span-full" />
              {/if}
              <!-- Legs connected by a layover share one block: the grid gap and
                   the borders between them are dropped. -->
              <div class="col-span-full grid grid-cols-subgrid gap-y-0">
                {#each group.flights as flight, legIndex (flight.id)}
                  {@const continuesAbove = legIndex > 0}
                  {@const continuesBelow = legIndex < group.flights.length - 1}
                  {@const outlined = canBulkDelete && selecting}
                  <div
                    id="flight-list-row-{flight.id}"
                    class="relative col-span-full grid grid-cols-subgrid scroll-mt-24 rounded-lg"
                  >
                    {#if showPassengerDetails && flight.passengerLabels.length}
                      {@render passengerBadge(flight.passengerLabels)}
                    {/if}
                    <Card
                      onclick={() => {
                        if (canBulkDelete && selecting) {
                          if (selectedFlights.includes(flight.id)) {
                            selectedFlights = selectedFlights.filter(
                              (id) => id !== flight.id,
                            );
                          } else {
                            selectedFlights = [...selectedFlights, flight.id];
                          }
                        }
                      }}
                      level="2"
                      class={cn(
                        'col-span-full grid grid-cols-subgrid items-center p-3',
                        {
                          'rounded-t-none': continuesAbove,
                          'rounded-b-none': continuesBelow,
                          // Legs of one trip drop the borders that would sit
                          // between them, and the block keeps a single drop
                          // shadow cast by its bottom-most leg. While selecting,
                          // every card keeps its own outline instead.
                          'border-t-0': continuesAbove && !outlined,
                          'border-b-0 shadow-none': continuesBelow && !outlined,
                          'cursor-pointer border-zinc-600 border-dotted border-2':
                            outlined,
                          'border-destructive border-solid':
                            outlined && selectedFlights.includes(flight.id),
                        },
                      )}
                    >
                      {#if flight.hasDateDisplay}
                        <div class="flex min-w-max items-center">
                          <div class="flex w-11 shrink-0 justify-center">
                            <AirlineIcon
                              airline={flight.airline}
                              size={36}
                              fallback="plane"
                            />
                          </div>
                          <Separator orientation="vertical" class="mx-3 h-10" />
                          <div
                            class="flex min-w-max shrink-0 flex-col whitespace-nowrap"
                          >
                            {@render flightTimes(flight)}
                          </div>
                        </div>
                      {:else}
                        <div aria-hidden="true"></div>
                      {/if}
                      <div aria-hidden="true"></div>
                      <div class="hidden min-w-0 flex-col lg:flex">
                        {@render seatAndAirline(flight)}
                      </div>
                      <div class="hidden lg:block" aria-hidden="true"></div>
                      <div class="hidden min-w-0 flex-col xl:flex">
                        {@render flightAndTailNumber(flight)}
                      </div>
                      <div class="hidden xl:block" aria-hidden="true"></div>
                      <div class="flex min-w-0 px-4 lg:px-8 xl:px-12">
                        <div
                          class="w-full grid grid-cols-[auto_1fr_auto] gap-3"
                        >
                          {@render airport(flight.from)}
                          <div class="h-full flex flex-col justify-center">
                            <div class="relative">
                              <div
                                class="relative w-full h-px border-b border-dashed border-dark-2 dark:border-zinc-500"
                              >
                                <div
                                  class="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 px-1 bg-card dark:bg-dark-2 text-dark-2 dark:text-zinc-500"
                                >
                                  <div class="flex flex-col items-center">
                                    <Plane size="20" />
                                    <span class="text-xs"
                                      >{flight.durationDisplay}</span
                                    >
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                          {@render airport(flight.to)}
                        </div>
                      </div>
                      <div aria-hidden="true"></div>
                      <div
                        class="hidden items-center justify-end gap-3 md:flex"
                      >
                        <FlightIndicators indicators={flight.indicators} />
                        {#if !readonly}
                          {@render actions(flight)}
                        {/if}
                      </div>
                    </Card>
                  </div>
                {/each}
              </div>
            {/each}
          {/each}
        </div>
        <div class="h-[90px]"></div>
      </ScrollArea>
    {/if}
  </div>

  <!-- Add Flight Modal -->
  <AddFlightModal bind:open={addFlightOpen} />

  <!-- Mobile Edit Modal -->
  {#if mobileEditFlight}
    {#key mobileEditFlight.id}
      <EditFlightModal
        flight={mobileEditFlight}
        bind:open={mobileEditOpen}
        showTrigger={false}
      />
    {/key}
  {/if}

  <!-- Delete Confirmation -->
  <DeleteFlightModal
    bind:open={deleteModalOpen}
    flight={deleteFlightData}
    onConfirm={confirmDelete}
  />
</Modal>

{#snippet flightTimes(flight: (typeof formattedFlights)[number])}
  <div class="flex items-center" data-testid="flight-time-departure">
    <PlaneTakeoff size="16" class="mr-1" />
    {#if flight.depAt}
      <TimeDisplay
        date={flight.depAt}
        dateStyle="compact"
        airportTz={flight.from?.tz}
        airportLabel={flight.from?.iata}
        side="right"
        timing={flight.depTiming}
        actualDate={flight.departure}
        scheduledDate={flight.depScheduled}
        class={cn(
          'text-sm',
          flight.depIsActual ? timingClass(flight.depTiming.status) : {},
        )}
      />
    {:else if flight.depFallback}
      <p class="text-sm">{flight.depFallback}</p>
    {/if}
  </div>
  <div class="flex items-center" data-testid="flight-time-arrival">
    {#if flight.arrAt}
      <PlaneLanding size="16" class="mr-1" />
      <TimeDisplay
        date={flight.arrAt}
        dateStyle="compact"
        airportTz={flight.to?.tz}
        airportLabel={flight.to?.iata}
        side="right"
        timing={flight.arrTiming}
        actualDate={flight.arrival}
        scheduledDate={flight.arrScheduled}
        class={cn(
          'text-sm overflow-hidden text-ellipsis whitespace-nowrap',
          flight.arrIsActual ? timingClass(flight.arrTiming.status) : {},
        )}
      />
    {/if}
    <p class="text-sm text-transparent">.</p>
  </div>
{/snippet}

{#snippet seatAndAirline(flight: (typeof formattedFlights)[number])}
  {#if flight.seat || flight.airline}
    <Tooltip.AutoTooltip
      text={flight.seat ?? flight.airline?.name ?? ''}
      class="text-sm truncate"
    />
  {:else}
    <p class="text-sm text-transparent">.</p>
  {/if}
  {#if flight.airline && flight.seat}
    <Tooltip.AutoTooltip
      text={flight.airline.name}
      class="text-sm text-muted-foreground truncate"
    />
  {:else}
    <p class="text-sm text-transparent">.</p>
  {/if}
{/snippet}

{#snippet flightAndTailNumber(flight: (typeof formattedFlights)[number])}
  {@const hasAircraftDetails = flight.aircraft || flight.aircraftReg}
  {#if flight.flightNumber}
    <Tooltip.AutoTooltip text={flight.flightNumber} class="text-sm truncate" />
  {:else if hasAircraftDetails}
    {@render aircraftLine(flight, '')}
  {:else}
    <p class="text-sm text-transparent">.</p>
  {/if}
  {#if flight.flightNumber && hasAircraftDetails}
    {@render aircraftLine(flight, 'text-muted-foreground')}
  {:else}
    <p class="text-sm text-transparent">.</p>
  {/if}
{/snippet}

{#snippet aircraftLine(
  flight: (typeof formattedFlights)[number],
  className: string,
)}
  {#if showTailNumberLinks && flight.aircraftReg}
    <div class={cn('flex min-w-0 text-sm', className)}>
      {#if flight.aircraft?.name}
        <div class="grid min-w-0 grid-cols-[minmax(0,1fr)]">
          <Tooltip.AutoTooltip text={flight.aircraft.name} class="truncate" />
        </div>
        <span class="shrink-0"
          >&nbsp;(<TailNumberLink reg={flight.aircraftReg} />)</span
        >
      {:else}
        <TailNumberLink reg={flight.aircraftReg} />
      {/if}
    </div>
  {:else}
    <Tooltip.AutoTooltip
      text={formatAircraft(flight)}
      class={cn('text-sm truncate', className)}
    />
  {/if}
{/snippet}

{#snippet actions(flight: (typeof formattedFlights)[number])}
  {@const canMap = !!onNavigate && canShowFlightOnMap(flight)}
  {@const moves = canUpdateFlight(flight)
    ? moveOptions.get(flight.id)
    : undefined}
  {@const canDelete = canDeleteFlight(flight)}
  <div class="flex items-center gap-2">
    {#if canUpdateFlight(flight)}
      <EditFlightAction {flight} triggerDisabled={selecting} />
    {/if}
    {#if canMap || moves || canDelete}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger disabled={selecting}>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="outline"
              size="icon"
              aria-label="More actions"
              title="More actions"
              data-testid="flight-actions-button"
            >
              <EllipsisVertical size={16} />
            </Button>
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          {@render flightMenuItems(flight, { canMap, moves, canDelete })}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    {/if}
  </div>
{/snippet}

{#snippet flightMenuItems(
  flight: FlightData,
  {
    canMap,
    moves,
    canDelete,
  }: { canMap: boolean; moves: MoveOptions | undefined; canDelete: boolean },
)}
  {#if canMap}
    <DropdownMenu.Item onSelect={() => showFlightOnMap(flight)}>
      <MapPin size={16} />
      Show on map
    </DropdownMenu.Item>
  {/if}
  {#if moves?.later}
    <DropdownMenu.Item onSelect={() => moveFlight?.(flight.id, 'later')}>
      <ArrowUp size={16} />
      Move later
    </DropdownMenu.Item>
  {/if}
  {#if moves?.earlier}
    <DropdownMenu.Item onSelect={() => moveFlight?.(flight.id, 'earlier')}>
      <ArrowDown size={16} />
      Move earlier
    </DropdownMenu.Item>
  {/if}
  {#if canDelete}
    {#if canMap || moves}
      <DropdownMenu.Separator />
    {/if}
    <DropdownMenu.Item
      variant="destructive"
      onSelect={() => handleDelete(flight)}
    >
      <Trash2 size={16} />
      Delete
    </DropdownMenu.Item>
  {/if}
{/snippet}

{#snippet passengerBadge(passengers: string[])}
  {@const label =
    passengers.length > 1
      ? `${passengers[0]} +${passengers.length - 1}`
      : passengers[0]}
  {@const needsTooltip = passengers.length > 1}
  <Badge
    variant="secondary"
    class="absolute right-3 -top-2.5 z-10 max-w-32 truncate text-[11px] shadow-sm"
  >
    {#if needsTooltip}
      <Tooltip.Root disableHoverableContent delayDuration={0}>
        <Tooltip.Trigger class="truncate">{label}</Tooltip.Trigger>
        <Tooltip.Content>{passengers.join(', ')}</Tooltip.Content>
      </Tooltip.Root>
    {:else}
      {label}
    {/if}
  </Badge>
{/snippet}

{#snippet airport(airport: Airport | null)}
  <div class="w-20 flex flex-col items-center justify-center">
    <div class="flex items-center gap-1.5">
      {#if airport}
        <img
          src="https://flagcdn.com/{airport.country.toLowerCase()}.svg"
          alt={airport.country}
          loading="lazy"
          decoding="async"
          class="h-4 w-6 shrink-0 rounded object-cover shadow-sm"
        />
      {/if}
      <span class="text-lg font-bold">
        {airport?.iata || airport?.icao || 'N/A'}
      </span>
    </div>
    <Tooltip.AutoTooltip
      text={airport?.name || 'Deleted Airport'}
      class="text-center w-32 text-xs text-muted-foreground truncate"
    />
  </div>
{/snippet}
