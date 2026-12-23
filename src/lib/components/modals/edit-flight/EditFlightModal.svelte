<script lang="ts">
  import { SquarePen } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';

  import {
    FlightAirportDetailsModal,
    FlightCustomFieldsModal,
    FlightForm,
    FlightTrackModal,
  } from '#lib/components/modals/flight-form/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBreadcrumbHeader,
    ModalFooter,
  } from '#lib/components/ui/modal/index.ts';
  import { openModalsState } from '#lib/state.svelte.ts';
  import { toFlightTrackInput } from '#lib/track/schema.ts';
  import { api, trpc } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { type FlightData } from '#lib/utils/index.ts';
  import { decomposeToLocal, isUsingAmPm } from '#lib/utils/datetime/index.ts';
  import { flightFormSchema } from '#lib/zod/flight.ts';

  let {
    flight,
    triggerDisabled = false,
    open = $bindable(false),
    showTrigger = true,
  }: {
    flight: FlightData;
    triggerDisabled?: boolean;
    open?: boolean;
    showTrigger?: boolean;
  } = $props();

  // If preferences resolve to 12-hour time, we display the time in *a* 12-hour
  // format (not necessarily the user's locale, because our time validator
  // doesn't support all languages). 'auto' falls back to system-locale detection.
  const displayLocale = isUsingAmPm(page.data.user?.timeFormat)
    ? 'en-US'
    : 'fr-FR';

  const customFieldDefinitions = trpc.customField.listDefinitions.query({
    entityType: 'flight',
  });
  const passengerCustomFieldDefinitions =
    trpc.customField.listDefinitions.query({
      entityType: 'flight_passenger',
    });
  let customFieldValues = $state<Record<number, unknown>>({});
  let customFieldsDirty = $state(false);
  /** Field IDs that have values saved in the database for this flight. */
  let savedFieldIds = $state<Set<number>>(new Set());
  let customFieldsModal = $state<ReturnType<typeof FlightCustomFieldsModal>>();
  let flightForm = $state<ReturnType<typeof FlightForm>>();
  let passengerSavedFieldIds = $state<Record<number, Set<number>>>({});
  let passengerCustomFieldsLoading = $state(false);
  // The saved track as loaded, serialized, to tell whether it changed. The
  // form copies its values, so comparing objects would always see a change.
  let loadedTrackJson = JSON.stringify(null);
  let trackChanged = true;

  const toCustomFieldsPayload = (): Record<string, unknown> => {
    const defs = $customFieldDefinitions.data ?? [];
    const keyById = new Map(defs.map((d) => [d.id, d.key]));
    const payload: Record<string, unknown> = {};

    for (const [id, value] of Object.entries(customFieldValues)) {
      const key = keyById.get(Number(id));
      if (key) {
        payload[key] = value;
      }
    }

    return payload;
  };

  $effect(() => {
    if (!open) return;

    let cancelled = false;
    passengerCustomFieldsLoading = true;

    (async () => {
      try {
        const values = await api.customField.getEntityValues.query({
          entityType: 'flight',
          entityId: String(flight.id),
        });
        if (cancelled) return;
        customFieldValues = Object.fromEntries(
          values.map((v) => [v.fieldId, v.value]),
        );
        customFieldsDirty = false;
        savedFieldIds = new Set(values.map((v) => v.fieldId));
        const passengerValues = await Promise.all(
          flight.raw.passengers.map(async (passenger) => ({
            id: passenger.id,
            values: await api.customField.getEntityValues.query({
              entityType: 'flight_passenger',
              entityId: String(passenger.id),
            }),
          })),
        );
        if (cancelled) return;
        const valuesByPassenger = new Map(
          passengerValues.map(({ id, values }) => [id, values]),
        );
        passengerSavedFieldIds = Object.fromEntries(
          passengerValues.map(({ id, values }) => [
            id,
            new Set(values.map((value) => value.fieldId)),
          ]),
        );
        formData.update(
          (current) => ({
            ...current,
            passengers: current.passengers.map((passenger) => ({
              ...passenger,
              customFields: Object.fromEntries(
                (passenger.id
                  ? valuesByPassenger.get(passenger.id)
                  : undefined
                )?.map((value) => [value.fieldId, value.value]) ?? [],
              ),
            })),
          }),
          { taint: 'untaint' },
        );
        const track = await api.flightTrack.get.query(flight.id);
        if (cancelled) return;
        const loadedTrack = track ? toFlightTrackInput(track) : undefined;
        loadedTrackJson = JSON.stringify(loadedTrack ?? null);
        formData.update((current) => ({ ...current, track: loadedTrack }), {
          taint: 'untaint',
        });
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) passengerCustomFieldsLoading = false;
      }
    })();

    return () => {
      cancelled = true;
      passengerCustomFieldsLoading = false;
    };
  });

  const fromTz = flight.from?.tz ?? 'UTC';
  const toTz = flight.to?.tz ?? 'UTC';
  const isPartialDate = flight.raw.datePrecision !== 'day';
  const toFormDateAnchor = (value: string | null) => {
    // Without a `dateStart`, the stored date doesn't exist.
    return value && flight.dateStart
      ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toISOString()
      : null;
  };

  const dep = isPartialDate
    ? { date: null, time: null }
    : decomposeToLocal(flight.raw.departure, fromTz, displayLocale);
  const arr = isPartialDate
    ? { date: null, time: null }
    : decomposeToLocal(flight.raw.arrival, toTz, displayLocale);
  const depSched = decomposeToLocal(
    flight.raw.departureScheduled,
    fromTz,
    displayLocale,
  );
  const arrSched = decomposeToLocal(
    flight.raw.arrivalScheduled,
    toTz,
    displayLocale,
  );
  const takeoffSched = decomposeToLocal(
    flight.raw.takeoffScheduled,
    fromTz,
    displayLocale,
  );
  const takeoffAct = decomposeToLocal(
    flight.raw.takeoffActual,
    fromTz,
    displayLocale,
  );
  const landingSched = decomposeToLocal(
    flight.raw.landingScheduled,
    toTz,
    displayLocale,
  );
  const landingAct = decomposeToLocal(
    flight.raw.landingActual,
    toTz,
    displayLocale,
  );

  const schemaFlight = {
    ...(flight.raw as unknown as Omit<
      typeof flight.raw,
      'id' | 'userId' | 'date' | 'duration'
    >),
    passengers: flight.raw.passengers.map((passenger) => ({
      ...passenger,
      customFields: {},
    })),
    from: flight.from ?? undefined,
    to: flight.to ?? undefined,
    customFields: {},
    departure: isPartialDate
      ? toFormDateAnchor(flight.raw.date)
      : (dep.date ?? toFormDateAnchor(flight.raw.date)),
    arrival: isPartialDate ? null : arr.date,
    departureScheduled: depSched.date,
    arrivalScheduled: arrSched.date,
    takeoffScheduled: takeoffSched.date,
    takeoffActual: takeoffAct.date,
    landingScheduled: landingSched.date,
    landingActual: landingAct.date,
    departureTime: dep.time,
    arrivalTime: arr.time,
    departureScheduledTime: depSched.time,
    arrivalScheduledTime: arrSched.time,
    takeoffScheduledTime: takeoffSched.time,
    takeoffActualTime: takeoffAct.time,
    landingScheduledTime: landingSched.time,
    landingActualTime: landingAct.time,
  };

  const form = superForm(
    defaults<Infer<typeof flightFormSchema>>(
      schemaFlight,
      zod(flightFormSchema),
    ),
    {
      dataType: 'json',
      id: Math.random().toString(36).substring(7),
      validators: zod(flightFormSchema),
      onSubmit({ cancel, jsonData }) {
        $formData.id = flight.id;
        $formData.customFields = toCustomFieldsPayload();
        const flightFieldsValid = customFieldsModal?.validate() ?? true;
        const passengerFieldsValid =
          flightForm?.validatePassengerCustomFields() ?? true;
        if (!flightFieldsValid || !passengerFieldsValid) {
          cancel();
          return;
        }
        // The saved track is loaded only to show it. Send it back only when
        // it was replaced or removed: an absent track keeps the stored one, so
        // fixing a note doesn't upload and rewrite the whole track.
        trackChanged =
          JSON.stringify($formData.track ?? null) !== loadedTrackJson;
        if (!trackChanged) jsonData({ ...$formData, track: undefined });
      },
      async onUpdate({ form }) {
        // A failed save comes back without the track it didn't send; keep
        // showing the loaded one.
        if (!trackChanged && form.data.track == null) {
          form.data.track = $formData.track;
        }
        if (form.message) {
          if (form.message.type === 'success') {
            // Wait for the list to refetch before closing, so reopening the
            // editor right away builds the form from the saved flight.
            await invalidateFlightData({ tracks: trackChanged });
            toast.success(form.message.text);
            open = false;
            customFieldsDirty = false;
            return;
          }
          toast.error(form.message.text);
        }
      },
    },
  );
  const { form: formData, enhance, submitting, tainted } = form;
</script>

{#if showTrigger}
  <Button
    variant="outline"
    size="icon"
    onclick={() => (open = true)}
    disabled={triggerDisabled}
    data-testid="edit-flight-button"
  >
    <SquarePen size={16} />
  </Button>
{/if}

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted) || customFieldsDirty}
  busy={$submitting || passengerCustomFieldsLoading}
  onDiscard={() => {
    form.reset();
    customFieldValues = {};
    customFieldsDirty = false;
  }}
  class="max-w-screen-lg"
>
  <ModalBreadcrumbHeader
    section="Flights"
    title="Edit flight"
    icon={SquarePen}
  />
  <form method="POST" action="/api/flight/save/form" use:enhance>
    <FlightForm
      bind:this={flightForm}
      {form}
      passengerCustomFieldDefinitions={$passengerCustomFieldDefinitions.data ??
        []}
      {passengerSavedFieldIds}
      {passengerCustomFieldsLoading}
    />
    <ModalFooter>
      <div class="flex w-full items-center justify-between">
        <div class="flex items-center gap-2">
          <FlightAirportDetailsModal {form} />
          <FlightTrackModal {form} />
          <FlightCustomFieldsModal
            bind:this={customFieldsModal}
            definitions={$customFieldDefinitions.data ?? []}
            bind:values={customFieldValues}
            bind:dirty={customFieldsDirty}
            {savedFieldIds}
            onOpenSettings={hasClientPermission(
              page.data.authorization,
              'custom_fields.manage',
            )
              ? () => {
                  open = false;
                  // Wait for both popstates (custom fields modal + this modal)
                  // to settle before opening settings.
                  let remaining = 2;
                  const onPopstate = () => {
                    if (--remaining === 0) {
                      window.removeEventListener('popstate', onPopstate);
                      openModalsState.settingsTab = 'custom-fields';
                      openModalsState.settings = true;
                    }
                  };
                  window.addEventListener('popstate', onPopstate);
                }
              : undefined}
          />
        </div>
        <Form.Button size="sm" loading={$submitting}>Save</Form.Button>
      </div>
    </ModalFooter>
  </form>
</Modal>
