<script lang="ts">
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Modal } from '#lib/components/ui/modal/index.ts';

  let {
    onConfirm,
    onCancel,
    title,
    description,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
  }: {
    onConfirm: (() => void) | (() => Promise<void>);
    onCancel?: () => void;
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
  } = $props();

  let open = $state(true);
  let confirmed = $state(false);

  $effect(() => {
    if (!open && !confirmed) onCancel?.();
  });

  const handleConfirm = async () => {
    confirmed = true;
    open = false;
    await onConfirm();
  };
</script>

<Modal bind:open preset="alert" dismissal="dialog">
  <div class="flex flex-col gap-4">
    <div class="flex flex-col gap-1.5">
      <h2 class="text-lg font-semibold">{title}</h2>
      <p class="text-sm text-muted-foreground">{description}</p>
    </div>
    <div class="flex justify-end gap-2">
      <Button variant="outline" onclick={() => (open = false)}>
        {cancelText}
      </Button>
      <Button variant="destructive" onclick={handleConfirm}>
        {confirmText}
      </Button>
    </div>
  </div>
</Modal>
