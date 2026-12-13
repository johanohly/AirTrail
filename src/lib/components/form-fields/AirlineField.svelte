<script lang="ts">
  import type { SuperForm } from 'sveltekit-superforms';
  import { z } from 'zod';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';

  import AirlinePicker from './AirlinePicker.svelte';

  import CreateAirline from '#lib/components/modals/settings/pages/data-page/airline/CreateAirline.svelte';
  import * as Form from '#lib/components/ui/form/index.ts';
  import type { Airline } from '#lib/db/types.ts';
  import type { flightSchema } from '#lib/zod/flight.ts';

  let {
    form,
  }: {
    form: SuperForm<z.infer<typeof flightSchema>>;
  } = $props();
  const { form: formData } = form;

  const isAdmin = $derived(
    hasClientPermission(page.data.authorization, 'data.airlines.manage'),
  );
  const pickerValue = $derived.by((): Airline | null => {
    const airline = $formData.airline;
    if (!airline || airline.id === null) return null;

    return {
      ...airline,
      id: airline.id,
      iconPath: airline.iconPath ?? null,
      sourceId: airline.sourceId ?? null,
    };
  });

  let createAirline = $state(false);
</script>

<Form.Field {form} name="airline" class="flex flex-col">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label>Airline</Form.Label>
      <AirlinePicker
        value={pickerValue}
        placeholder="Select airline"
        onchange={(airline) => ($formData.airline = airline)}
        onCreateNew={isAdmin ? () => (createAirline = true) : undefined}
      />
      <input hidden bind:value={$formData.airline} name={props.name} />
    {/snippet}
  </Form.Control>
  <Form.FieldErrors />
</Form.Field>

{#if isAdmin}
  <CreateAirline bind:open={createAirline} withoutTrigger />
{/if}
