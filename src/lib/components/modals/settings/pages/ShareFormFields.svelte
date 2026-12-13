<script lang="ts">
  import type { Infer, SuperForm } from 'sveltekit-superforms';

  import DateField from '#lib/components/form-fields/DateField.svelte';
  import DateRangeField from '#lib/components/form-fields/DateRangeField.svelte';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import { Label } from '#lib/components/ui/label/index.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import { HelpTooltip } from '#lib/components/ui/tooltip/index.ts';
  import { generateRandomString } from '#lib/utils/string.ts';
  import type { shareSchema } from '#lib/zod/share.ts';

  const { form }: { form: SuperForm<Infer<typeof shareSchema>> } = $props();

  const { form: formData } = form;

  const durationOptions = [
    { value: 'never', label: 'Never expires' },
    { value: '1day', label: '1 day' },
    { value: '1week', label: '1 week' },
    { value: '1month', label: '1 month' },
    { value: '3months', label: '3 months' },
    { value: 'custom', label: 'Custom date' },
  ];

  const getCurrentDurationLabel = (value: string) => {
    const option = durationOptions.find((opt) => opt.value === value);
    return option?.label || 'Select duration';
  };

  const flightSelectionOptions = [
    { value: 'all', label: 'All flights' },
    { value: 'past', label: 'Past flights only' },
    { value: 'upcoming', label: 'Upcoming flights only' },
    { value: 'custom', label: 'Custom date range' },
  ];

  function generateNewSlug() {
    $formData.slug = generateRandomString(12);
  }

  $effect(() => {
    if (!$formData.showMap) {
      $formData.showTracks = false;
    }
  });

  $effect(() => {
    if (!$formData.showDates) {
      $formData.showTimes = false;
    }
  });
</script>

<!-- Share URL -->
<Form.Field {form} name="slug" class="flex flex-col">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label>Share URL *</Form.Label>
      <div class="flex gap-2">
        <div class="flex-1 flex min-w-0">
          <span
            class="inline-flex items-center px-3 text-sm bg-muted border border-r-0 rounded-l-md whitespace-nowrap"
          >
            /share/
          </span>
          <Input
            bind:value={$formData.slug}
            {...props}
            placeholder="custom-url-slug"
            class="rounded-l-none min-w-0 flex-1"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onclick={generateNewSlug}
          class="shrink-0"
        >
          Generate
        </Button>
      </div>
    {/snippet}
  </Form.Control>
  <Form.FieldErrors />
</Form.Field>

<!-- Expiry -->
<Form.Field {form} name="expiryOption" class="flex flex-col">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label>Share Duration</Form.Label>
      <Select.Root type="single" bind:value={$formData.expiryOption}>
        <Select.Trigger {...props}>
          {getCurrentDurationLabel($formData.expiryOption)}
        </Select.Trigger>
        <Select.Content>
          {#each durationOptions as option (option.value)}
            <Select.Item value={option.value} label={option.label} />
          {/each}
        </Select.Content>
      </Select.Root>
      <input name={props.name} type="hidden" value={$formData.expiryOption} />
    {/snippet}
  </Form.Control>
  <Form.FieldErrors />
</Form.Field>

{#if $formData.expiryOption === 'custom'}
  <DateField {form} name="expiresAt" label="Expires At" />
{/if}

<!-- Content Visibility -->
<div class="flex flex-col gap-2">
  <Label class="text-sm font-medium">Content Visibility</Label>
  <div class="flex flex-col gap-2">
    <Form.Field {form} name="showMap" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showMap} {...props} />
          <Form.Label class="text-sm font-normal">Show Map</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showTracks" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox
            bind:checked={$formData.showTracks}
            {...props}
            disabled={!$formData.showMap}
          />
          <Form.Label class="flex items-center gap-1.5 text-sm font-normal">
            Show Exact Tracks
            <HelpTooltip
              text="Shows uploaded GPX, KML, or CSV flight paths on the shared map. When off, the map still uses normal airport-to-airport arcs."
            />
          </Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showStats" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showStats} {...props} />
          <Form.Label class="text-sm font-normal">Show Statistics</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showFlightList" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showFlightList} {...props} />
          <Form.Label class="text-sm font-normal">Show Flight List</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>
  </div>
</div>

<!-- Flights Included -->
<Form.Field {form} name="flightSelection" class="flex flex-col">
  <Form.Control>
    {#snippet children({ props })}
      <Form.Label class="flex items-center gap-1.5">
        Flights Included
        <HelpTooltip
          text="Past and upcoming are decided each time someone opens the link, so a flight counts as past once it has landed."
        />
      </Form.Label>
      <Select.Root type="single" bind:value={$formData.flightSelection}>
        <Select.Trigger {...props}>
          {flightSelectionOptions.find(
            (option) => option.value === $formData.flightSelection,
          )?.label}
        </Select.Trigger>
        <Select.Content>
          {#each flightSelectionOptions as option (option.value)}
            <Select.Item value={option.value} label={option.label} />
          {/each}
        </Select.Content>
      </Select.Root>
      <input
        name={props.name}
        type="hidden"
        value={$formData.flightSelection}
      />
    {/snippet}
  </Form.Control>
  <Form.FieldErrors />
</Form.Field>

{#if $formData.flightSelection === 'custom'}
  <DateRangeField
    {form}
    startName="dateFrom"
    endName="dateTo"
    label="Date Range"
  />
{/if}

<!-- Data Privacy -->
<div class="flex flex-col gap-2">
  <Label class="text-sm font-medium">Data Privacy</Label>
  <div class="flex flex-col gap-2">
    <Form.Field
      {form}
      name="showFlightNumbers"
      class="flex flex-row items-center"
    >
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showFlightNumbers} {...props} />
          <Form.Label class="text-sm font-normal">
            Show Flight Numbers
          </Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showAirlines" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showAirlines} {...props} />
          <Form.Label class="text-sm font-normal">Show Airlines</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showAircraft" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showAircraft} {...props} />
          <Form.Label class="text-sm font-normal">
            Show Aircraft Types and Tail Numbers
          </Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showTimes" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox
            bind:checked={$formData.showTimes}
            {...props}
            disabled={!$formData.showDates}
          />
          <Form.Label class="flex items-center gap-1.5 text-sm font-normal">
            Show Flight Times
            <HelpTooltip
              text="Times include the date, so they're only shown when flight dates are too."
            />
          </Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showDates" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showDates} {...props} />
          <Form.Label class="text-sm font-normal">Show Flight Dates</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>

    <Form.Field {form} name="showSeat" class="flex flex-row items-center">
      <Form.Control>
        {#snippet children({ props })}
          <Checkbox bind:checked={$formData.showSeat} {...props} />
          <Form.Label class="text-sm font-normal">Show Seat</Form.Label>
        {/snippet}
      </Form.Control>
    </Form.Field>
  </div>
</div>
