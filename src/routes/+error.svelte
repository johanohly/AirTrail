<script lang="ts">
  import { page } from '$app/state';
  import { Button } from '#lib/components/ui/button/index.ts';
</script>

<div class="flex flex-col h-full items-center justify-center">
  {#if page.status === 404}
    <p class="text-lg">Page not found</p>
    <h1 class="text-3xl font-bold">404</h1>
    <Button href="/" variant="outline">Go back</Button>
  {:else}
    <h1 class="text-4xl font-bold">An unknown error occured</h1>
    <p class="text-lg">{page.error?.message}</p>
    <p class="italic text-sm">
      If you are the site owner, please check the logs for more information.
    </p>
  {/if}
</div>
