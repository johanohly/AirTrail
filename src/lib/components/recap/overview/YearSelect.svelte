<script lang="ts">
  import { recapQuery } from '#lib/components/recap/recap-url.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import { goto } from '$app/navigation';

  let { label, years }: { label: number; years: number[] } = $props();
</script>

<Select.Root
  type="single"
  value={String(label)}
  onValueChange={(v) => goto(recapQuery(Number(v)), { shallow: true })}
>
  <Select.Trigger
    size="default"
    class="h-auto w-auto justify-start gap-2 border-0 bg-transparent p-0 text-5xl leading-none font-bold tracking-tighter tabular-nums shadow-none data-[size=default]:h-auto dark:bg-transparent dark:hover:bg-transparent"
    aria-label="Year, {label}"
  >
    {label}
  </Select.Trigger>
  <Select.Content>
    {#each years as y (y)}
      <Select.Item value={String(y)} label={String(y)} />
    {/each}
  </Select.Content>
</Select.Root>
