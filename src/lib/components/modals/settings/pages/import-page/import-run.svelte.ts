import { toast } from 'svelte-sonner';

import {
  notifySaved,
  preloadStampCard,
} from '#lib/components/recap/home/save-confirmation.svelte.ts';
import type { IndexedFlight } from '#lib/import/model.ts';
import { checkFlights } from '#lib/import/review/check-flights.ts';
import { runImport } from '#lib/import/run-import.ts';
import type { FlightCheck } from '#lib/server/flight/check-import.ts';
import type { ImportOutcome } from '#lib/server/flight/plan-import.ts';
import { flightAddedState } from '#lib/state.svelte.ts';
import { api } from '#lib/trpc/index.ts';
import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
import { pluralize } from '#lib/utils/index.ts';

/** Redrawing thousands of routes takes longer than saving a batch. */
const SHOW_SAVED_EVERY_MS = 400;

/** How to compare flights with those in AirTrail. */
type Comparison = { dedupe: boolean; mode: 'personal' | 'restore' };

/*
 * What the server says about the flights of an import, by their place in the
 * list: first what it would do with them, and then what it did.
 */
export class ImportRun {
  checks = $state.raw<ReadonlyMap<number, FlightCheck>>(new Map());
  saved = $state.raw<ReadonlyMap<number, ImportOutcome>>(new Map());
  failures = $state.raw<ReadonlyMap<number, string>>(new Map());
  isChecking = $state(false);
  /** The import compares by itself, so it can go on without an answer. */
  checkFailed = $state(false);
  /** How many of the flights being saved are done. */
  progress = $state.raw<{ done: number; total: number } | null>(null);

  readonly isSaving = $derived(this.progress !== null);

  #round = 0;

  /** For another list of flights, as all of this goes by place in the list. */
  forget() {
    this.#round++;
    this.checks = new Map();
    this.failures = new Map();
    this.isChecking = false;
    this.checkFailed = false;
  }

  /** Asks what an import would do. Saves nothing. */
  async check(flights: IndexedFlight[], comparison: Comparison) {
    const round = ++this.#round;
    this.isChecking = true;
    this.checkFailed = false;
    // What failed gets another chance, as an answer can have changed it.
    this.failures = new Map();
    try {
      const checks = await checkFlights(flights, (batch) =>
        api.flight.checkMany.mutate({ flights: batch, ...comparison }),
      );
      if (round === this.#round) this.checks = checks;
    } catch (error) {
      console.error(error);
      if (round === this.#round) this.checkFailed = true;
    } finally {
      if (round === this.#round) this.isChecking = false;
    }
  }

  /** Whether it got through all flights. What it saved stays saved. */
  async save(
    flights: IndexedFlight[],
    { dedupe, mode }: Comparison,
  ): Promise<boolean> {
    const total = flights.length;
    let done = 0;
    let refused = 0;
    const outcomes = new Map<number, ImportOutcome>();
    const before = this.saved;
    const showSaved = () => (this.saved = new Map([...before, ...outcomes]));
    let shownAt = performance.now();
    this.progress = { done, total };
    preloadStampCard();
    try {
      await runImport(flights, {
        send: (batch) =>
          api.flight.createMany.mutate({ flights: batch, dedupe, mode }),
        onsaved: (batch) => {
          for (const [index, outcome] of batch) outcomes.set(index, outcome);
          done += batch.size;
          this.progress = { done, total };
          if (performance.now() - shownAt < SHOW_SAVED_EVERY_MS) return;
          showSaved();
          shownAt = performance.now();
        },
        onrefused: (index, problem) => {
          this.failures = new Map(this.failures).set(index, problem);
          refused++;
          this.progress = { done: ++done, total };
        },
      });
    } catch (error) {
      console.error(error);
    }
    showSaved();

    const count = (wanted: ImportOutcome) =>
      [...outcomes.values()].filter((outcome) => outcome === wanted).length;
    const added = count('new');
    const updated = count('completed');
    if (added || updated) {
      // The flights are saved, also when showing them fails.
      await invalidateFlightData().catch(console.error);
      flightAddedState.added = true;
    }
    this.progress = null;
    this.#notify({ added, updated, refused, left: total - done });
    return done === total;
  }

  /* The screen shows all of this too, but Settings can be closed by now. */
  #notify(count: {
    added: number;
    updated: number;
    refused: number;
    left: number;
  }) {
    const flights = (n: number) =>
      `${n.toLocaleString()} ${pluralize(n, 'flight')}`;
    if (count.added) void notifySaved(`Imported ${flights(count.added)}`);
    if (count.updated) toast.success(`Updated ${flights(count.updated)}`);
    if (count.refused)
      toast.error(`${flights(count.refused)} couldn't be imported`);
    if (count.left)
      toast.error(
        `AirTrail couldn't save ${flights(count.left)}. Try again in a moment`,
      );
  }
}
