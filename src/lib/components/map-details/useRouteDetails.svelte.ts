import { sortByDepartureDesc } from '#lib/components/modals/list-flights/flight-list-groups.ts';
import {
  normalizeRoute,
  routeMatchesEndpoints,
  type Route,
} from '#lib/flight/route.ts';
import { type FlightFilters } from '#lib/components/flight-filters/types.ts';
import type { NavigateFlights } from '#lib/flight/navigation.ts';
import { mapDetailsState, openFlightDetails } from '#lib/state.svelte.ts';
import { isCompletedFlight } from '#lib/flight/timeline.ts';
import { type FlightData } from '#lib/utils/index.ts';
import { greatCircleDistance } from '#lib/flight/distance.ts';
import {
  convertDistance,
  formatCompactFlightDate,
} from '#lib/utils/preferences/index.ts';
import { getViewerPreferences } from '#lib/utils/preferences/viewer.ts';

export function useRouteDetails(
  flights: () => FlightData[],
  filters: () => FlightFilters | undefined,
  onNavigate: NavigateFlights,
  trackedFlightIds: () => ReadonlySet<number>,
) {
  const prefs = $derived(getViewerPreferences());

  let now = $state(new Date());

  const selectedRoute = $derived.by(() => {
    const selection = mapDetailsState.selection;
    return selection?.type === 'route' ? selection.route : null;
  });

  $effect(() => {
    if (!selectedRoute) return;
    now = new Date();
    const id = setInterval(() => {
      now = new Date();
    }, 30_000);
    return () => clearInterval(id);
  });

  const matchesRoute = (flight: FlightData, route: Route) => {
    return routeMatchesEndpoints(flight.from?.id, flight.to?.id, route);
  };

  const routeFlights = $derived.by(() => {
    if (!selectedRoute) return [];
    return sortByDepartureDesc(
      flights().filter((flight) => matchesRoute(flight, selectedRoute)),
    );
  });

  const routeAirports = $derived.by(() => {
    if (!selectedRoute) return null;
    const flight = routeFlights.find((f) => f.from && f.to);
    if (!flight?.from || !flight.to) return null;

    if (flight.from.id.toString() === selectedRoute.a) {
      return { from: flight.from, to: flight.to };
    }
    return { from: flight.to, to: flight.from };
  });

  const airlineCount = $derived.by(() => {
    const ids = new Set<number>();
    for (const flight of routeFlights) {
      if (flight.airline) ids.add(flight.airline.id);
    }
    return ids.size;
  });

  // The route's own length, not any one flight's flown distance.
  const distance = $derived.by(() => {
    const km = routeAirports
      ? greatCircleDistance(routeAirports.from, routeAirports.to)
      : null;
    if (km === null) return null;
    return Math.round(convertDistance(km, prefs));
  });

  const lastFlownLabel = $derived.by(() => {
    const flight = routeFlights.find(
      (f) => f.date && isCompletedFlight(f.raw, now),
    );
    if (!flight?.date) return null;
    return formatCompactFlightDate(flight.date, flight.datePrecision ?? 'day');
  });

  const routeFilterActive = $derived.by(() => {
    const f = filters();
    if (!f || !selectedRoute) return false;
    return (
      f.routes.length === 1 &&
      f.routes[0]?.a === selectedRoute.a &&
      f.routes[0]?.b === selectedRoute.b &&
      !f.options.departureAirports &&
      !f.options.arrivalAirports &&
      f.airportsEither.length === 0
    );
  });

  const toggleRouteFilter = () => {
    const f = filters();
    if (!f || !selectedRoute) return;

    if (routeFilterActive) {
      f.routes = [];
      return;
    }

    delete f.options.departureAirports;
    delete f.options.arrivalAirports;
    f.airportsEither = [];
    f.routes = [normalizeRoute(selectedRoute.a, selectedRoute.b)];
  };

  const showAllFlights = () => {
    if (!selectedRoute) return;
    void onNavigate({
      destination: 'list',
      focus: { type: 'route', route: selectedRoute },
    });
  };

  const showFlight = (flightId: number) => {
    // Open the flight's details pane; while it's open the map isolates that
    // flight (a derived view of the pane state, not a persistent filter).
    openFlightDetails(flightId);
  };

  const hasTrack = (flightId: number) => trackedFlightIds().has(flightId);

  return {
    hasTrack,
    get prefs() {
      return prefs;
    },
    get now() {
      return now;
    },
    get selectedRoute() {
      return selectedRoute;
    },
    get routeFlights() {
      return routeFlights;
    },
    get routeAirports() {
      return routeAirports;
    },
    get airlineCount() {
      return airlineCount;
    },
    get distance() {
      return distance;
    },
    get lastFlownLabel() {
      return lastFlownLabel;
    },
    get routeFilterActive() {
      return routeFilterActive;
    },
    toggleRouteFilter,
    showAllFlights,
    showFlight,
  };
}
