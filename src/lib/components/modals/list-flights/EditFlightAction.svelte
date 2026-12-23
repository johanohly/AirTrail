<script lang="ts">
  import { LoaderCircle, SquarePen } from '@o7/icon/lucide';

  import EditFlightModal from '../edit-flight/EditFlightModal.svelte';
  import { loadFlightForEditor } from '../edit-flight/load-flight';

  import { Button } from '#lib/components/ui/button/index.ts';
  import type { FlightData } from '#lib/utils/index.ts';

  let {
    flight,
    triggerDisabled = false,
  }: {
    flight: FlightData;
    triggerDisabled?: boolean;
  } = $props();

  let open = $state(false);
  let loading = $state(false);

  // The editor builds its form once from the flight it gets. Only opening it
  // replaces that flight, or a refetch of the list would rebuild the form and
  // drop unsaved edits.
  let editorFlight = $state.raw<FlightData>();

  const openEditor = async () => {
    if (loading) return;
    loading = true;
    const latest = await loadFlightForEditor(flight.id);
    loading = false;
    if (!latest) return;
    editorFlight = latest;
    open = true;
  };
</script>

<Button
  variant="outline"
  size="icon"
  onclick={openEditor}
  disabled={triggerDisabled}
  aria-busy={loading}
  aria-label="Edit flight"
  title="Edit flight"
  data-testid="edit-flight-button"
>
  {#if loading}
    <LoaderCircle size={16} class="animate-spin" />
  {:else}
    <SquarePen size={16} />
  {/if}
</Button>

{#if editorFlight}
  {#key editorFlight}
    <EditFlightModal flight={editorFlight} bind:open showTrigger={false} />
  {/key}
{/if}
