<script lang="ts">
  import { SquarePen } from '@o7/icon/lucide';
  import { untrack } from 'svelte';

  import EditFlightModal from '../edit-flight/EditFlightModal.svelte';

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

  // The editor builds its form once from the flight it gets. While it's open,
  // keep that flight, or a refetch of the list would rebuild the form and drop
  // unsaved edits. Take the latest flight while it's closed.
  let editorFlight = $state(untrack(() => flight));
  $effect.pre(() => {
    if (!open) editorFlight = flight;
  });
</script>

<Button
  variant="outline"
  size="icon"
  onclick={() => (open = true)}
  disabled={triggerDisabled}
  aria-label="Edit flight"
  title="Edit flight"
  data-testid="edit-flight-button"
>
  <SquarePen size={16} />
</Button>

{#key editorFlight}
  <EditFlightModal flight={editorFlight} bind:open showTrigger={false} />
{/key}
