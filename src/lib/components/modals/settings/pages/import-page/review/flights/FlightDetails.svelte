<script lang="ts">
  import type { ImportSession } from '../../import-session.svelte';

  import { page } from '$app/state';
  import { formatCustomFieldValue } from '#lib/components/modals/list-flights/flight-indicators.ts';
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
  import type { CustomField } from '#lib/import/csv/read-custom-values.ts';
  import { isEntityType } from '#lib/utils/custom-fields.ts';
  import { calendarDayOffset } from '#lib/utils/datetime/index.ts';
  import { formatDuration } from '#lib/utils/duration-text.ts';
  import { toTitleCase } from '#lib/utils/index.ts';
  import {
    formatDistance,
    formatTime,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  /** Everything that is saved with one flight. */
  let { session, index }: { session: ImportSession; index: number } = $props();

  const prefs = $derived(getPreferences(page.data.user));
  const flight = $derived(session.merged.flights[index]!);
  const codes = $derived(session.merged.flightCodes[index]!);
  const place = $derived(session.merged.places[index]!);
  const own = $derived(
    flight.passengers.find(({ userId }) => userId === page.data.user?.id) ??
      flight.passengers[0],
  );
  const guests = $derived(
    flight.passengers.flatMap(({ guestName }) => guestName ?? []),
  );

  const showTime = (id: TimeColumnId) => {
    const time = flight[id];
    if (!time) return null;
    const date = new Date(time);
    const side = TIME_COLUMNS[id] === 'departure' ? flight.from : flight.to;
    const zone = side?.tz ?? 'UTC';
    const days = calendarDayOffset(
      new Date(`${flight.date}T00:00:00Z`),
      'UTC',
      date,
      zone,
    );
    const day = days ? ` (${days > 0 ? '+' : '−'}${Math.abs(days)})` : '';
    return formatTime(date, prefs, zone) + day;
  };

  type Detail = {
    label: string;
    value: string | null | undefined | false;
    isUnknown?: boolean;
  };
  const named = (id: FlightColumnId, value: Detail['value']): Detail => ({
    label: flightColumn(id).label,
    value,
  });
  /** What AirTrail found for a code, or else the code itself. */
  const found = (
    label: string,
    name: string | undefined,
    code: string | null | undefined,
  ): Detail => ({ label, value: name ?? code, isUnknown: !name });

  const valueOf = ({ entityType, key }: CustomField) =>
    (entityType === 'flight' ? flight.customFields : own?.customFields)?.[key];
  const customFields = $derived.by((): Detail[] => {
    const columns = session.merged.files[place.file]?.columns;
    if (!columns) {
      const { fields, names } = session.merged.backupFields;
      return fields.map((field) => {
        const { label, fieldType } = field;
        const value = valueOf(field);
        return {
          label,
          value: formatCustomFieldValue(
            { fieldType, value: names[`${fieldType}:${value}`] ?? value },
            prefs,
          ),
        };
      });
    }
    const cells = columns.table.rows.find(
      ({ row }) => row === place.row,
    )!.cells;
    return columns.fields.map((field) => {
      const value = valueOf(field);
      if (value !== undefined && isEntityType(field.fieldType)) {
        const column = columns.columns.find(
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
    });
  });

  const details = $derived<Detail[]>(
    [
      found('From', flight.from?.name, codes.from),
      found('To', flight.to?.name, codes.to),
      ...(Object.keys(TIME_COLUMNS) as TimeColumnId[]).map((id) =>
        named(id, showTime(id)),
      ),
      named(
        'duration',
        !!flight.duration && formatDuration(Math.round(flight.duration / 60)),
      ),
      {
        label: 'Distance',
        value:
          !!flight.manualDistance &&
          formatDistance(flight.manualDistance, prefs),
      },
      named('flightNumber', flight.flightNumber),
      found(flightColumn('airline').label, flight.airline?.name, codes.airline),
      found(
        flightColumn('aircraft').label,
        flight.aircraft?.name,
        codes.aircraft,
      ),
      named('aircraftReg', flight.aircraftReg),
      ...AIRPORT_DETAIL_NAMES.map((name) => ({
        label: airportDetailLabel(name),
        value: flight[name],
      })),
      named('seat', own?.seat && SeatTypeLabels[own.seat]),
      named('seatNumber', own?.seatNumber),
      named('seatClass', own?.seatClass && toTitleCase(own.seatClass)),
      named(
        'flightReason',
        own?.flightReason && flightReasonLabel(own.flightReason),
      ),
      { label: 'Guests', value: guests.join(', ') },
      { label: 'Flight track', value: !!flight.track && 'Included' },
      ...customFields,
    ].filter(({ value }) => value),
  );
</script>

<div class="space-y-2.5 px-3 pb-3 pt-1">
  <dl class="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
    {#each details as { label, value, isUnknown }, position (position)}
      <div class="min-w-0">
        <dt class="truncate text-xs text-muted-foreground">{label}</dt>
        <dd class="text-sm tabular-nums [overflow-wrap:anywhere]">
          {value}
          {#if isUnknown}
            <span class="block text-xs text-muted-foreground">
              Not in AirTrail
            </span>
          {/if}
        </dd>
      </div>
    {/each}
  </dl>
  {#if flight.note}
    <dl>
      <dt class="text-xs text-muted-foreground">Note</dt>
      <dd
        class="line-clamp-6 whitespace-pre-line text-sm [overflow-wrap:anywhere]"
      >
        {flight.note}
      </dd>
    </dl>
  {/if}
</div>
