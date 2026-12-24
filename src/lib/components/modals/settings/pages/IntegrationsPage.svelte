<script lang="ts">
  import { Info } from '@o7/icon/lucide';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import { PageHeader } from '.';

  import { refreshAll } from '$app/navigation';
  import { Locked } from '#lib/components/helpers/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import { Switch } from '#lib/components/ui/switch/index.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import {
    type AeroDataBoxEndpoint,
    type FlightLookupProviderId,
    integrationsConfigSchema,
  } from '#lib/zod/config.ts';

  const ENDPOINT_LABELS: Record<AeroDataBoxEndpoint, string> = {
    rapidapi: 'RapidAPI',
    direct: 'AeroDataBox (direct)',
  };

  const LOOKUP_PROVIDER_LABELS: Record<FlightLookupProviderId, string> = {
    auto: 'Automatic',
    aerodatabox: 'AeroDataBox',
    flightera: 'Flightera',
    all: 'All providers (merged)',
    adsbdb: 'adsbdb (free, no key)',
  };

  const form = superForm(
    defaults<Infer<typeof integrationsConfigSchema>>(
      {
        aeroDataBoxKey: null,
        aeroDataBoxEndpoint: 'rapidapi',
        flighteraKey: null,
        flightLookupProvider: 'auto',
        openAipKey: null,
        aircraftPhotosEnabled: false,
      },
      zod(integrationsConfigSchema),
    ),
    {
      resetForm: false,
      validators: zod(integrationsConfigSchema),
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            refreshAll();
            toast.success(form.message.text);
            return;
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { form: formData, enhance, tainted } = form;

  // An empty key field clears the stored key, so nothing can be saved until the
  // stored settings are in the form.
  let loaded = $state(false);

  onMount(async () => {
    try {
      const res = await fetch('/api/integrations/config/get');
      if (!res.ok) throw new Error(res.statusText);
      const config: Infer<typeof integrationsConfigSchema> = await res.json();
      form.reset({
        newState: {
          ...config,
          aeroDataBoxKey: config.aeroDataBoxKey ?? '',
          flighteraKey: config.flighteraKey ?? '',
          openAipKey: config.openAipKey ?? '',
        },
      });
      loaded = true;
    } catch {
      toast.error("Couldn't load the integration settings");
    }
  });

  const changes = $derived(form.isTainted($tainted));
</script>

<PageHeader
  title="Integrations"
  subtitle="Configure integrations for your AirTrail instance."
>
  <form
    method="POST"
    action="/api/integrations/config/save"
    autocomplete="off"
    class="space-y-4"
    use:enhance
  >
    <Locked
      locked={appConfig.envConfigured?.integrations?.flightLookupProvider ??
        false}
      tooltip={lockedTooltip}
    >
      <Form.Field {form} name="flightLookupProvider">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>Flight lookup provider</Form.Label>
            <Form.Description>
              Which provider fills in airports, times, airline and aircraft from
              a flight number. Automatic uses AeroDataBox when its key is set,
              then Flightera, then the free adsbdb. All providers queries every
              configured provider and merges the answers, which fills the most
              fields but costs a lookup on each. Choosing a provider without its
              key falls back to automatic.
            </Form.Description>
            <Select.Root
              type="single"
              name={props.name}
              bind:value={$formData.flightLookupProvider}
            >
              <Select.Trigger {...props} class="w-full">
                {LOOKUP_PROVIDER_LABELS[$formData.flightLookupProvider]}
              </Select.Trigger>
              <Select.Content>
                {#each Object.entries(LOOKUP_PROVIDER_LABELS) as [value, label] (value)}
                  <Select.Item {value} {label} />
                {/each}
              </Select.Content>
            </Select.Root>
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
    </Locked>

    <Locked
      locked={appConfig.envConfigured?.integrations?.aeroDataBoxKey ?? false}
      tooltip={lockedTooltip}
    >
      <Form.Field {form} name="aeroDataBoxKey">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>
              AeroDataBox API Key
              <a
                href="https://airtrail.johan.ohly.dk/docs/integrations/aerodatabox"
                target="_blank"
                title="More info"
              >
                <Info class="text-primary inline-block" size={15} />
              </a>
            </Form.Label>
            <Form.Description>
              API key for AeroDataBox used for advanced flight lookup, allowing
              AirTrail to prefill airports, departure and arrival times, airline
              & aircraft information from just a flight number.
            </Form.Description>
            <Input
              bind:value={$formData.aeroDataBoxKey}
              {...props}
              placeholder="Enter your AeroDataBox API key"
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
    </Locked>

    <Locked
      locked={appConfig.envConfigured?.integrations?.aeroDataBoxEndpoint ??
        false}
      tooltip={lockedTooltip}
    >
      <Form.Field {form} name="aeroDataBoxEndpoint">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>AeroDataBox Endpoint</Form.Label>
            <Form.Description>
              Where your AeroDataBox API key comes from: a RapidAPI subscription
              or a direct subscription on aerodatabox.com.
            </Form.Description>
            <Select.Root
              type="single"
              name={props.name}
              bind:value={$formData.aeroDataBoxEndpoint}
            >
              <Select.Trigger {...props} class="w-full">
                {ENDPOINT_LABELS[$formData.aeroDataBoxEndpoint]}
              </Select.Trigger>
              <Select.Content>
                {#each Object.entries(ENDPOINT_LABELS) as [value, label] (value)}
                  <Select.Item {value} {label} />
                {/each}
              </Select.Content>
            </Select.Root>
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
    </Locked>

    <Locked
      locked={appConfig.envConfigured?.integrations?.flighteraKey ?? false}
      tooltip={lockedTooltip}
    >
      <Form.Field {form} name="flighteraKey">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>
              Flightera API Key
              <a
                href="https://airtrail.johan.ohly.dk/docs/integrations/flightera"
                target="_blank"
                title="More info"
              >
                <Info class="text-primary inline-block" size={15} />
              </a>
            </Form.Label>
            <Form.Description>
              API key for the Flightera Direct API. The Flight lookup provider
              setting above controls when it is used.
            </Form.Description>
            <Input
              bind:value={$formData.flighteraKey}
              {...props}
              placeholder="Enter your Flightera API key"
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
    </Locked>

    <Locked
      locked={appConfig.envConfigured?.integrations?.openAipKey ?? false}
      tooltip={lockedTooltip}
    >
      <Form.Field {form} name="openAipKey">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>
              OpenAIP API Key
              <a
                href="https://airtrail.johan.ohly.dk/docs/integrations/openaip"
                target="_blank"
                title="More info"
              >
                <Info class="text-primary inline-block" size={15} />
              </a>
            </Form.Label>
            <Form.Description>
              API key for the OpenAIP public API, used to proxy optional
              aeronautical overlay tiles on the main map.
            </Form.Description>
            <Input
              bind:value={$formData.openAipKey}
              {...props}
              placeholder="Enter your OpenAIP API key"
            />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
    </Locked>

    <Locked
      locked={appConfig.envConfigured?.integrations?.aircraftPhotosEnabled ??
        false}
      tooltip={lockedTooltip}
    >
      <Form.Field
        {form}
        name="aircraftPhotosEnabled"
        class="flex flex-row items-center justify-between"
      >
        <Form.Control>
          {#snippet children({ props })}
            <div class="grid gap-1">
              <Form.Label>
                Aircraft photos
                <a
                  href="https://airtrail.johan.ohly.dk/docs/integrations/aircraft-photos"
                  target="_blank"
                  title="More info"
                >
                  <Info class="text-primary inline-block" size={15} />
                </a>
              </Form.Label>
              <Form.Description>
                Show photos from Planespotters.net in flight details and the
                flight form. AirTrail sends aircraft registrations to
                Planespotters to look them up.
              </Form.Description>
            </div>
            <Switch
              bind:checked={
                () => $formData.aircraftPhotosEnabled ?? false,
                (value) => ($formData.aircraftPhotosEnabled = value)
              }
              {...props}
            />
          {/snippet}
        </Form.Control>
      </Form.Field>
    </Locked>

    <Form.Button disabled={!loaded || !changes}>Save</Form.Button>
  </form>
</PageHeader>

{#snippet lockedTooltip()}
  <p>
    This setting is locked because it is configured via environment variables.
  </p>
  <p>
    To change this setting, update or delete the environment variable and
    restart the server.
  </p>
{/snippet}
