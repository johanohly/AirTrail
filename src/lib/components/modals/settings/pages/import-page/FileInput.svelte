<script lang="ts">
  let { onfiles }: { onfiles: (files: File[]) => void } = $props();
</script>

<!-- For inside a label. It is emptied first, or choosing the same file again
     would do nothing. Files of other types can still be dropped. -->
<input
  type="file"
  multiple
  class="sr-only"
  accept=".csv,.tsv,.txt,.json,.ics"
  onclick={(event) => (event.currentTarget.value = '')}
  onchange={(event) => onfiles([...(event.currentTarget.files ?? [])])}
/>
