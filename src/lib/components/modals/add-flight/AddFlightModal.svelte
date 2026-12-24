<script lang="ts">
  import { Globe } from '@o7/icon';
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
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBreadcrumbHeader,
    ModalFooter,
  } from '#lib/components/ui/modal/index.ts';
  import {
    notifySaved,
    preloadForAirports,
  } from '#lib/components/recap/home/save-confirmation.svelte.ts';
  import { flightAddedState, openModalsState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { flightFormSchema } from '#lib/zod/flight.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  const customFieldDefinitions = trpc.customField.listDefinitions.query({
    entityType: 'flight',
  });
  const passengerCustomFieldDefinitions =
    trpc.customField.listDefinitions.query({
      entityType: 'flight_passenger',
    });
  let customFieldValues = $state<Record<number, unknown>>({});
  let customFieldsDirty = $state(false);
  let customFieldsModal = $state<ReturnType<typeof FlightCustomFieldsModal>>();
  let flightForm = $state<ReturnType<typeof FlightForm>>();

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

  const form = superForm(
    defaults<Infer<typeof flightFormSchema>>(zod(flightFormSchema)),
    {
      dataType: 'json',
      validators: zod(flightFormSchema),
      onSubmit({ cancel }) {
        $formData.customFields = toCustomFieldsPayload();
        const flightFieldsValid = customFieldsModal?.validate() ?? true;
        const passengerFieldsValid =
          flightForm?.validatePassengerCustomFields() ?? true;
        if (!flightFieldsValid || !passengerFieldsValid) {
          cancel();
        }
      },
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            open = false;
            void notifySaved(form.message.text, form.message.id);
            void invalidateFlightData();
            customFieldValues = {};
            customFieldsDirty = false;
            flightAddedState.added = true;
            return;
          }
          toast.error(form.message.text);
        }
      },
    },
  );
  const { form: formData, enhance, submitting, tainted } = form;

  $effect(() => {
    if (open) preloadForAirports($formData.from?.id, $formData.to?.id);
  });

  $effect(() => {
    const userId = page.data.user?.id;
    if (
      userId &&
      $formData.passengers[0] &&
      $formData.passengers[0].userId === '<USER_ID>'
    ) {
      formData.update(
        (current) => ({
          ...current,
          passengers: current.passengers.map((passenger, index) =>
            index === 0 ? { ...passenger, userId } : passenger,
          ),
        }),
        { taint: 'untaint' },
      );
    }
  });
</script>

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted) || customFieldsDirty}
  busy={$submitting}
  onDiscard={() => {
    form.reset();
    customFieldValues = {};
    customFieldsDirty = false;
  }}
  class="max-w-screen-lg"
>
  <ModalBreadcrumbHeader section="Flights" title="New flight" icon={Globe} />
  <form method="POST" action="/api/flight/save/form" use:enhance>
    <FlightForm
      bind:this={flightForm}
      {form}
      passengerCustomFieldDefinitions={$passengerCustomFieldDefinitions.data ??
        []}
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
        <Form.Button size="sm" loading={$submitting}>Add flight</Form.Button>
      </div>
    </ModalFooter>
  </form>
</Modal>
