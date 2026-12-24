<script lang="ts">
  import { Download, Share } from '@o7/icon/lucide';
  import { untrack } from 'svelte';

  import type { PassportData } from '#lib/components/recap/passport/passport-design.ts';
  import {
    describe,
    type Page,
  } from '#lib/components/recap/passport/passport-layout.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';
  import * as Tabs from '#lib/components/ui/tabs/index.ts';

  import { drawFlatPage } from './page-images/page-image';

  let {
    open = $bindable(),
    pages,
    data,
  }: { open: boolean; pages: Page[]; data: PassportData } = $props();

  let picked = $state(0);
  let size = $state<'post' | 'story'>('post');
  let src = $state<string>();
  let blob = $state.raw<Blob>();
  let message = $state('');
  const page = $derived(pages[Math.min(picked, pages.length - 1)]);
  $effect(() => {
    if (open)
      untrack(() => {
        picked = 0;
      });
  });

  $effect(() => {
    if (!open || !page) return;
    let cancelled = false;
    let url: string | undefined;
    src = undefined;
    const height = size === 'story' ? 1920 : 1350;
    blob = undefined;
    message = '';
    void drawFlatPage({
      page,
      data,
      width: 1080,
      height,
      h: height / 2,
      share: true,
    })
      .then(
        (canvas) =>
          new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png')),
      )
      .then((next) => {
        if (cancelled) return;
        if (!next) {
          message = 'Could not draw the image';
          return;
        }

        blob = next;
        url = URL.createObjectURL(next);
        src = url;
      })
      .catch(() => {
        if (!cancelled) message = 'Could not draw the image';
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  });

  const file = $derived(
    blob &&
      new File(
        [blob],
        `AirTrail-${data.year.label}-${page?.section ?? 'page'}-${size}.png`,
        { type: 'image/png' },
      ),
  );
  const canShare = $derived(
    !!file && !!navigator.canShare?.({ files: [file] }),
  );
  const save = () => {
    if (!file || !src) return;
    const a = document.createElement('a');
    a.download = file.name;
    a.href = src;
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

<Modal bind:open class="max-w-2xl">
  <ModalHeader><h2 class="text-lg font-medium">Share page</h2></ModalHeader>
  <ModalBody>
    <div class="flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
      <div class="frame" class:story={size === 'story'} aria-busy={!blob}>
        {#if src && page}
          <img
            {src}
            data-ready={blob ? '' : undefined}
            alt={describe(page, data.year)}
          />
        {/if}
      </div>
      <div class="grid w-full max-w-72 gap-3">
        {#if pages.length > 1}
          <Tabs.Root
            value={String(picked)}
            onValueChange={(value) => {
              picked = Number(value);
            }}
          >
            <Tabs.List class="w-full" aria-label="Page">
              {#each pages as p, i (i)}
                <Tabs.Trigger value={String(i)}>Page {p.no}</Tabs.Trigger>
              {/each}
            </Tabs.List>
          </Tabs.Root>
        {/if}
        <Tabs.Root bind:value={size}>
          <Tabs.List class="w-full" aria-label="Size">
            <Tabs.Trigger value="post">Post</Tabs.Trigger>
            <Tabs.Trigger value="story">Story</Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
        {#if canShare}
          <Button size="lg" disabled={!blob} onclick={send}>
            <Share size={16} /> Share image
          </Button>
        {/if}
        <Button
          size="lg"
          variant={canShare ? 'outline' : 'default'}
          disabled={!blob}
          onclick={save}
        >
          <Download size={16} /> Save image
        </Button>
        <p class="text-muted-foreground text-sm text-pretty">
          No names, exact dates or flight numbers.
        </p>
        <p class="text-sm" role="status">{message}</p>
      </div>
    </div>
  </ModalBody>
</Modal>

<style>
  .frame {
    width: 288px;
    max-width: 78vw;
    aspect-ratio: 4 / 5;
    border-radius: 10px;
    overflow: hidden;
    background: #fff6df;
    box-shadow:
      0 0 0 1px rgb(127 127 127 / 0.2),
      0 14px 30px -12px rgb(0 0 0 / 0.35);
  }
  .frame.story {
    width: 236px;
    aspect-ratio: 9 / 16;
  }
  img {
    display: block;
    width: 100%;
  }
</style>
