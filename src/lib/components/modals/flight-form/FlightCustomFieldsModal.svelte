<script lang="ts">
  import { Info, Settings, SlidersHorizontal } from '@o7/icon/lucide';

  import CustomFieldInput from './CustomFieldInput.svelte';
  import { validateCustomFields } from './validate-custom-fields';

  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';
  import {
    normalizeOptions,
    type CustomFieldDefinition,
  } from '#lib/utils/custom-fields.ts';
  import { isSmallScreen } from '#lib/utils/size.ts';

  let {
    definitions = [],
    values = $bindable<Record<number, unknown>>(),
    dirty: outerDirty = $bindable(false),
    disabled = false,
    savedFieldIds,
    onOpenSettings,
    title = 'Custom Fields',
    triggerLabel = 'Custom Fields',
    entityLabel = 'flight',
    emptyDescription,
  }: {
    definitions?: CustomFieldDefinition[];
    values?: Record<number, unknown>;
    dirty?: boolean;
    disabled?: boolean;
    /** Field IDs that have values saved in the database. When provided,
     *  fields with defaults that aren't in this set are flagged as unsaved. */
    savedFieldIds?: Set<number>;
    /** Called when the user wants to configure custom fields in settings. */
    onOpenSettings?: () => void;
    title?: string;
    triggerLabel?: string;
    entityLabel?: string;
    emptyDescription?: string;
  } = $props();

  let open = $state(false);
  let errors = $state<Record<number, string>>({});
  let snapshot = $state<Record<number, unknown>>({});
  let snapshotDirty = $state(false);

  // Seed default values whenever definitions or values change.
  // Only fills in fields that don't already have a value set.
  $effect(() => {
    if (!definitions.length) return;

    let changed = false;
    const next = { ...(values ?? {}) };
    for (const def of definitions) {
      if (def.defaultValue != null && !(def.id in next)) {
        next[def.id] = def.defaultValue;
        changed = true;
      }
    }
    if (changed) {
      values = next;
    }
  });

  const errorCount = $derived(Object.keys(errors).length);
  const innerDirty = $derived(
    JSON.stringify(values ?? {}) !== JSON.stringify(snapshot),
  );

  /** True when there are defaulted field values that aren't yet saved on this entity. */
  const hasUnsavedDefaults = $derived.by(() => {
    if (!savedFieldIds) return false;
    return definitions.some(
      (def) => def.defaultValue != null && !savedFieldIds.has(def.id),
    );
  });

  const setValue = (id: number, val: unknown) => {
    values = { ...(values ?? {}), [id]: val };
    outerDirty = true;
    // Clear error for this field on change
    if (errors[id]) {
      const { [id]: _, ...rest } = errors;
      errors = rest;
    }
  };

  /**
   * Validate all custom field values. Returns true if valid.
   * If invalid, opens the modal and shows per-field errors.
   */
  export function validate(): boolean {
    errors = validateCustomFields(definitions, values ?? {});
    if (errorCount > 0) {
      snapshot = { ...(values ?? {}) };
      snapshotDirty = outerDirty;
      open = true;
      return false;
    }
    return true;
  }
</script>

<Button
  size={$isSmallScreen ? 'sm' : 'icon-sm'}
  variant="outline"
  class={errorCount > 0
    ? 'relative overflow-visible border-destructive text-destructive'
    : hasUnsavedDefaults
      ? 'relative overflow-visible border-amber-500 text-amber-600 dark:text-amber-400'
      : ''}
  {disabled}
  onclick={() => {
    snapshot = { ...(values ?? {}) };
    snapshotDirty = outerDirty;
    open = true;
  }}
>
  <SlidersHorizontal size={16} />
  {#if $isSmallScreen}
    {triggerLabel}
  {/if}
  {#if errorCount > 0}
    <span
      class="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground"
    >
      !
    </span>
  {:else if hasUnsavedDefaults}
    <span
      class="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white"
    >
      !
    </span>
  {/if}
</Button>

<Modal
  bind:open
  dismissal="form"
  dirty={innerDirty}
  onDiscard={() => {
    values = { ...snapshot };
    outerDirty = snapshotDirty;
    errors = {};
  }}
  class="max-w-md"
>
  <ModalHeader class="pb-0">
    <h2 class="text-lg font-medium">{title}</h2>
  </ModalHeader>
  <ModalBody>
    <div class="grid gap-4">
      {#if hasUnsavedDefaults}
        <Alert.Root variant="warning">
          <Info />
          <Alert.Description>
            Some fields below are showing default values that haven't been saved
            on this {entityLabel} yet. Saving the flight will apply these defaults.
          </Alert.Description>
        </Alert.Root>
      {/if}
      {#if definitions.length === 0}
        <div class="flex flex-col items-center gap-3 py-4 text-center">
          <SlidersHorizontal size={32} class="text-muted-foreground/50" />
          <div class="space-y-1">
            <p class="text-sm font-medium">No custom fields yet</p>
            <p class="text-sm text-muted-foreground">
              {#if onOpenSettings}
                {emptyDescription ??
                  'Track extra structured details that AirTrail does not include by default.'}
              {:else}
                An administrator can configure custom fields in settings.
              {/if}
            </p>
          </div>
          {#if onOpenSettings}
            <Button
              size="sm"
              variant="outline"
              onclick={() => {
                open = false;
                onOpenSettings();
              }}
            >
              <Settings size={14} />
              Configure in Settings
            </Button>
          {/if}
        </div>
      {:else}
        {#each definitions as field (field.id)}
          <CustomFieldInput
            id="cf-{field.id}"
            label={field.label}
            description={field.description ?? ''}
            fieldType={field.fieldType}
            required={field.required}
            options={normalizeOptions(field.options)}
            error={errors[field.id] ?? ''}
            value={(values ?? {})[field.id] ?? null}
            onchange={(val) => setValue(field.id, val)}
          />
        {/each}
      {/if}
    </div>
  </ModalBody>
  {#if definitions.length > 0}
    <div class="flex justify-end gap-2 px-6 pb-4">
      <Button
        size="sm"
        variant="outline"
        onclick={() => {
          values = { ...snapshot };
          outerDirty = snapshotDirty;
          errors = {};
          open = false;
        }}
      >
        Cancel
      </Button>
      <Button size="sm" onclick={() => (open = false)}>Save</Button>
    </div>
  {/if}
</Modal>
