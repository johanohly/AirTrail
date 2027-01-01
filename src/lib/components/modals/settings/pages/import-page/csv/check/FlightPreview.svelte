<script lang="ts">
  import { ArrowRight, ChevronLeft, ChevronRight } from '@o7/icon/lucide';

  import { page } from '$app/state';
  import { formatCustomFieldValue } from '#lib/components/modals/list-flights/flight-indicators.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import { SeatTypeLabels } from '#lib/db/types.ts';
  import {
    AIRPORT_DETAIL_NAMES,
    airportDetailLabel,
  } from '#lib/flight/fields.ts';
  import { flightReasonLabel } from '#lib/flight/reasons.ts';
  import {
    flightColumn,
    TIME_COLUMNS,
    type FlightColumnId,
    type TimeColumnId,
  } from '#lib/import/csv/flight-columns.ts';
  import { customTarget } from '#lib/import/csv/match-columns.ts';
  import type { CsvFlights, CsvSource } from '#lib/import/csv/read-flights.ts';
  import { spellDate } from '#lib/import/csv/read-values.ts';
  import { isEntityType } from '#lib/utils/custom-fields.ts';
  import { calendarDayOffset } from '#lib/utils/datetime/index.ts';
  import { formatDuration } from '#lib/utils/duration-text.ts';
  import { toTitleCase } from '#lib/utils/index.ts';
  import { formatTime, getPreferences } from '#lib/utils/preferences/index.ts';

  let { source, result }: { source: CsvSource; result: CsvFlights } = $props();

  const prefs = $derived(getPreferences(page.data.user));

  let index = $state(0);
  const flight = $derived(result.flights[index]!);
  const passenger = $derived(flight.passengers[0]!);
  const row = $derived(result.rows[index]!);
  const cells = $derived(
    source.table.rows.find((entry) => entry.row === row)!.cells,
  );

  /** What AirTrail didn't find for this flight, as the file writes it. */
  const unknown = (kind: 'airports' | 'airlines' | 'aircraft') =>
    Object.entries(result.unknowns[kind])
      .filter(([, indices]) => indices.includes(index))
      .map(([text]) => text);
  const unknownAirports = $derived(unknown('airports'));
  const from = $derived(flight.from?.name ?? unknownAirports[0]);
  const to = $derived(flight.to?.name ?? unknownAirports.at(-1));

  const zoneOf = (id: TimeColumnId) =>
    (TIME_COLUMNS[id] === 'departure' ? flight.from?.tz : flight.to?.tz) ??
    'UTC';
  const showTime = (id: TimeColumnId) => {
    const time = flight[id];
    if (!time) return null;
    const date = new Date(time);
    const days = calendarDayOffset(
      new Date(`${flight.date}T00:00:00Z`),
      'UTC',
      date,
      zoneOf(id),
    );
    const day = days ? ` (${days > 0 ? '+' : '−'}${Math.abs(days)})` : '';
    return formatTime(date, prefs, zoneOf(id)) + day;
  };
  const times = $derived.by(() => {
    const departure = showTime('departure');
    const arrival = showTime('arrival');
    return departure || arrival
      ? `, ${departure ?? 'unknown'} – ${arrival ?? 'unknown'}`
      : '';
  });

  type Detail = {
    label: string;
    value: string | null | undefined;
    isUnknown?: boolean;
  };
  const named = (id: FlightColumnId, value: Detail['value']): Detail => ({
    label: flightColumn(id).label,
    value,
  });
  const reference = (
    id: 'airline' | 'aircraft',
    name: string | undefined,
    [missing]: string[],
  ): Detail => ({
    ...named(id, name ?? missing),
    isUnknown: !name && missing !== undefined,
  });

  const details = $derived<Detail[]>(
    [
      named('flightNumber', flight.flightNumber),
      reference('airline', flight.airline?.name, unknown('airlines')),
      reference('aircraft', flight.aircraft?.name, unknown('aircraft')),
      named('aircraftReg', flight.aircraftReg),
      named(
        'duration',
        flight.duration === null
          ? null
          : formatDuration(Math.round(flight.duration / 60)),
      ),
      ...(Object.keys(TIME_COLUMNS) as TimeColumnId[])
        .filter((id) => id !== 'departure' && id !== 'arrival')
        .map((id) => named(id, showTime(id))),
      ...AIRPORT_DETAIL_NAMES.map((name) => ({
        label: airportDetailLabel(name),
        value: flight[name],
      })),
      named('seat', passenger.seat && SeatTypeLabels[passenger.seat]),
      named('seatNumber', passenger.seatNumber),
      named(
        'seatClass',
        passenger.seatClass && toTitleCase(passenger.seatClass),
      ),
      named(
        'flightReason',
        passenger.flightReason && flightReasonLabel(passenger.flightReason),
      ),
      ...source.fields.map((field): Detail => {
        const values =
          field.entityType === 'flight'
            ? flight.customFields
            : passenger.customFields;
        const value = values?.[field.key];
        if (value !== undefined && isEntityType(field.fieldType)) {
          const column = source.columns.find(
            ({ target }) => target === customTarget(field),
          )!;
          return { label: field.label, value: cells[column.index] };
        }
        return {
          label: field.label,
          value: formatCustomFieldValue(
            { fieldType: field.fieldType, value },
            prefs,
          ),
        };
      }),
    ].filter(({ value }) => value),
  );
</script>

<div class="space-y-2">
  <div class="flex items-center justify-between gap-2">
    <div>
      <h3 class="text-sm font-medium">How your flights will look</h3>
      <p class="text-xs tabular-nums text-muted-foreground" aria-live="polite">
        Flight {(index + 1).toLocaleString()} of {result.flights.length.toLocaleString()},
        row {row} in the file
      </p>
    </div>
    <div class="flex gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous flight"
        disabled={index === 0}
        onclick={() => index--}
      >
        <ChevronLeft size={16} />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Next flight"
        disabled={index === result.flights.length - 1}
        onclick={() => index++}
      >
        <ChevronRight size={16} />
      </Button>
    </div>
  </div>
  <Card class="p-4">
    <p class="flex flex-wrap items-center gap-x-2 font-medium">
      <span>{from}</span>
      <ArrowRight size={16} class="shrink-0 text-muted-foreground" />
      <span class="sr-only">to</span>
      <span>{to}</span>
    </p>
    <p class="mt-0.5 text-sm tabular-nums text-muted-foreground">
      {spellDate(flight.date!)}{times}
    </p>
    {#if unknownAirports.length}
      <p class="mt-1 text-xs text-muted-foreground text-pretty">
        AirTrail doesn't know {unknownAirports.join(' and ')}. You can choose
        the airport in the last step.
      </p>
    {/if}
    {#if details.length}
      <dl class="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {#each details as { label, value, isUnknown }, position (position)}
          <div class="min-w-0">
            <dt class="truncate text-xs text-muted-foreground">{label}</dt>
            <dd class="text-sm tabular-nums [overflow-wrap:anywhere]">
              {value}
              {#if isUnknown}
                <span class="block text-xs text-muted-foreground">
                  Not in AirTrail. Choose it in the last step.
                </span>
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
    {/if}
    {#if flight.note}
      <dl class="mt-3">
        <dt class="text-xs text-muted-foreground">Note</dt>
        <dd
          class="line-clamp-6 whitespace-pre-line text-sm [overflow-wrap:anywhere]"
        >
          {flight.note}
        </dd>
      </dl>
    {/if}
  </Card>
</div>
