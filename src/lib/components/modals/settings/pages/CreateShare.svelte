<script lang="ts">
  import { Plus } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import ShareFormFields from './ShareFormFields.svelte';
  import { customExpiry } from './share-expiry';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { shareSchema } from '#lib/zod/share.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { generateRandomString } from '#lib/utils/string.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';

  let open = $state(false);

  const form = superForm(
    defaults<Infer<typeof shareSchema>>(zod(shareSchema)),
    {
      dataType: 'json',
      validators: zod(shareSchema),
      onSubmit({ jsonData }) {
        if ($formData.expiryOption === 'custom' && $formData.expiresAt)
          jsonData({
            ...$formData,
            customExpiresAt: customExpiry($formData.expiresAt, null),
          });
      },
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            trpc.share.list.utils.invalidate();
            open = false;
            return void toast.success(form.message.text);
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { form: formData, enhance, submitting, tainted } = form;
</script>

<Button onclick={() => (open = true)} variant="outline">
  <Plus size={16} class="shrink-0" />
  Create
</Button>

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted)}
  busy={$submitting}
  onDiscard={() => form.reset()}
>
  <ModalBreadcrumbHeader section="Shares" title="Create share" icon={Plus} />
  <ModalBody>
    <form
      method="POST"
      action="/api/share/save/form"
      class="grid gap-4"
      use:enhance
    >
      <ShareFormFields {form} />
      <Form.Button>Create</Form.Button>
    </form>
  </ModalBody>
</Modal>
