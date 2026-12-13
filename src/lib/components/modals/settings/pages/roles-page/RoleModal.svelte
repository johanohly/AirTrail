<script lang="ts">
  import { ShieldCheck } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { refreshAll } from '$app/navigation';
  import { page } from '$app/state';
  import {
    hasClientPermission,
    impliedPermission,
    type Permission,
    type PermissionGroup,
  } from '#lib/authorization/permissions.ts';
  import { groupAccessItems } from '#lib/authorization/access-presentation.ts';
  import { createAccessSelection } from '#lib/authorization/access-selection.ts';
  import AccessMatrix from '#lib/components/access/AccessMatrix.svelte';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import { Label } from '#lib/components/ui/label/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { api } from '#lib/trpc/index.ts';
  import { getErrorText } from '#lib/utils/error.ts';
  import { openModalsState } from '#lib/state.svelte.ts';
  import {
    ROLE_DESCRIPTION_MAX_LENGTH,
    ROLE_NAME_MAX_LENGTH,
  } from '#lib/zod/role.ts';

  export type EditableRole = {
    id?: string;
    name: string;
    description: string | null;
    permissions: Permission[];
  };

  type PermissionItem = PermissionGroup['permissions'][number];

  let {
    open = $bindable(),
    role,
    permissionGroups,
    onSaved,
  }: {
    open: boolean;
    role: EditableRole | null;
    permissionGroups: PermissionGroup[];
    onSaved: () => Promise<void>;
  } = $props();

  let name = $state('');
  let description = $state('');
  let permissions = $state<Permission[]>([]);
  let saving = $state(false);

  $effect(() => {
    if (!open) return;
    name = role?.name ?? '';
    description = role?.description ?? '';
    permissions = selection.withReadForWrite(role?.permissions ?? [], allRows);
  });

  const presentedPermissionGroups = $derived(
    permissionGroups.map((group) => ({
      label: group.label,
      rows: groupAccessItems(group.permissions, (permission) => permission.key),
    })),
  );
  // Clearing a broader grant can leave a held write without its read.
  const allRows = $derived(
    presentedPermissionGroups.flatMap((group) => group.rows),
  );
  const selection = createAccessSelection<PermissionItem, Permission>({
    key: (permission) => permission.key,
    describe: (permission) => permission.description,
    selectable: (action) =>
      action.items.filter((permission) =>
        hasClientPermission(page.data.authorization, permission.key),
      ),
    broader: impliedPermission,
  });

  const save = async () => {
    if (!name.trim()) return void toast.error('Enter a role name.');
    saving = true;
    try {
      const input = {
        name: name.trim(),
        description: description.trim() || null,
        permissions,
      };
      if (role?.id) {
        await api.role.update.mutate({ id: role.id, ...input });
      } else {
        await api.role.create.mutate(input);
      }
      open = false;
      toast.success(role?.id ? 'Role updated.' : 'Role created.');
    } catch (error) {
      toast.error(getErrorText(error) || 'Could not save the role.');
      saving = false;
      return;
    }

    try {
      await refreshAll();
      if (
        hasClientPermission(page.data.authorization, 'roles.manage') ||
        hasClientPermission(page.data.authorization, 'users.roles.assign')
      ) {
        await onSaved();
      } else {
        openModalsState.settingsTab = 'general';
      }
    } catch {
      toast.error('Role saved, but the page could not be refreshed.');
    } finally {
      saving = false;
    }
  };
</script>

<Modal bind:open class="max-w-2xl">
  <ModalBreadcrumbHeader
    section="Roles"
    title={role?.id ? 'Edit role' : 'Create role'}
    icon={ShieldCheck}
  />
  <ModalBody>
    <div class="space-y-5">
      <div class="grid gap-2">
        <Label for="role-name">Name</Label>
        <Input
          id="role-name"
          bind:value={name}
          maxlength={ROLE_NAME_MAX_LENGTH}
        />
      </div>
      <div class="grid gap-2">
        <Label for="role-description">Description</Label>
        <Input
          id="role-description"
          bind:value={description}
          maxlength={ROLE_DESCRIPTION_MAX_LENGTH}
          placeholder="What people with this role can do"
        />
      </div>

      <div class="space-y-5">
        {#each presentedPermissionGroups as group}
          <section class="space-y-2">
            <h3 class="text-sm font-semibold">{group.label}</h3>
            <div class="divide-y rounded-md border">
              <AccessMatrix
                rows={group.rows}
                cellState={(row, action) => ({
                  checked: selection.actionChecked(permissions, action),
                  indeterminate: selection.actionIndeterminate(
                    permissions,
                    action,
                  ),
                  inherited: selection.actionInherited(
                    permissions,
                    row,
                    action,
                  ),
                  disabled:
                    selection.actionItems(action).length === 0 ||
                    selection.actionInherited(permissions, row, action),
                  title: selection.actionTitle(permissions, row, action),
                })}
                onToggle={(row, action) =>
                  (permissions = selection.withReadForWrite(
                    selection.toggle(permissions, row, action),
                    allRows,
                  ))}
              />
            </div>
          </section>
        {/each}
      </div>

      <Button class="w-full" onclick={save} loading={saving}>Save role</Button>
    </div>
  </ModalBody>
</Modal>
