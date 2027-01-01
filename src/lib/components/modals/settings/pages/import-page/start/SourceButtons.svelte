<script lang="ts">
  import SourceIcon from '../SourceIcon.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { SOURCES, type SourceValue } from '#lib/import/sources/sources.ts';

  let {
    focused,
    onchoose,
  }: {
    /** The source to return to after looking at its steps. */
    focused: SourceValue | null;
    onchoose: (source: SourceValue) => void;
  } = $props();

  const focusOn = (source: SourceValue) => (button: HTMLElement) => {
    if (source === focused) button.focus({ preventScroll: true });
  };
</script>

<section class="space-y-3" aria-labelledby="import-sources">
  <h3 id="import-sources" class="text-sm font-medium">
    Where do I find my file?
  </h3>
  <ul class="flex flex-wrap gap-1.5">
    {#each SOURCES as { value, name } (value)}
      <li>
        <Button
          {@attach focusOn(value)}
          variant="outline"
          class="h-10 rounded-lg border-border bg-transparent pl-2 pr-3 font-normal shadow-none hover:bg-card-hover"
          onclick={() => onchoose(value)}
        >
          <SourceIcon source={value} class="size-6" />
          {name}
        </Button>
      </li>
    {/each}
  </ul>
</section>
