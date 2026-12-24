import { toast } from 'svelte-sonner';

import { page } from '$app/state';
import { flightScopeState, openModalsState } from '#lib/state.svelte.ts';
import { api, trpc } from '#lib/trpc/index.ts';
import { prepareFlightData, type FlightData } from '#lib/utils/data/data.ts';
import { completedLog } from './data';
import { applyStamps, compareStamps } from './stamp-record';
import type { Moment } from './stamps';

let moment = $state.raw<Moment | null>(null);
let view = $state.raw<typeof import('./StampMoment.svelte').default>();
export const stampState = $state({
  get moment() {
    return moment;
  },
  get view() {
    return view;
  },
  saving: 0,
});

export const endMoment = () => {
  moment = null;
};

const mine = (userId: string) =>
  page.data.user?.id === userId &&
  page.data.chrome !== false &&
  page.route.id !== '/share/[slug]' &&
  flightScopeState.current.scope === 'mine';

const record = async (userId: string, log: FlightData[], bulk: boolean) => {
  if (!mine(userId)) return false;
  const state = trpc.recap.state.utils;
  const previous = await state.fetch({ userId });
  const change = compareStamps(log, previous?.airportIds ?? null);
  if (!change) return false;
  const show = !change.initial && change.added.length > 0;
  const art = show
    ? await Promise.all([import('./stamps'), import('./StampMoment.svelte')])
    : null;
  const ids = await api.recap.record.mutate({ userId, ...change });
  if (!mine(userId)) return false;
  state.setData({ userId }, (current) => ({
    airportIds: applyStamps(previous?.airportIds ?? [], change).airportIds,
    dismissedYear: current?.dismissedYear ?? null,
  }));
  if (!art || !ids.length) return false;
  const next = art[0].momentFor(log, ids, bulk);
  if (!next || !mine(userId) || openModalsState.addFlight) return false;
  view = art[1].default;
  moment = next;
  return true;
};

// Finish a first visit's baseline before comparing a save made on that visit.
let pending = Promise.resolve(false);
export const recordStamps = (
  userId: string,
  log: FlightData[],
  bulk = false,
) => {
  pending = pending.then(() => record(userId, log, bulk)).catch(() => false);
  return pending;
};

export const notifySaved = async (message: string, refresh?: Promise<void>) => {
  const userId = page.data.user?.id;
  stampState.saving++;
  try {
    await refresh;
    if (userId && mine(userId)) {
      const flights = await trpc.flight.list.utils.fetch({ scope: 'mine' });
      const log = completedLog(prepareFlightData(flights), userId, new Date());
      if (await recordStamps(userId, log, !refresh)) return;
    }
  } catch {
    // The flight was saved even if the refresh failed.
  } finally {
    stampState.saving--;
  }
  toast.success(message);
};
