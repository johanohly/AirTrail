<script lang="ts">
  import { appConfig } from '#lib/state.svelte.ts';

  /*
   * AeroDataBox's terms (§5.4) require a linked credit on free and trial
   * plans, wherever its data is shown. Without a key, lookups use another
   * service.
   */
</script>

{#if appConfig.configured?.integrations.aeroDataBoxKey}
  <p class="text-xs text-muted-foreground">
    Flight data by
    <a
      href="https://aerodatabox.com"
      target="_blank"
      rel="noopener"
      class="underline decoration-dotted underline-offset-2 hover:text-foreground"
    >
      AeroDataBox
    </a>
  </p>
{/if}
