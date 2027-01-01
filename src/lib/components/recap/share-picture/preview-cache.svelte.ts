import { SvelteMap } from 'svelte/reactivity';
import { online } from 'svelte/reactivity/window';

import { mapPreferences } from '#lib/map/map-preferences.svelte.ts';
import type { ShareData } from '#lib/recap/share-data.ts';

import { pictureDefaults } from './picture-options';

export const createPreviewCache = (
  getData: () => ShareData | null,
  supported: () => boolean | undefined,
  tracksPending: () => boolean,
) => {
  const options = $derived(pictureDefaults(mapPreferences));
  const pictures = new SvelteMap<string, Blob>();
  // A flight edited in another tab can change the picture for the same year.
  const key = $derived.by(() => {
    const data = getData();
    const drawn =
      data && options.routeDisplay === 'points' ? { ...data, paths: [] } : data;
    return JSON.stringify([options, drawn]);
  });
  const preview = $derived(pictures.get(key));
  const remember = (image: Blob) => pictures.set(key, image);
  let failed = $state<string>();
  const loading = $derived(
    supported() !== false && !!online.current && failed !== key,
  );
  $effect(() => {
    if (online.current) failed = undefined;
  });
  let src = $state<string>();
  $effect(() => {
    if (!preview) {
      src = undefined;
      return;
    }
    const url = URL.createObjectURL(preview);
    src = url;
    return () => URL.revokeObjectURL(url);
  });

  return {
    get options() {
      return options;
    },
    get key() {
      return key;
    },
    get image() {
      return preview;
    },
    get src() {
      return src;
    },
    get loading() {
      return loading;
    },
    get tracksPending() {
      return tracksPending();
    },
    get failed() {
      return failed === key;
    },
    remember,
    fail() {
      failed = key;
    },
  };
};
export type PreviewCache = ReturnType<typeof createPreviewCache>;
