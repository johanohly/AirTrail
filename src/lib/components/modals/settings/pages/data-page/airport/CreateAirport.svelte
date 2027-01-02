<script lang="ts">
  import { Plus } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import AirportFormFields from './AirportFormFields.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
    ModalFooter,
  } from '#lib/components/ui/modal/index.ts';
  import {
    airportSearchCache,
    clearAirportLookupCaches,
  } from '#lib/utils/data/airports/cache.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import { airportFormDefaults, airportSchema } from '#lib/zod/airport.ts';

  let {
    open = $bindable(false),
    onAirportCreate,
    withoutTrigger = false,
  }: {
    open?: boolean;
    onAirportCreate?: () => Promise<void>;
    withoutTrigger?: boolean;
  } = $props();

  // Without its own id, every mounted copy of this form gets its results.
  const formId = $props.id();
  const form = superForm(
    defaults<Infer<typeof airportSchema>>(
      zod(airportSchema, { defaults: airportFormDefaults }),
    ),
    {
      dataType: 'json',
      id: formId,
      validators: zod(airportSchema, { defaults: airportFormDefaults }),
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            open = false;
            airportSearchCache.clear();
            clearAirportLookupCaches();
            onAirportCreate?.();
            return void toast.success(form.message.text);
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { enhance, submitting, tainted } = form;
</script>

{#if !withoutTrigger}
  <Button variant="outline" onclick={() => (open = true)}>
    <Plus size={16} class="shrink-0" />
    Create
  </Button>
{/if}

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted)}
  busy={$submitting}
  onDiscard={() => form.reset()}
>
  <ModalBreadcrumbHeader section="Airports" title="Add airport" icon={Plus} />
  <form method="POST" action="/api/airport/save/form" use:enhance>
    <ModalBody>
      <div class="grid gap-4">
        <AirportFormFields {form} />
      </div>
    </ModalBody>
    <ModalFooter>
      <Form.Button>Create</Form.Button>
    </ModalFooter>
  </form>
</Modal>
