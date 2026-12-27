import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mapPreferences } from './map/map-preferences.svelte';
import { readFlightScope, writeFlightScope } from './flight/scope';
import {
  closeMapDetails,
  flightScopeState,
  focusAirportRoutes,
  focusMapDetails,
  getFlightRouteDisplay,
  getFocusedRouteDisplay,
  isFocusedFlight,
  mapDetailsState,
  openAirportDetails,
  openFlightDetails,
  openRouteDetails,
  restoreFlightScope,
  setFlightScope,
  setRouteDisplayPreference,
  toggleFocusedRouteDisplay,
} from './state.svelte';

const onRoute = { id: 1, from: { id: 10 }, to: { id: 20 } };
const onReverseRoute = { id: 2, from: { id: 20 }, to: { id: 10 } };
const elsewhere = { id: 3, from: { id: 10 }, to: { id: 30 } };

describe('focused route display', () => {
  beforeEach(() => {
    closeMapDetails();
    mapPreferences.routeDisplay = 'tracks';
  });

  it('follows the map setting until toggled', () => {
    openFlightDetails(1);
    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');

    mapPreferences.routeDisplay = 'points';
    expect(getFlightRouteDisplay(onRoute)).toBe('points');
  });

  it('switches only the focused flight', () => {
    openFlightDetails(1);
    toggleFocusedRouteDisplay();

    expect(getFlightRouteDisplay(onRoute)).toBe('points');
    expect(getFlightRouteDisplay(onReverseRoute)).toBe('tracks');
  });

  it('switches both directions of the focused route and nothing else', () => {
    openRouteDetails({ a: '10', b: '20' });
    toggleFocusedRouteDisplay();

    expect(getFlightRouteDisplay(onRoute)).toBe('points');
    expect(getFlightRouteDisplay(onReverseRoute)).toBe('points');
    expect(getFlightRouteDisplay(elsewhere)).toBe('tracks');
  });

  it('can show tracks for the focused route when the map shows arcs', () => {
    mapPreferences.routeDisplay = 'points';
    openRouteDetails({ a: '10', b: '20' });
    toggleFocusedRouteDisplay();

    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');
    expect(getFlightRouteDisplay(elsewhere)).toBe('points');
  });

  it('never writes the toggle to the map setting', () => {
    openFlightDetails(1);
    toggleFocusedRouteDisplay();

    expect(mapPreferences.routeDisplay).toBe('tracks');
    expect(mapPreferences).not.toHaveProperty('focusedRouteDisplay');
  });

  it('drops the override when toggled back', () => {
    openFlightDetails(1);
    toggleFocusedRouteDisplay();
    toggleFocusedRouteDisplay();

    expect(mapDetailsState.focusedRouteDisplay).toBeNull();
    expect(getFocusedRouteDisplay()).toBe('tracks');
  });

  it('resets when the pane closes', () => {
    openFlightDetails(1);
    toggleFocusedRouteDisplay();
    closeMapDetails();

    expect(mapDetailsState.focusedRouteDisplay).toBeNull();
    openFlightDetails(1);
    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');
  });

  it('resets when the pane moves to something else', () => {
    openRouteDetails({ a: '10', b: '20' });
    toggleFocusedRouteDisplay();
    openFlightDetails(1);
    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');

    toggleFocusedRouteDisplay();
    openRouteDetails({ a: '10', b: '20' });
    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');

    toggleFocusedRouteDisplay();
    openAirportDetails(10);
    expect(mapDetailsState.focusedRouteDisplay).toBeNull();
  });

  it('ignores the toggle without a focused flight or route', () => {
    toggleFocusedRouteDisplay();
    expect(mapDetailsState.focusedRouteDisplay).toBeNull();

    openAirportDetails(10);
    toggleFocusedRouteDisplay();
    expect(mapDetailsState.focusedRouteDisplay).toBeNull();
    expect(isFocusedFlight(onRoute)).toBe(false);
  });

  it('lets the map setting take over from the toggle', () => {
    openFlightDetails(1);
    toggleFocusedRouteDisplay();
    setRouteDisplayPreference('tracks');

    expect(getFlightRouteDisplay(onRoute)).toBe('tracks');

    setRouteDisplayPreference('points');
    expect(getFlightRouteDisplay(onRoute)).toBe('points');
    expect(getFlightRouteDisplay(elsewhere)).toBe('points');
  });
});

describe('airport routes view', () => {
  beforeEach(() => {
    closeMapDetails();
  });

  it('opens an airport on the airport itself', () => {
    openAirportDetails(10);
    focusAirportRoutes();
    openAirportDetails(20);

    expect(mapDetailsState.selection).toEqual({
      type: 'airport',
      airportId: 20,
      view: 'airport',
    });
  });

  it('switches between the routes and the airport', () => {
    openAirportDetails(10);
    const request = mapDetailsState.focusRequest;

    focusAirportRoutes();
    expect(mapDetailsState.selection).toMatchObject({ view: 'routes' });

    focusMapDetails();
    expect(mapDetailsState.selection).toMatchObject({ view: 'airport' });
    expect(mapDetailsState.focusRequest).toBe(request + 2);
  });

  it('ignores the routes view without an airport selected', () => {
    openFlightDetails(1);
    const request = mapDetailsState.focusRequest;

    focusAirportRoutes();

    expect(mapDetailsState.selection).toEqual({ type: 'flight', flightId: 1 });
    expect(mapDetailsState.focusRequest).toBe(request);
  });
});

describe('restoring the flight scope', () => {
  const admin = { canReadAny: true, userIds: new Set(['other']) };
  const member = { canReadAny: false, userIds: new Set<string>() };
  let user = 0;
  // The scope comes back once per user, so every test signs in someone new.
  const nextUser = () => `user-${++user}`;

  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts on the stored scope and keeps later choices', () => {
    const userId = nextUser();
    writeFlightScope(userId, { scope: 'all' });

    restoreFlightScope(userId, admin);
    expect(flightScopeState.current).toEqual({ scope: 'all' });

    setFlightScope({ scope: 'user', userId: 'other' });
    expect(readFlightScope(userId)).toEqual({ scope: 'user', userId: 'other' });
  });

  it('leaves a choice made during the visit alone', () => {
    const userId = nextUser();
    restoreFlightScope(userId, admin);
    setFlightScope({ scope: 'all' });
    writeFlightScope(userId, { scope: 'user', userId: 'other' });

    restoreFlightScope(userId, admin);

    expect(flightScopeState.current).toEqual({ scope: 'all' });
  });

  it('starts the next user on their own flights', () => {
    const first = nextUser();
    writeFlightScope(first, { scope: 'all' });
    restoreFlightScope(first, admin);

    restoreFlightScope(nextUser(), admin);

    expect(flightScopeState.current).toEqual({ scope: 'mine' });
    expect(readFlightScope(first)).toEqual({ scope: 'all' });
  });

  it('forgets a scope the user can no longer be shown', () => {
    const userId = nextUser();
    writeFlightScope(userId, { scope: 'all' });

    restoreFlightScope(userId, member);

    expect(flightScopeState.current).toEqual({ scope: 'mine' });
    expect(readFlightScope(userId)).toEqual({ scope: 'mine' });
  });

  it('can start one visit on the user\u2019s own flights and keep the choice', () => {
    const userId = nextUser();
    writeFlightScope(userId, { scope: 'user', userId: 'other' });

    restoreFlightScope(userId, admin, { ownFlightsThisVisit: true });

    expect(flightScopeState.current).toEqual({ scope: 'mine' });
    expect(readFlightScope(userId)).toEqual({ scope: 'user', userId: 'other' });
  });

  it('forgets an unshowable scope on such a visit too', () => {
    const userId = nextUser();
    writeFlightScope(userId, { scope: 'user', userId: 'deleted' });

    restoreFlightScope(userId, admin, { ownFlightsThisVisit: true });

    expect(flightScopeState.current).toEqual({ scope: 'mine' });
    expect(readFlightScope(userId)).toEqual({ scope: 'mine' });
  });
});
