import { tick } from 'svelte';
import { toast } from 'svelte-sonner';

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { waitForModalHistoryIdle } from '#lib/components/ui/modal/modal-history.ts';
import { flightScopeState, openModalsState } from '#lib/state.svelte.ts';
import { api, trpc } from '#lib/trpc/index.ts';
import { prepareFlightData, type FlightData } from '#lib/utils/data/data.ts';
import { completedLog } from './data';
import { applyStamps, compareStamps } from './stamp-record';
import type { Moment } from './stamps';

let moment = $state.raw<Moment | null>(null);
let view = $state.raw<typeof import('./StampMoment.svelte').default>();
export const stampState = $state({
  importFocused: false,
  entered: false,
  confirmed: false,
  get moment() {
    return moment;
  },
  get view() {
    return view;
  },
});

/*
 * The save message a moment stands in for. It's dropped once the page has come
 * in and the account has accepted the stamps. A moment that ends sooner says
 * its message after all, so a save never goes unconfirmed.
 */
const messages = new WeakMap<Moment, string>();
export const afterMoment = (previous: Moment) => {
  const message = messages.get(previous);
  if (message) toast.success(message);
};
export const momentEntered = () => {
  stampState.entered = true;
};

export const endMoment = () => {
  if (moment && stampState.entered && stampState.confirmed)
    messages.delete(moment);
  moment = null;
  stampState.importFocused = false;
  stampState.entered = false;
  stampState.confirmed = false;
};

export const stampLink = (m: Moment) =>
  `${resolve('/recap')}?year=${m.year.label}&book=stamps&stamp=${m.id}`;

export const openStamp = async (event: MouseEvent) => {
  if (
    !moment ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  const href = stampLink(moment);
  openModalsState.settings = false;
  openModalsState.listFlights = false;
  endMoment();
  await tick();
  await waitForModalHistoryIdle();
  await goto(href);
};

export const canShowStamps = (userId: string) =>
  page.data.user?.id === userId &&
  page.data.chrome !== false &&
  page.route.id !== '/share/[slug]' &&
  flightScopeState.current.scope === 'mine';

const artwork = () =>
  Promise.all([import('./stamps'), import('./StampMoment.svelte')]);

let prepared: Awaited<ReturnType<typeof artwork>> | undefined;
export const loadArtwork = () => {
  if (prepared) return;
  void artwork()
    .then((art) => {
      prepared = art;
    })
    .catch(() => undefined);
};
export const prepareStamps = (...airports: (number | undefined)[]) => {
  const userId = page.data.user?.id;
  if (!userId || !canShowStamps(userId)) return;
  const known = trpc.recap.state.utils.getData({ userId })?.airportIds;
  if (known && airports.some((id) => id && !known.includes(id))) loadArtwork();
};

// Keep writes in order, even when a flight is deleted and added back quickly.
// Only a visit needs to wait for the account to award it a stamp.
let pending = Promise.resolve();
export const waitForStampWrites = () => pending;
const record = (
  userId: string,
  change: NonNullable<ReturnType<typeof compareStamps>>,
) => {
  const state = trpc.recap.state.utils;
  state.setData({ userId }, (current) => ({
    airportIds: applyStamps(current?.airportIds ?? [], change).airportIds,
    dismissedYear: current?.dismissedYear ?? null,
  }));
  const result = pending.then(() =>
    api.recap.record.mutate(
      { userId, ...change },
      { signal: AbortSignal.timeout(5000) },
    ),
  );
  pending = result.then(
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
      await record(userId, change);
      return;
    }
    const [{ momentFor }, component] = await artwork();
    if (!canShowStamps(userId) || openModalsState.addFlight) return;
    if (trpc.recap.state.utils.getData({ userId }) !== previous) return;
    const ids = await record(userId, change);
    if (!ids.length || !canShowStamps(userId) || openModalsState.addFlight)
      return;
    view = component.default;
    stampState.entered = false;
    moment = momentFor(log, ids);
    stampState.confirmed = true;
  } catch {
    // A fresh account read on the next visit will retry unrecorded airports.
  }
};

/** How long an import's message waits for the artwork. */
const ART_TIMEOUT = 1000;

// Superforms already hydrated the saved flight. Don't wait for the background
// list and track refresh, or the account write, to confirm a successful save.
export const notifySaved = async (message: string, flightId?: number) => {
  try {
    if (await showSaved(message, flightId)) return;
  } catch {
    // The flight is saved, whatever happens to its stamps.
  }
  toast.success(message);
};

const showSaved = async (message: string, flightId?: number) => {
  const userId = page.data.user?.id;
  if (!userId || !canShowStamps(userId)) return false;
  const known = trpc.recap.state.utils.getData({ userId });
  const flights = trpc.flight.list.utils.getData({ scope: 'mine' });
  if (!known || !flights) return false;

  const completed = (list: typeof flights) =>
    completedLog(prepareFlightData(list), userId, new Date());
  const bulk = flightId === undefined;
  const saved = completed(
    bulk ? flights : flights.filter((f) => f.id === flightId),
  );
  const added = compareStamps(saved, known.airportIds)?.added;
  if (!added?.length) return false;

  const art =
    prepared ??
    (bulk
      ? await Promise.race([
          artwork(),
          new Promise<undefined>((done) => setTimeout(done, ART_TIMEOUT)),
        ])
      : undefined);
  // The summary of an import can still come once Settings is closed.
  if (!canShowStamps(userId) || (bulk && !art)) return false;
  const result = record(userId, { initial: false, added, removed: [] });
  if (!art) return false;

  const [{ momentFor }, component] = art;
  const log = bulk ? saved : completed(flights);
  const shown = momentFor(log, added, bulk);
  if (!shown) return false;
  messages.set(shown, message);
  view = component.default;
  stampState.entered = false;
  stampState.confirmed = false;
  moment = shown;

  const ids = await result.catch(() => []);
  if (moment !== shown) return true;
  if (ids.length !== added.length) {
    const accepted = momentFor(log, ids, bulk);
    if (!accepted) {
      endMoment();
      return true;
    }
    messages.delete(shown);
    messages.set(accepted, message);
    stampState.entered = false;
    moment = accepted;
  }
  stampState.confirmed = true;
  return true;
};
