<script lang="ts">
  import { toast } from 'svelte-sonner';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { Modal } from '#lib/components/ui/modal/index.ts';
  import { api, trpc } from '#lib/trpc/index.ts';

  let {
    countries,
    fitCountries,
  }: { countries: any[]; fitCountries: () => Promise<void> } = $props();

  let manualOverride = $state(false);
  let open = $derived.by(() => !manualOverride && countries.length === 0);

  let loading = $state(false);
  const importFlights = async () => {
    loading = true;
    try {
      const success = await api.visitedCountries.importFlights.mutate();
      if (success) {
        await trpc.visitedCountries.list.utils.invalidate();
        // Wait for the updated countries to propagate to parent before fitting
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await fitCountries();
      } else {
        toast.error(
          'Failed to import flights (possibly due to no past flights)',
        );
      }
    } catch {
      toast.error('Failed to import flights');
    } finally {
      loading = false;
    }
  };
</script>

<Modal
  {open}
  dismissal="dialog"
  busy={loading}
  dialogOnly
  closeOnOutsideClick={false}
  closeOnEscape={false}
  closeButton={false}
>
  <h1 class="text-lg font-medium">Welcome to your globe</h1>
  <Button onclick={importFlights} disabled={loading}>
    Fill from your flights
  </Button>
  <Button
    onclick={() => (manualOverride = true)}
    variant="outline"
    disabled={loading}
  >
    Start from scratch
  </Button>
</Modal>
