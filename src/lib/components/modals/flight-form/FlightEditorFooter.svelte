<script lang="ts">
  import type { Infer, SuperForm } from 'sveltekit-superforms';

  import FlightAirportDetailsModal from './FlightAirportDetailsModal.svelte';
  import FlightCustomFieldsModal from './FlightCustomFieldsModal.svelte';
  import FlightTrackModal from './FlightTrackModal.svelte';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { ModalFooter } from '#lib/components/ui/modal/index.ts';
  import { openModalsState } from '#lib/state.svelte.ts';
  import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';
  import type { flightSchema } from '#lib/zod/flight.ts';

  let {
    form,
    editorOpen = $bindable(),
    submitting,
    submitLabel,
    customFieldDefinitions,
    customFieldValues = $bindable(),
    customFieldsDirty = $bindable(),
    savedFieldIds,
  }: {
    form: SuperForm<Infer<typeof flightSchema>>;
    /** Whether the editor this footer belongs to is open. */
    editorOpen: boolean;
    submitting: boolean;
    submitLabel: string;
    customFieldDefinitions: CustomFieldDefinition[];
    customFieldValues: Record<number, unknown>;
    customFieldsDirty: boolean;
    /** Field IDs that have values saved in the database for this flight. */
    savedFieldIds?: Set<number>;
  } = $props();

  let customFieldsModal = $state<ReturnType<typeof FlightCustomFieldsModal>>();

  /** Shows what is wrong with the custom fields; true when nothing is. */
  export const validateCustomFields = () =>
    customFieldsModal?.validate() ?? true;

  const openCustomFieldSettings = () => {
    editorOpen = false;
    // Wait for both popstates (custom fields modal + the editor) to settle
    // before opening settings.
    let remaining = 2;
    const onPopstate = () => {
      if (--remaining === 0) {
        window.removeEventListener('popstate', onPopstate);
        openModalsState.settingsTab = 'custom-fields';
        openModalsState.settings = true;
      }
    };
    window.addEventListener('popstate', onPopstate);
  };
</script>

<ModalFooter>
  <div class="flex w-full items-center justify-between">
    <div class="flex items-center gap-2">
      <FlightAirportDetailsModal {form} />
      <FlightTrackModal {form} />
      <FlightCustomFieldsModal
        bind:this={customFieldsModal}
        definitions={customFieldDefinitions}
        bind:values={customFieldValues}
        bind:dirty={customFieldsDirty}
        {savedFieldIds}
        onOpenSettings={hasClientPermission(
          page.data.authorization,
          'custom_fields.manage',
        )
          ? openCustomFieldSettings
          : undefined}
      />
    </div>
    <Form.Button size="sm" loading={submitting}>{submitLabel}</Form.Button>
  </div>
</ModalFooter>
