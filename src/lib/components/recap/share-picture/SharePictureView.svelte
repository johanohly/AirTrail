<script lang="ts">
  import { ArrowLeft, Download, Share } from '@o7/icon/lucide';

  import {
    recapQuery,
    recapUrl,
    whose,
  } from '#lib/components/recap/recap-url.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Tabs from '#lib/components/ui/tabs/index.ts';
  import { mapPreferences } from '#lib/map/map-preferences.svelte.ts';
  import type { ShareData } from '#lib/recap/share-data.ts';
  import { goto } from '$app/navigation';

  import SharePictureRenderer from './SharePictureRenderer.svelte';
  import type { Look } from './draw-share-picture';
  import { pictureDefaults, type PictureMap } from './picture-options';

  let {
    data,
    preview,
    onsavepreview,
  }: {
    data: ShareData;
    preview?: Blob;
    onsavepreview: (image: Blob) => void;
  } = $props();
  const url = $derived(recapUrl());
  const story = $derived(url.searchParams.get('size') === 'story');
  let look = $state<Look>('blue');
  const options = $state(pictureDefaults(mapPreferences));
  const original = $derived(
    !story &&
      look === 'blue' &&
      options.projection === mapPreferences.projection &&
      options.basemap === mapPreferences.basemap &&
      options.routeDisplay === mapPreferences.routeDisplay,
  );
  const tracked = $derived(data.paths.some(Boolean));
  const cached = $derived(original && preview);
  let failed = $state(false);
  let attempt = $state(0);
  let drawn = $state.raw<Blob>();
  const blob = $derived(cached || drawn);
  let src = $state<string>();
  let message = $state('');

  $effect(() => {
    void [
      data,
      story,
      look,
      options.projection,
      options.basemap,
      options.routeDisplay,
      attempt,
    ];
    drawn = undefined;
    failed = false;
    message = '';
  });
  $effect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    src = url;
    return () => URL.revokeObjectURL(url);
  });
  const ready = (image: Blob) => {
    drawn = image;
    if (original) onsavepreview(image);
  };
  const file = $derived(
    blob &&
      new File(
        [blob],
        `AirTrail-${data.label}-${story ? 'story' : 'post'}.png`,
        {
          type: 'image/png',
        },
      ),
  );
  const canShare = $derived(
    !!file && !!navigator.canShare?.({ files: [file] }),
  );
  const save = () => {
    if (!file) return;
    const a = document.createElement('a');
    a.download = file.name;
    a.href = src!;
    a.click();
    message = 'Image saved';
  };
  const send = async () => {
    try {
      await navigator.share({ files: [file!] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        message = 'Could not share. Save the image instead.';
    }
  };
</script>

<div class="page bg-background">
  <header class="flex h-14 flex-none items-center gap-1 px-2 sm:px-6">
    <Button
      variant="ghost"
      href={recapQuery(data.label)}
      class="text-muted-foreground px-2.5"
      aria-label="Back to {whose('your')} year"
    >
      <ArrowLeft size={18} /><span class="max-w-[40vw] truncate max-sm:hidden">
        {whose()} year
      </span>
    </Button>
    <span
      class="text-muted-foreground/60 text-sm max-sm:hidden"
      aria-hidden="true"
    >
      /
    </span>
    <h1 class="text-sm font-medium sm:pl-2.5">Share image</h1>
  </header>
  <div class="desk">
    <div class="frame bg-muted" class:story aria-busy={!blob && !failed}>
      {#if failed}
        <div role="alert" class="grid justify-items-center gap-4 p-6 text-sm">
          <p class="text-center">
            Could not capture this map. Check your connection or try a different
            basemap.
          </p>
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              attempt += 1;
            }}
          >
            Try again
          </Button>
        </div>
      {:else if src}
        <img
          {src}
          class:old={!blob}
          alt="Map of {data.label}, {data.stats
            .map(({ value, label }) => `${value.toLocaleString()} ${label}`)
            .join(', ')}, {data.geometry.fresh.length} new airports"
        />
      {:else}
        <p class="text-muted-foreground text-sm" role="status">
          Drawing {whose('your')} map
        </p>
      {/if}
    </div>
    <div class="controls">
      <Tabs.Root
        value={story ? 'story' : 'post'}
        onValueChange={(v) =>
          goto(recapQuery(data.label, { view: 'share', size: v }), {
            shallow: true,
            replace: true,
          })}
      >
        <Tabs.List class="w-full" aria-label="Size">
          <Tabs.Trigger value="post">Post</Tabs.Trigger>
          <Tabs.Trigger value="story">Story</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      <Tabs.Root
        value={look}
        onValueChange={(v) => {
          look = v as Look;
        }}
      >
        <Tabs.List class="w-full" aria-label="Colour">
          <Tabs.Trigger value="blue">Blue</Tabs.Trigger>
          <Tabs.Trigger value="light">Light</Tabs.Trigger>
          <Tabs.Trigger value="dark">Dark</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      <Tabs.Root
        value={options.projection}
        onValueChange={(v) => {
          options.projection = v as PictureMap['projection'];
        }}
      >
        <Tabs.List class="w-full" aria-label="Projection">
          <Tabs.Trigger value="mercator">Flat</Tabs.Trigger>
          <Tabs.Trigger value="globe">Globe</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      <Tabs.Root
        value={options.basemap}
        onValueChange={(v) => {
          options.basemap = v as PictureMap['basemap'];
        }}
      >
        <Tabs.List class="w-full" aria-label="Basemap">
          <Tabs.Trigger value="default">Map</Tabs.Trigger>
          <Tabs.Trigger value="satellite">Satellite</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      {#if tracked}
        <Tabs.Root
          value={options.routeDisplay}
          onValueChange={(v) => {
            options.routeDisplay = v as PictureMap['routeDisplay'];
          }}
        >
          <Tabs.List class="w-full" aria-label="Routes">
            <Tabs.Trigger value="tracks">Tracks</Tabs.Trigger>
            <Tabs.Trigger value="points">Arcs</Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
      {/if}
      <div class="flex gap-2">
        {#if canShare}
          <Button size="lg" class="flex-1 px-2" disabled={!blob} onclick={send}>
            <Share size={16} /> Share image
          </Button>
        {/if}
        <Button
          size="lg"
          variant={canShare ? 'outline' : 'default'}
          class="flex-1 px-2"
          disabled={!blob}
          onclick={save}
        >
          <Download size={16} /> Save image
        </Button>
      </div>
      <p class="text-muted-foreground text-sm text-pretty">
        Shows {whose('your')} routes, new airports and totals. No names, dates or
        flight numbers.
      </p>
      <p class="text-sm" role="status">{message}</p>
    </div>
  </div>
</div>

{#if !cached && !failed}
  {#key `${options.projection}-${options.basemap}-${options.routeDisplay}-${attempt}`}
    <SharePictureRenderer
      {data}
      {story}
      {look}
      {...options}
      onready={ready}
      onerror={() => {
        failed = true;
      }}
    />
  {/key}
{/if}

<style>
  .page {
    min-height: 100dvh;
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
  }
  .desk {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 24px 64px;
    padding: 8px 24px 32px;
  }
  .frame {
    display: grid;
    place-items: center;
    width: min(100%, 520px, calc((100dvh - 150px) * 0.8));
    min-width: 260px;
    aspect-ratio: 4 / 5;
    border-radius: 10px;
    overflow: hidden;
    box-shadow:
      0 0 0 1px rgb(127 127 127 / 0.2),
      0 18px 40px -12px rgb(0 0 0 / 0.35);
  }
  .frame.story {
    width: min(100%, 400px, calc((100dvh - 150px) * 0.5625));
    min-width: 230px;
    aspect-ratio: 9 / 16;
  }
  img {
    min-height: 0;
    max-height: 100%;
    object-fit: contain;
    width: 100%;
    transition: opacity 0.2s ease-out;
  }
  img.old {
    opacity: 0.4;
  }
  .controls {
    width: min(100%, 320px);
    display: grid;
    gap: 12px;
  }
  @media (max-width: 899px), (max-height: 540px) {
    header {
      height: 44px;
    }
    .desk {
      padding: 4px 12px 12px;
      gap: 16px;
      align-content: center;
    }
    .controls {
      width: min(100%, 360px);
      grid-template-columns: 2fr 3fr;
      gap: 8px;
    }
    .controls > :global(:nth-child(n + 3)) {
      grid-column: 1 / -1;
    }
    .controls :global([role='tab']) {
      padding-inline: 4px;
    }
    .controls p {
      font-size: 12px;
      line-height: 16px;
    }
    .frame,
    .frame.story {
      min-width: 0;
      width: min(100%, 380px, max(160px, (100dvh - 300px) * 0.8));
    }
    .frame.story {
      width: min(100%, 320px, max(130px, (100dvh - 300px) * 0.5625));
    }
  }
  @media (min-width: 580px) and (max-height: 540px) {
    .frame {
      width: min(34vw, (100dvh - 76px) * 0.8);
    }
    .frame.story {
      width: min(34vw, (100dvh - 76px) * 0.5625);
    }
    .controls {
      width: min(54vw, 360px);
    }
  }
</style>
