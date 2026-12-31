<script lang="ts">
  import { TZDate } from '@date-fns/tz';
  import {
    differenceInCalendarDays,
    isToday,
    isTomorrow,
    isYesterday,
    parseJSON,
  } from 'date-fns';
  import { toast } from 'svelte-sonner';
  import type { SuperForm } from 'sveltekit-superforms';
  import { z } from 'zod';

  import { page } from '$app/state';
  import type { AirportDetails } from '#lib/flight/fields.ts';
  import { AeroDataBoxCredit } from '#lib/components/display/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import { HelpTooltip } from '#lib/components/ui/tooltip/index.ts';
  import {
    getFetchedSources,
    isFutureLookupResult,
    type FetchedSources,
  } from '#lib/flight/lookup/fetched-times.ts';
  import {
    foundNearestDate,
    getLookupDate,
  } from '#lib/flight/lookup/lookup-date.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { isTrackOnRoute } from '#lib/track/candidates.ts';
  import { prepareTrackEventTimes } from '#lib/track/event-times.ts';
  import { api } from '#lib/trpc/index.ts';
  import {
    formatDate,
    formatTime,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';
  import type { flightSchema } from '#lib/zod/flight.ts';

  import FlightMergeConflictModal from './FlightMergeConflictModal.svelte';
  import {
    buildMergePlan,
    isAdded,
    isConflict,
    preferTrackTimes,
    type MergeChoices,
    type MergeField,
  } from './merge-fields';

  const prefs = $derived(getPreferences(page.data.user));

  const resultDateLabel = (date: TZDate) =>
    formatDate(date, prefs, date.timeZone);
  // A delay past midnight moves the departure off the day the flight is
  // filed under, and both cards would otherwise show the same date.
  const departsOffSchedule = (r: LookupResult) => {
    const departed = r.departure ?? r.takeoffActual;
    return (
      !!departed &&
      !!r.departureScheduled &&
      differenceInCalendarDays(departed, r.departureScheduled) !== 0
    );
  };
  const timeRange = (from: TZDate, to: TZDate) =>
    `${formatTime(from, prefs, from.timeZone)} – ${formatTime(to, prefs, to.timeZone)}`;
  const resultRelativeLabel = (date: TZDate) => {
    if (isYesterday(date)) return 'Yesterday';
    if (isTomorrow(date)) return 'Tomorrow';
    return null;
  };

  type FlightFormData = z.infer<typeof flightSchema>;
  type TimetableTab = 'scheduled' | 'actual';

  let {
    form,
    onLookupApplied,
  }: {
    form: SuperForm<z.infer<typeof flightSchema>>;
    onLookupApplied: (preferredTab: TimetableTab) => void;
  } = $props();
  const { form: formData } = form;

  // Result type after parsing - uses TZDate for timezone-aware dates
  type LookupResult = Partial<AirportDetails> & {
    from: FlightFormData['from'];
    to: FlightFormData['to'];
    departure: TZDate | null;
    arrival: TZDate | null;
    departureScheduled: TZDate | null;
    arrivalScheduled: TZDate | null;
    departureTz?: string | null;
    arrivalTz?: string | null;
    airline: FlightFormData['airline'];
    aircraft: FlightFormData['aircraft'];
    aircraftReg?: FlightFormData['aircraftReg'];
    takeoffActual?: TZDate | null;
    landingActual?: TZDate | null;
  };

  let lookupResults: LookupResult[] | null = $state(null);
  // Whether the shown results are for the nearest date rather than one given.
  let lookupUndated = $state(false);
  let isSearching = $state(false);
  // Stays after the result is applied, since the form then shows its data.
  let showsLookupData = $state(false);
  let isApplying = $state(false);

  // When set, the merge-conflict picker is shown; `resolve` returns the user's
  // per-field choices, or null if they cancelled.
  let mergeState = $state<{
    fields: MergeField[];
    applied: MergeField[];
    resolve: (choices: MergeChoices | null) => void;
  } | null>(null);

  function clearResults() {
    lookupResults = null;
  }

  function getPreferredTimetableTab(result: LookupResult): TimetableTab | null {
    const futureFlight = isFutureLookupResult(result);
    const hasActualTimes = !!(
      (!futureFlight && (result.departure || result.arrival)) ||
      result.takeoffActual ||
      result.landingActual
    );
    const hasScheduledTimes = !!(
      result.departureScheduled ||
      result.arrivalScheduled ||
      (futureFlight && (result.departure || result.arrival))
    );

    if (hasActualTimes) return 'actual';
    if (hasScheduledTimes) return 'scheduled';
    return null;
  }

  /** The lookup's times, or the attached track's where it has them. */
  function withTrackTimes(sources: FetchedSources, result: LookupResult) {
    const { track } = $formData;
    const current = {
      ...$formData,
      from: $formData.from ?? result.from,
      to: $formData.to ?? result.to,
    };
    if (!track || !isTrackOnRoute(track, current)) return sources;
    const { detected } = prepareTrackEventTimes(track, current);
    return preferTrackTimes({ current, sources, detected });
  }

  async function applyLookupResult(result: LookupResult) {
    if (!result) return;

    let aircraft = result.aircraft ?? null;
    if (!aircraft && result.aircraftReg) {
      isApplying = true;
      try {
        aircraft = await api.flight.lookupAircraftByReg.query(
          result.aircraftReg,
        );
      } catch {
        // ignore, this field is not required
      }
      isApplying = false;
    }

    const sources = withTrackTimes(
      getFetchedSources(result, isFutureLookupResult(result)),
      result,
    );
    const plan = buildMergePlan({
      current: $formData,
      result,
      aircraft,
      sources,
      formatTime: (date) => formatTime(date, prefs, date.timeZone),
    });
    const { states } = plan;

    // Conflicts (a value on both sides that differ) are resolved by the user;
    // everything else the lookup provides is applied automatically. Fields the
    // lookup has no value for are left untouched.
    const toField = ({
      key,
      label,
      currentDisplay,
      fetchedDisplay,
    }: MergeField): MergeField => ({
      key,
      label,
      currentDisplay,
      fetchedDisplay,
    });
    const conflicts = states.filter(isConflict);
    const added = states.filter(isAdded);

    let choices: MergeChoices = {};
    if (conflicts.length > 0) {
      const resolved = await new Promise<MergeChoices | null>((resolve) => {
        mergeState = {
          fields: conflicts.map(toField),
          applied: added.map(toField),
          resolve,
        };
      });
      mergeState = null;
      if (!resolved) return;
      choices = resolved;
    }

    const patch = plan.buildPatch(choices);
    formData.update((current) => ({ ...current, ...patch }));

    const preferredTimetableTab = getPreferredTimetableTab(result);

    if (preferredTimetableTab) {
      onLookupApplied(preferredTimetableTab);
    }

    clearResults();

    if (conflicts.length > 0) {
      toast.success('Flight found — fetched data conflicts with local data');
    } else if (added.length > 0) {
      toast.success('Flight found — merged new data with no conflicts');
    } else {
      toast.info('Flight found — no new data to add');
    }
  }

  function getPrimaryDate(item: LookupResult): TZDate | null {
    return (
      item.departure ??
      item.takeoffActual ??
      item.departureScheduled ??
      item.arrival ??
      item.landingActual ??
      item.arrivalScheduled ??
      null
    );
  }

  const lookupFlight = async () => {
    if (!$formData.flightNumber) {
      return;
    }

    isSearching = true;
    clearResults();

    const normalizedFlightNumber = $formData.flightNumber
      .trim()
      .replace(/\s/g, '');

    const date = getLookupDate($formData);
    let results: LookupResult[] = [];
    try {
      const tempResults = await api.flight.lookup.query({
        flightNumber: normalizedFlightNumber,
        date: date ?? undefined,
        preferredRoute:
          $formData.from || $formData.to
            ? {
                from: $formData.from?.icao ?? undefined,
                to: $formData.to?.icao ?? undefined,
              }
            : undefined,
      });
      results = tempResults.map((r) => ({
        ...r,
        airline: r.airline ?? null,
        aircraft: r.aircraft ?? null,
        departure: r.departure
          ? new TZDate(parseJSON(r.departure), r.departureTz ?? 'UTC')
          : null,
        arrival: r.arrival
          ? new TZDate(parseJSON(r.arrival), r.arrivalTz ?? 'UTC')
          : null,
        departureScheduled: r.departureScheduled
          ? new TZDate(parseJSON(r.departureScheduled), r.departureTz ?? 'UTC')
          : null,
        arrivalScheduled: r.arrivalScheduled
          ? new TZDate(parseJSON(r.arrivalScheduled), r.arrivalTz ?? 'UTC')
          : null,
        takeoffActual: r.takeoffActual
          ? new TZDate(parseJSON(r.takeoffActual), r.departureTz ?? 'UTC')
          : null,
        landingActual: r.landingActual
          ? new TZDate(parseJSON(r.landingActual), r.arrivalTz ?? 'UTC')
          : null,
      }));
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Error looking up flight';
      toast.error(message);
      isSearching = false;
      return;
    }

    isSearching = false;

    if (!Array.isArray(results) || results.length === 0) {
      toast.error('Flight not found');
      return;
    }

    showsLookupData = true;
    lookupUndated = foundNearestDate(date, results.map(getPrimaryDate));
    if (results.length === 1 && results[0] && !lookupUndated) {
      applyLookupResult(results[0]);
      return;
    }

    // Sort results by datetime ascending (oldest first)
    const sorted = results.slice().sort((a, b) => {
      const da = getPrimaryDate(a);
      const db = getPrimaryDate(b);

      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;

      return da.getTime() - db.getTime();
    });

    lookupResults = sorted;
    toast.info(
      sorted.length > 1
        ? 'Multiple flights found. Please choose one.'
        : 'Nearest flight found. Check its date.',
    );
  };
</script>

<Form.Field {form} name="flightNumber">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label class="flex gap-2">
        Flight Number
        {#if appConfig.configured?.integrations.aeroDataBoxKey}
          <HelpTooltip
            text="Set the departure date before searching to find that day's flight. Without a date, the search finds the nearest flight with this number, which you confirm before it's filled in. Origin and destination are considered if set."
          />
        {:else}
          <HelpTooltip>
            {#snippet content()}
              For more detailed results, configure the <a
                href="https://airtrail.johan.ohly.dk/docs/integrations/aerodatabox"
                target="_blank"
              >
                AeroDataBox integration.
              </a>
            {/snippet}
          </HelpTooltip>
        {/if}
      </Form.Label>
      <div class="grid grid-cols-[1fr_auto] gap-2">
        <Input
          bind:value={$formData.flightNumber}
          oninput={(e) => {
            lookupResults = null;
            $formData.flightNumber = e.currentTarget.value
              .replace(/\s/g, '')
              .toUpperCase();
          }}
          {...props}
        />
        <Button
          onclick={lookupFlight}
          disabled={!$formData.flightNumber || isSearching || isApplying}
          variant="secondary"
          class="h-full"
        >
          {isSearching ? 'Searching...' : 'Search'}
        </Button>
      </div>
    {/snippet}
  </Form.Control>
  <Form.FieldErrors />
  {#if showsLookupData}
    <AeroDataBoxCredit />
  {/if}
</Form.Field>

{#if lookupResults}
  <div class="mt-3 space-y-2">
    <div
      class="flex items-center justify-between text-sm text-muted-foreground"
    >
      <span>
        {lookupUndated
          ? `Nearest ${lookupResults.length > 1 ? 'flights' : 'flight'} with this number. Check the date`
          : 'Select your flight'}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onclick={clearResults}
        disabled={isApplying}
      >
        Clear
      </Button>
    </div>

    <div class="space-y-1.5">
      {#each lookupResults as r}
        {@const primaryDate = getPrimaryDate(r)}
        {@const isFlightToday = primaryDate && isToday(primaryDate)}
        <button
          type="button"
          onclick={() => applyLookupResult(r)}
          disabled={isApplying}
          class="group w-full rounded-lg border bg-card p-3 text-left transition-all hover:border-primary hover:shadow-sm active:scale-[0.98] {isFlightToday
            ? 'border-primary/40 bg-primary/5'
            : ''}"
        >
          <div class="flex gap-3">
            <div
              class="flex flex-col items-center justify-center rounded-md border px-2.5 py-2 {isFlightToday
                ? 'border-primary/70 bg-primary text-primary-foreground shadow-sm'
                : 'border-border bg-muted/50'} flex-shrink-0"
            >
              {#if primaryDate}
                <div class="text-xs font-bold leading-none tabular-nums">
                  {resultDateLabel(primaryDate)}
                </div>
              {:else}
                <div class="text-xs">?</div>
              {/if}
            </div>

            <div class="flex-1 min-w-0 space-y-0.5">
              <div class="flex items-baseline gap-1.5">
                {#if isFlightToday}
                  <span
                    class="rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-foreground"
                  >
                    Today
                  </span>
                {:else if primaryDate && resultRelativeLabel(primaryDate)}
                  <span class="text-xs font-medium text-muted-foreground">
                    {resultRelativeLabel(primaryDate)}
                  </span>
                {/if}
              </div>

              <div class="font-semibold text-base leading-tight">
                {r.from?.iata ?? r.from?.icao ?? '?'} → {r.to?.iata ??
                  r.to?.icao ??
                  '?'}
              </div>

              {#if r.departure && r.arrival}
                <div
                  class="text-sm font-medium tabular-nums text-muted-foreground"
                >
                  {timeRange(r.departure, r.arrival)}
                </div>
              {:else if r.departureScheduled && r.arrivalScheduled}
                <div
                  class="text-sm font-medium tabular-nums text-muted-foreground"
                >
                  Scheduled {timeRange(
                    r.departureScheduled,
                    r.arrivalScheduled,
                  )}
                </div>
              {/if}

              {#if r.departureScheduled && departsOffSchedule(r)}
                <div class="text-sm font-medium text-muted-foreground">
                  Scheduled for {resultDateLabel(r.departureScheduled)}
                </div>
              {/if}

              <div class="text-xs text-muted-foreground truncate">
                {r.airline?.name ?? r.airline?.icao ?? 'Unknown'}
              </div>
            </div>
          </div>
        </button>
      {/each}
    </div>
  </div>
{/if}

{#if mergeState}
  <FlightMergeConflictModal
    open={true}
    fields={mergeState.fields}
    applied={mergeState.applied}
    onResolve={(choices) => mergeState?.resolve(choices)}
    onCancel={() => mergeState?.resolve(null)}
  />
{/if}
