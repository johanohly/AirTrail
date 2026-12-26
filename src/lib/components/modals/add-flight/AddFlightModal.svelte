<script lang="ts">
  import { Globe } from '@o7/icon';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import { page } from '$app/state';
  import {
    customFieldPayload,
    FlightEditorFooter,
    FlightForm,
  } from '#lib/components/modals/flight-form/index.ts';
  import {
    Modal,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import {
    notifySaved,
    preloadForAirports,
  } from '#lib/components/recap/home/save-confirmation.svelte.ts';
  import { flightAddedState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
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
  let footer = $state<ReturnType<typeof FlightEditorFooter>>();
  let flightForm = $state<ReturnType<typeof FlightForm>>();

  // Without its own id, every mounted copy of this form gets its results.
  const formId = $props.id();
  const form = superForm(
    defaults<Infer<typeof flightFormSchema>>(zod(flightFormSchema)),
    {
      dataType: 'json',
      id: formId,
      validators: zod(flightFormSchema),
      onSubmit({ cancel }) {
        $formData.customFields = customFieldPayload(
          $customFieldDefinitions.data ?? [],
          customFieldValues,
        );
        const flightFieldsValid = footer?.validateCustomFields() ?? true;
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
      onError: toastSaveError,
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
    <FlightEditorFooter
      bind:this={footer}
      {form}
      bind:editorOpen={open}
      submitting={$submitting}
      submitLabel="Add flight"
      customFieldDefinitions={$customFieldDefinitions.data ?? []}
      bind:customFieldValues
      bind:customFieldsDirty
    />
  </form>
</Modal>
