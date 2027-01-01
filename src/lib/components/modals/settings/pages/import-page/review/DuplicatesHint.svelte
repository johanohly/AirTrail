<script lang="ts">
  import { resolve } from '$app/paths';
  import { pluralize } from '#lib/utils/index.ts';

  let { count }: { count: number } = $props();
</script>

<p class="text-sm tabular-nums text-muted-foreground text-pretty">
  {count.toLocaleString()}
  {pluralize(count, 'flight')}
  {count === 1 ? 'looks like a duplicate' : 'look like duplicates'}, as two apps
  can describe the same flight differently.
  <a
    href={resolve('/tools/deduplicate')}
    class="text-blue-500 underline-offset-4 hover:underline"
  >
    Check for duplicates
  </a>
</p>
