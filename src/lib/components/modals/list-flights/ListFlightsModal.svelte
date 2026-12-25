<script lang="ts">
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
  import { tick, untrack } from 'svelte';

  import { loadFlightForEditor } from '../edit-flight/load-flight';

  import DeleteFlightModal from './DeleteFlightModal.svelte';
  import EditFlightAction from './EditFlightAction.svelte';
  import EmptyFlightsState from './EmptyFlightsState.svelte';
  import { buildFlightIndicators } from './flight-indicators';
  import FlightIndicators from './FlightIndicators.svelte';
  import { growOnlyEdgeColumns } from './grow-only-columns';
  import {
    buildFlightListYears,
    flattenFlightListYears,
    sortByDepartureDesc,
  } from './flight-list-groups';
  import { FlightListWindow } from './flight-list-window.svelte';
  import { FlightListYears } from './flight-list-years.svelte';
  import { createFlightListAccess } from './flight-list-access';
  import MobileFlightList from './MobileFlightList.svelte';
  import PastFlightsDivider from './PastFlightsDivider.svelte';
  import StickyYear from './StickyYear.svelte';
  import TailNumberLink from './TailNumberLink.svelte';
  import Toolbar from './Toolbar.svelte';
  import YearRail from './YearRail.svelte';

  import { page as appPage } from '$app/state';
  import type { Airport } from '#lib/db/types.ts';
  import { AirlineIcon, TimeDisplay } from '#lib/components/display/index.ts';
  import { routeMatchesEndpoints } from '#lib/flight/route.ts';
  import {
    clearTempFilters as clearTempFilterValues,
    hasTempFilters as hasActiveTempFilters,
    type TempFilters,
  } from '#lib/flight/drill-down-filters.ts';
  import { type FlightFilters } from '#lib/components/flight-filters/types.ts';
  import { hasFlightFilters } from '#lib/components/flight-filters/model.ts';
  import {
    AddFlightModal,
    EditFlightModal,
  } from '#lib/components/modals/index.ts';
  import { Badge } from '#lib/components/ui/badge/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
  import { Modal, ModalCloseButton } from '#lib/components/ui/modal/index.ts';
  import { ScrollArea } from '#lib/components/ui/scroll-area/index.ts';
  import {
    LabelledSeparator,
    Separator,
  } from '#lib/components/ui/separator/index.ts';
  import * as Tooltip from '#lib/components/ui/tooltip/index.ts';
  import type { NavigateFlights } from '#lib/flight/navigation.ts';
  import {
    FLIGHT_TIME_VIEW_COPY,
    matchesTimeView,
    type FlightTimeView,
  } from '#lib/flight/time-view.ts';
  import { canShowFlightOnMap } from '#lib/flight/visibility.ts';
  import {
    appConfig,
    flightAddedState,
    flightListFocusState,
    flightScopeState,
    setFlightTimeView,
  } from '#lib/state.svelte.ts';
  import {
    cn,
    cancelHighlight,
    formatSeatForUser,
    getFlightPassengerLabels,
    highlightElement,
    scrollElementIntoView,
    type FlightData,
  } from '#lib/utils/index.ts';
  import { formatAircraft } from '#lib/utils/data/aircraft.ts';
  import {
    listMoveOptions,
    type MoveDirection,
    type MoveOptions,
  } from '#lib/flight/order.ts';
  import { buildFlightSideTimes, timingClass } from '#lib/flight/timing.ts';
  import { Duration } from '#lib/utils/datetime/index.ts';
  import {
    formatFlightDate,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';
  import { isMediumScreen } from '#lib/utils/size.ts';
  import { urlForView } from '#lib/view-paths.ts';

  let {
    open = $bindable<boolean>(),
    filters = $bindable<FlightFilters | undefined>(),
    tempFilters = $bindable<TempFilters | undefined>(),
    flights,
    filteredFlights,
    timeView,
    referenceTime,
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
    /** Unset where there is no Upcoming/Past choice, as on share pages. */
    timeView?: FlightTimeView;
    /** The moment the page split flights into upcoming and past at. */
    referenceTime?: Date;
    focusedFlightOutsideFilters?: boolean;
    deleteFlight?: (id: number) => Promise<void>;
    moveFlight?: (id: number, direction: MoveDirection) => Promise<void>;
    readonly?: boolean;
    seatUserId?: string;
    showPassengerDetails?: boolean;
    trackedFlightIds?: Set<number>;
    onNavigate?: NavigateFlights;
  } = $props();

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

    return sortByDepartureDesc(
      data.map((f) => {
        const dep = buildFlightSideTimes(f, 'departure');
        const arr = buildFlightSideTimes(f, 'arrival');

        return {
          ...f,
          from: f.from,
          to: f.to,
          durationDisplay: f.duration
            ? Duration.fromSeconds(f.duration).toString()
            : '',
          hasDateDisplay: !!f.date,
          depAt: dep.at,
          depFallback:
            !dep.at && f.date
              ? formatFlightDate(f.date, f.datePrecision, prefs)
              : null,
          arrAt: arr.at,
          depTiming: dep.timing,
          arrTiming: arr.timing,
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

  let flightListReferenceTime = $state(new Date());

  $effect(() => {
    if (open) flightListReferenceTime = new Date();
  });

  const flightList = $derived(
    flattenFlightListYears(
      buildFlightListYears(
        formattedFlights,
        referenceTime ?? flightListReferenceTime,
      ),
    ),
  );

  // Rough heights of a block until it has rendered once and been measured.
  const listWindow = new FlightListWindow(
    () => flightList.blocks,
    (block) =>
      $isMediumScreen
        ? 8 +
          70 * block.flights.length +
          (block.startsYear ? 60 : 0) +
          (block.startsPastSection ? 41 : 0)
        : 89 * block.flights.length + (block.startsPastSection ? 33 : 1),
  );

  /** Height of the year pinned over the top of the list on phones. */
  const PINNED_YEAR_HEIGHT = 56;
  /** Height of the header pinned over the top of the list on wider screens. */
  let headerHeight = $state(0);
  let header = $state<HTMLElement>();
  // The dialog counts anything inside its scrollport as visible, so keyboard
  // focus moving onto a row under the pinned header wouldn't scroll it out.
  $effect(() => {
    const dialog = header?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;
    dialog.style.scrollPaddingTop = $isMediumScreen ? `${headerHeight}px` : '';
    return () => {
      dialog.style.scrollPaddingTop = '';
    };
  });
  const years = new FlightListYears(
    () => flightList,
    listWindow,
    () => ($isMediumScreen ? headerHeight : PINNED_YEAR_HEIGHT),
  );

  // Room for the most indicators any row has: 16px icons, 6px apart. Rows
  // with fewer would otherwise narrow the last column as they scroll past.
  const indicatorSlot = $derived(
    Math.max(
      0,
      22 * Math.max(0, ...formattedFlights.map((f) => f.indicators.length)) - 6,
    ),
  );

  // A new filter is a new list, so it starts from the top. A refetch after an
  // edit leaves the filters alone and keeps the reader where they were.
  const filterKey = $derived(
    JSON.stringify([filters, tempFilters, flightScopeState.current, timeView]),
  );
  let previousFilterKey: string | undefined;
  $effect(() => {
    const key = filterKey;
    untrack(() => {
      if (
        open &&
        previousFilterKey !== undefined &&
        key !== previousFilterKey
      ) {
        listWindow.scrollToTop();
      }
      previousFilterKey = key;
    });
  });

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

    const targetBlock = flightList.blocks.findIndex((block) =>
      block.flights.some((flight) => flight.id === flightId),
    );

    // Poll until the row is mounted (on mobile the list opens in a drawer that
    // animates in, so it isn't in the DOM for the first few frames), then scroll
    // to it and highlight. Re-scroll once more after a beat because rows above
    // it are measured as they render, so its position isn't final yet.
    const focusRow = (attempts = 0) => {
      const row = document.getElementById(`flight-list-row-${flightId}`);
      if (!row && targetBlock >= 0) listWindow.scrollToBlock(targetBlock);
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
  let mobileEditFlight = $state.raw<FlightData | null>(null);
  let mobileEditOpen = $state(false);

  // Reference to MobileFlightList for resetting swipeable rows
  let mobileFlightListRef: { resetAllRows: () => void } | undefined = $state();

  const handleMobileEdit = async (flight: { id: number }) => {
    const latest = await loadFlightForEditor(flight.id);
    if (!latest) {
      mobileFlightListRef?.resetAllRows();
      return;
    }
    mobileEditFlight = latest;
    mobileEditOpen = true;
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
  closeButton={false}
  historyUrl={() => urlForView('flights')}
>
  <div class="max-md:max-h-[calc(100dvh-200px)] max-md:overflow-auto">
    {#if years.show && !$isMediumScreen}
      <StickyYear
        years={flightList.years}
        current={years.current}
        visible={listWindow.viewStart > 0}
        onJump={years.jump}
      />
    {/if}
    <!-- On wider screens the title, toolbar and close button stay pinned while
         the flights scroll under them, so they're in reach anywhere in a long
         list. The negative margins and offset cover the dialog's padding, which
         a sticky element otherwise keeps clear of. -->
    <div
      class="relative flex flex-col gap-2 max-md:px-4 max-md:py-4 md:sticky md:-top-6 md:z-30 md:-mx-6 md:-mt-6 md:bg-background md:px-6 md:pt-6 md:pb-4"
      bind:clientHeight={headerHeight}
      bind:this={header}
    >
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
        <h2 class="text-3xl font-bold tracking-tight">
          {FLIGHT_TIME_VIEW_COPY[timeView ?? 'all'].heading}
        </h2>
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
        {hasTempFilters}
        {timeView}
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
      <!-- Last, so that opening the list focuses the toolbar, as before. -->
      <ModalCloseButton class="absolute right-4 top-4 hidden md:block" />
    </div>
    {#if flightList.blocks.length === 0}
      <EmptyFlightsState
        {flights}
        {hasTempFilters}
        hasFilters={hasFlightFilters(filters)}
        {timeView}
        timeViewHasFlights={!timeView ||
          flights.some(
            matchesTimeView(timeView, referenceTime ?? flightListReferenceTime),
          )}
        onShowAllTimes={() => setFlightTimeView('all')}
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
        {listWindow}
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
      <ScrollArea type="hover" class={cn(years.show && 'md:mr-10')}>
        <div
          class="hidden outline-none md:grid md:grid-cols-[minmax(var(--first-col,0px),max-content)_12px_minmax(12rem,1fr)_12px_minmax(var(--last-col,0px),auto)] lg:grid-cols-[minmax(var(--first-col,0px),max-content)_12px_minmax(0,12rem)_12px_minmax(16rem,1fr)_12px_minmax(var(--last-col,0px),auto)] xl:grid-cols-[minmax(var(--first-col,0px),max-content)_12px_minmax(0,12rem)_12px_minmax(0,12rem)_12px_minmax(18rem,1fr)_12px_minmax(var(--last-col,0px),auto)]"
          tabindex="-1"
          use:listWindow.attach
          use:growOnlyEdgeColumns={listWindow.range}
        >
          <div
            class="col-span-full"
            style:height="{listWindow.padTop}px"
            aria-hidden="true"
          ></div>
          {#each listWindow.visible as group (group.key)}
            <div
              class={cn(
                'col-span-full grid grid-cols-subgrid gap-y-2',
                showPassengerDetails && 'gap-y-4',
                group.index > 0 && (showPassengerDetails ? 'pt-4' : 'pt-2'),
              )}
              use:listWindow.measure={group.key}
            >
              {#if group.startsPastSection}
                <PastFlightsDivider class="col-span-full" />
              {/if}
              {#if group.startsYear && group.year !== 0}
                <LabelledSeparator class="col-span-full mt-4">
                  <h3
                    class="border px-4 py-1 rounded-full border-dashed text-sm font-medium leading-7"
                  >
                    {group.year}
                  </h3>
                </LabelledSeparator>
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
                                    <span class="whitespace-nowrap text-xs">
                                      {flight.durationDisplay}
                                    </span>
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
                        <div
                          class="flex justify-end"
                          style:min-width="{indicatorSlot}px"
                        >
                          <FlightIndicators indicators={flight.indicators} />
                        </div>
                        {#if !readonly}
                          {@render actions(flight)}
                        {/if}
                      </div>
                    </Card>
                  </div>
                {/each}
              </div>
            </div>
          {/each}
          <div
            class="col-span-full"
            style:height="{listWindow.padBottom}px"
            aria-hidden="true"
          ></div>
        </div>
        <div class="h-[90px]"></div>
      </ScrollArea>
    {/if}
    {#if years.show && $isMediumScreen}
      <YearRail
        years={years.marks}
        current={years.current}
        viewportHeight={listWindow.viewEnd - listWindow.viewStart}
        topInset={headerHeight}
        onJump={years.jump}
      />
    {/if}
  </div>

  <!-- Add Flight Modal -->
  <AddFlightModal bind:open={addFlightOpen} />

  <!-- Mobile Edit Modal -->
  {#if mobileEditFlight}
    {#key mobileEditFlight}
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
        class={cn('text-sm', timingClass(flight.depTiming.status))}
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
        class={cn(
          'text-sm overflow-hidden text-ellipsis whitespace-nowrap',
          timingClass(flight.arrTiming.status),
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
        <span class="shrink-0">
          &nbsp;(<TailNumberLink reg={flight.aircraftReg} />)
        </span>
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
