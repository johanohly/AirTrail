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
  confirmed: false,
  get moment() {
    return moment;
  },
  get view() {
    return view;
  },
});

const fallback = new WeakMap<Moment, string>();
export const afterMoment = (previous: Moment) => {
  const message = fallback.get(previous);
  if (message && !moment) toast.success(message);
};

export const endMoment = () => {
  moment = null;
  stampState.importFocused = false;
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
export const prepareStamps = (...airports: (number | undefined)[]) => {
  const userId = page.data.user?.id;
  if (prepared || !userId || !canShowStamps(userId)) return;
  const known = trpc.recap.state.utils.getData({ userId })?.airportIds;
  if (known && airports.some((id) => id && !known.includes(id)))
    void artwork()
      .then((art) => {
        prepared = art;
      })
      .catch(() => undefined);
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
    moment = momentFor(log, ids);
    stampState.confirmed = true;
  } catch {
    // A fresh account read on the next visit will retry unrecorded airports.
  }
};

// Superforms already hydrated the saved flight. Don't wait for the background
// list and track refresh, or the account write, to confirm a successful save.
export const notifySaved = async (message: string, flightId?: number) => {
  const userId = page.data.user?.id;
  let shown: Moment | null = null;
  try {
    if (!userId || !canShowStamps(userId)) return toast.success(message);
    const known = trpc.recap.state.utils.getData({ userId });
    const flights = trpc.flight.list.utils.getData({ scope: 'mine' });
    if (!known || !flights) return toast.success(message);

    const bulk = flightId === undefined;
    const saved = bulk ? flights : flights.filter((f) => f.id === flightId);
    const change = compareStamps(saved, known.airportIds);
    if (!change?.added.length) return toast.success(message);
    const log = completedLog(prepareFlightData(flights), userId, new Date());
    if (!bulk && !log.some((f) => f.id === flightId))
      return toast.success(message);
    const added = bulk
      ? compareStamps(log, known.airportIds)?.added
      : change.added;
    if (!added?.length) return toast.success(message);

    const art = prepared ?? (bulk ? await artwork() : undefined);
    if (!canShowStamps(userId)) return;
    const result = record(userId, { initial: false, added, removed: [] });
    if (!art) return toast.success(message);
    const [{ momentFor }, component] = art;
    view = component.default;
    shown = momentFor(log, added, bulk);
    stampState.confirmed = false;
    moment = shown;
    const ids = await result;
    if (moment !== shown) return;
    if (ids.length !== added.length) moment = momentFor(log, ids, bulk);
    if (moment) {
      stampState.confirmed = true;
      return;
    }
  } catch {
    if (shown && moment !== shown) return;
  }
  if (shown) {
    fallback.set(shown, message);
    endMoment();
  } else toast.success(message);
};
