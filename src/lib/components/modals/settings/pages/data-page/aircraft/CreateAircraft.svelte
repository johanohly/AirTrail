<script lang="ts">
  import { Plus } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import AircraftFormFields from './AircraftFormFields.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import {
    aircraftSearchCache,
    clearAircraftLookupCaches,
  } from '#lib/utils/data/aircraft.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import { aircraftSchema } from '#lib/zod/aircraft.ts';

  let { open = $bindable(false), withoutTrigger = false } = $props();

  const form = superForm(
    defaults<Infer<typeof aircraftSchema>>(zod(aircraftSchema)),
    {
      dataType: 'json',
      validators: zod(aircraftSchema),
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            trpc.aircraft.list.utils.invalidate();
            aircraftSearchCache.clear();
            clearAircraftLookupCaches();
            open = false;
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
  <ModalBreadcrumbHeader section="Aircraft" title="Add aircraft" icon={Plus} />
  <ModalBody>
    <form
      method="POST"
      action="/api/aircraft/save/form"
      class="grid gap-4"
      use:enhance
    >
      <AircraftFormFields {form} />
      <Form.Button>Create</Form.Button>
    </form>
  </ModalBody>
</Modal>
