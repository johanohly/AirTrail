<script lang="ts">
  import { SquarePen } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import AirportFormFields from '#lib/components/modals/settings/pages/data-page/airport/AirportFormFields.svelte';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
    ModalFooter,
  } from '#lib/components/ui/modal/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import type { Airport } from '#lib/db/types.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import { airportFormDefaults, airportSchema } from '#lib/zod/airport.ts';

  let {
    airport,
    onAirportUpdate,
  }: {
    airport: Airport;
    onAirportUpdate: () => Promise<void>;
  } = $props();

  let open = $state(false);

  const form = superForm(
    defaults<Infer<typeof airportSchema>>(
      {
        ...airport,
        iata: airport.iata || '',
        municipality: airport.municipality || '',
      },
      zod(airportSchema, { defaults: airportFormDefaults }),
    ),
    {
      dataType: 'json',
      id: Math.random().toString(36).substring(7),
      validators: zod(airportSchema, { defaults: airportFormDefaults }),
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            // Superforms resets to the values from mount, which would undo this
            // save on the next one.
            reset({ newState: form.data });
            trpc.flight.list.utils.invalidate();
            onAirportUpdate();
            open = false;
            return void toast.success(form.message.text);
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { enhance, submitting, tainted, reset } = form;
</script>

<Button variant="outline" size="icon" onclick={() => (open = true)}>
  <SquarePen size="20" />
</Button>

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted)}
  busy={$submitting}
  onDiscard={() => form.reset()}
  class="max-w-lg"
>
  <ModalBreadcrumbHeader
    section="Airports"
    title="Edit airport"
    icon={SquarePen}
  />
  <form method="POST" action="/api/airport/save/form" use:enhance>
    <ModalBody>
      <div class="grid gap-4">
        <AirportFormFields {form} />
      </div>
    </ModalBody>
    <ModalFooter>
      <Form.Button>Save</Form.Button>
    </ModalFooter>
  </form>
</Modal>
