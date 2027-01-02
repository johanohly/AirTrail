<script lang="ts">
  import {
    RadioGroup as RadioGroupPrimitive,
    type WithoutChildrenOrChild,
  } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    ref = $bindable(null),
    class: className,
    ...restProps
  }: WithoutChildrenOrChild<RadioGroupPrimitive.ItemProps> = $props();
</script>

<RadioGroupPrimitive.Item
  bind:ref
  class={cn(
    'border-primary text-primary ring-offset-background focus-visible:ring-ring grid aspect-square size-4 shrink-0 place-items-center rounded-full border focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
    className,
  )}
  {...restProps}
>
  {#snippet children({ checked })}
    {#if checked}
      <span class="size-2 rounded-full bg-current"></span>
    {/if}
  {/snippet}
</RadioGroupPrimitive.Item>
