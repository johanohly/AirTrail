<script lang="ts">
  import { KeyRound } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import { PasswordInput } from '#lib/components/ui/input/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { postViaForm } from '#lib/utils/index.ts';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import { editPasswordSchema } from '#lib/zod/user.ts';

  let open = $state(false);

  const form = superForm(
    defaults<Infer<typeof editPasswordSchema>>(zod(editPasswordSchema)),
    {
      validators: zod(editPasswordSchema),
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            toast.success(form.message.text);
            postViaForm('/log-out', {});
            return;
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { form: formData, enhance, submitting, tainted } = form;
</script>

<Button variant="outline" onclick={() => (open = true)}>Edit password</Button>

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted)}
  busy={$submitting}
  onDiscard={() => form.reset()}
>
  <ModalBreadcrumbHeader
    section="Security"
    title="Edit password"
    icon={KeyRound}
  />
  <ModalBody>
    <form
      class="flex flex-col gap-2"
      method="POST"
      action="/api/users/edit-password"
      use:enhance
    >
      <Form.Field {form} name="currentPassword">
        <Form.Control>
          {#snippet children({ props })}
            <Form.Label>Current Password</Form.Label>
            <PasswordInput bind:value={$formData.currentPassword} {...props} />
          {/snippet}
        </Form.Control>
        <Form.FieldErrors />
      </Form.Field>
      <div class="flex justify-between gap-2">
        <Form.Field {form} name="newPassword">
          <Form.Control>
            {#snippet children({ props })}
              <Form.Label>New Password</Form.Label>
              <PasswordInput bind:value={$formData.newPassword} {...props} />
            {/snippet}
          </Form.Control>
          <Form.FieldErrors />
        </Form.Field>
        <Form.Field {form} name="confirmPassword">
          <Form.Control>
            {#snippet children({ props })}
              <Form.Label>Confirm Password</Form.Label>
              <PasswordInput
                bind:value={$formData.confirmPassword}
                {...props}
              />
            {/snippet}
          </Form.Control>
          <Form.FieldErrors />
        </Form.Field>
      </div>
      <Form.Button class="mt-1">Save</Form.Button>
    </form>
  </ModalBody>
</Modal>
