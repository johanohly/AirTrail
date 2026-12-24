import { tick } from 'svelte';
import { toast } from 'svelte-sonner';

import { waitForModalHistoryIdle } from '#lib/components/ui/modal/modal-history.ts';
import { applyStamps, compareStamps } from '#lib/recap/airport-stamps.ts';
import { completedLog } from '#lib/recap/recap-year.ts';
import { flightScopeState, openModalsState } from '#lib/state.svelte.ts';
import { api, trpc } from '#lib/trpc/index.ts';
import { prepareFlightData, type FlightData } from '#lib/utils/data/data.ts';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';

import type { NewStampNotice } from './stamp-notice';

let notice = $state.raw<NewStampNotice | null>(null);
let view = $state.raw<typeof import('./NewStampCard.svelte').default>();
export const newStamp = $state({
  importFocused: false,
  entered: false,
  confirmed: false,
  get notice() {
    return notice;
  },
  get view() {
    return view;
  },
});

/*
 * A save never goes unconfirmed.
 * A card replaces the usual save toast only after its intro has finished
 * and the server has awarded the stamps. Keep the fallback with each card
 * because its outro can finish after a subsequent save has taken its place.
 */
const fallbackToasts = new WeakMap<NewStampNotice, string>();
export const onStampCardExit = (previous: NewStampNotice) => {
  const message = fallbackToasts.get(previous);
  if (message) toast.success(message);
};
export const onStampCardEnter = () => {
  newStamp.entered = true;
};

export const dismissStampCard = () => {
  if (notice && newStamp.entered && newStamp.confirmed)
    fallbackToasts.delete(notice);
  notice = null;
  newStamp.importFocused = false;
  newStamp.entered = false;
  newStamp.confirmed = false;
};

export const stampLink = (stamp: NewStampNotice) =>
  `${resolve('/recap')}?year=${stamp.year.label}&book=stamps&stamp=${stamp.id}`;

export const openStamp = async (event: MouseEvent) => {
  if (
    !notice ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  const href = stampLink(notice);
  openModalsState.settings = false;
  openModalsState.listFlights = false;
  dismissStampCard();
  await tick();
  await waitForModalHistoryIdle();
  await goto(href);
};

export const canShowStamps = (userId: string) =>
  page.data.user?.id === userId &&
  page.data.chrome !== false &&
  page.route.id !== '/share/[slug]' &&
  flightScopeState.current.scope === 'mine';

const loadStampCard = async () => {
  const [{ buildStampNotice }, { default: component }] = await Promise.all([
    import('./stamp-notice'),
    import('./NewStampCard.svelte'),
  ]);
  return { buildStampNotice, component };
};

let preloaded: Awaited<ReturnType<typeof loadStampCard>> | undefined;
export const preloadStampCard = () => {
  if (preloaded) return;
  void loadStampCard()
    .then((card) => {
      preloaded = card;
    })
    .catch(() => undefined);
};
export const preloadForAirports = (...airports: (number | undefined)[]) => {
  const userId = page.data.user?.id;
  if (!userId || !canShowStamps(userId)) return;
  const known = trpc.recap.state.utils.getData({ userId })?.airportIds;
  if (known && airports.some((id) => id && !known.includes(id)))
    preloadStampCard();
};

// Keep writes in order, even when a flight is deleted and added back quickly.
// Only a visit needs to wait for the account to award it a stamp.
let pendingWrites = Promise.resolve();
export const waitForStampWrites = () => pendingWrites;
const writeStamps = (
  userId: string,
  change: NonNullable<ReturnType<typeof compareStamps>>,
) => {
  const state = trpc.recap.state.utils;
  state.setData({ userId }, (current) => ({
    airportIds: applyStamps(current?.airportIds ?? [], change).airportIds,
    dismissedYear: current?.dismissedYear ?? null,
  }));
  const result = pendingWrites.then(() =>
    api.recap.record.mutate(
      { userId, ...change },
      { signal: AbortSignal.timeout(5000) },
    ),
  );
  pendingWrites = result.then(
    () => undefined,
    () => state.invalidate({ userId }, { refetchType: 'none' }),
  );
  return result;
};

export const recordStamps = async (
  userId: string,
  log: FlightData[],
  busy: boolean,
) => {
  const previous = trpc.recap.state.utils.getData({ userId });
  if (previous === undefined || !canShowStamps(userId)) return;
  const change = compareStamps(log, previous?.airportIds ?? null);
  if (!change) return;
  if (!change.initial && busy) {
    if (!change.removed.length) return;
    change.added = [];
  }
  try {
    if (change.initial || !change.added.length) {
      await writeStamps(userId, change);
      return;
    }
    const { buildStampNotice, component } = await loadStampCard();
    if (!canShowStamps(userId) || openModalsState.addFlight) return;
    if (trpc.recap.state.utils.getData({ userId }) !== previous) return;
    const ids = await writeStamps(userId, change);
    if (!ids.length || !canShowStamps(userId) || openModalsState.addFlight)
      return;
    view = component;
    newStamp.entered = false;
    notice = buildStampNotice(log, ids);
    newStamp.confirmed = true;
  } catch {
    // A fresh account read on the next visit will retry unrecorded airports.
  }
};

/** Maximum wait for an import’s stamp card. */
const IMPORT_WAIT_MS = 1000;

// Superforms already hydrated the saved flight. Don't wait for the background
// list and track refresh, or the account write, to confirm a successful save.
export const notifySaved = async (message: string, flightId?: number) => {
  try {
    if (await showSaveConfirmation(message, flightId)) return;
  } catch {
    // The flight is saved, whatever happens to its stamps.
  }
  toast.success(message);
};

const reconcileNotice = (
  shown: NewStampNotice,
  accepted: NewStampNotice | null,
  message: string,
) => {
  if (!accepted) {
    dismissStampCard();
    return;
  }
  fallbackToasts.delete(shown);
  fallbackToasts.set(accepted, message);
  newStamp.entered = false;
  notice = accepted;
};

const showSaveConfirmation = async (message: string, flightId?: number) => {
  const userId = page.data.user?.id;
  if (!userId || !canShowStamps(userId)) return false;
  const known = trpc.recap.state.utils.getData({ userId });
  const flights = trpc.flight.list.utils.getData({ scope: 'mine' });
  if (!known || !flights) return false;

  const completed = (list: typeof flights) =>
    completedLog(prepareFlightData(list), userId, new Date());
  const isImport = flightId === undefined;
  const saved = completed(
    isImport ? flights : flights.filter((f) => f.id === flightId),
  );
  const added = compareStamps(saved, known.airportIds)?.added;
  if (!added?.length) return false;

  // A single save never waits for a download. An import gets a short grace period.
  let card = preloaded;
  if (!card && isImport) {
    card = await Promise.race([
      loadStampCard(),
      new Promise<undefined>((done) => setTimeout(done, IMPORT_WAIT_MS)),
    ]);
  }
  // The summary of an import can still come once Settings is closed.
  if (!canShowStamps(userId) || (isImport && !card)) return false;
  const result = writeStamps(userId, { initial: false, added, removed: [] });
  if (!card) return false;

  const { buildStampNotice, component } = card;
  const log = isImport ? saved : completed(flights);
  const shown = buildStampNotice(log, added, isImport);
  if (!shown) return false;
  fallbackToasts.set(shown, message);
  view = component;
  newStamp.entered = false;
  newStamp.confirmed = false;
  notice = shown;

  const ids = await result.catch(() => []);
  if (notice !== shown) return true;

  // Another device may already have claimed some or all of these airports.
  if (ids.length !== added.length)
    reconcileNotice(shown, buildStampNotice(log, ids, isImport), message);
  if (notice) newStamp.confirmed = true;
  return true;
};
