<script lang="ts">
  import { ArrowUpRight } from '@o7/icon/lucide';
  import type { Infer, SuperForm } from 'sveltekit-superforms';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { isSmallScreen } from '#lib/utils/size.ts';
  import type { flightSchema } from '#lib/zod/flight.ts';

  let {
    form,
  }: {
    form: SuperForm<Infer<typeof flightSchema>>;
  } = $props();

  const { form: formData } = form;

  let open = $state(false);
  let formSnapshot = $state.raw<ReturnType<typeof form.capture> | null>(null);

  const sections = [
    {
      label: 'Departure',
      fields: [
        {
          name: 'departureTerminal',
          label: 'Terminal',
          placeholder: 'e.g. 2E',
        },
        { name: 'departureGate', label: 'Gate', placeholder: 'e.g. A12' },
        { name: 'departureRunway', label: 'Runway', placeholder: 'e.g. 34R' },
      ],
    },
    {
      label: 'Arrival',
      fields: [
        { name: 'arrivalTerminal', label: 'Terminal', placeholder: 'e.g. 1' },
        { name: 'arrivalGate', label: 'Gate', placeholder: 'e.g. B7' },
        { name: 'arrivalRunway', label: 'Runway', placeholder: 'e.g. 16L' },
      ],
    },
  ] as const;

  const fieldNames = sections.flatMap((section) =>
    section.fields.map((field) => field.name),
  );

  const hasData = $derived(fieldNames.some((name) => !!$formData[name]));
</script>

<Button
  size={$isSmallScreen ? 'sm' : 'icon-sm'}
  variant="outline"
  class={hasData ? 'border-primary text-primary' : ''}
  aria-label="Airport Details"
  onclick={() => {
    formSnapshot = form.capture();
    open = true;
  }}
>
  <ArrowUpRight size={20} />
  {#if $isSmallScreen}
    Airport Details
  {/if}
</Button>

<Modal
  bind:open
  dismissal="form"
  dirty={formSnapshot !== null &&
    fieldNames.some((name) => $formData[name] !== formSnapshot?.data[name])}
  onDiscard={() => {
    if (formSnapshot) form.restore(formSnapshot);
  }}
  class="max-w-md"
>
  <ModalHeader class="pb-0">
    <h2 class="text-lg font-medium">Airport Details</h2>
  </ModalHeader>
  <ModalBody>
    <div class="grid gap-3">
      {#each sections as section (section.label)}
        <fieldset class="rounded-lg border px-3 pb-3 pt-2">
          <legend
            class="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {section.label}
          </legend>
          <!-- Two columns: terminal and gate pair up, the runway wraps below. -->
          <div class="grid grid-cols-2 gap-2">
            {#each section.fields as field (field.name)}
              <Form.Field {form} name={field.name} class="flex flex-col">
                <Form.Control>
                  {#snippet children({ props })}
                    <Form.Label>{field.label}</Form.Label>
                    <Input
                      bind:value={$formData[field.name]}
                      placeholder={field.placeholder}
                      {...props}
                    />
                  {/snippet}
                </Form.Control>
                <Form.FieldErrors />
              </Form.Field>
            {/each}
          </div>
        </fieldset>
      {/each}
    </div>
  </ModalBody>
  <div class="flex justify-end gap-2 px-6 pb-4">
    <Button size="sm" onclick={() => (open = false)}>Done</Button>
  </div>
</Modal>
