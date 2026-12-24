import { COVER_OVERHANG } from '#lib/components/recap/passport/page-turn/page-turn-renderer.ts';
import type { Tab } from '#lib/components/recap/passport/page-turn/section-tabs.ts';
import type { PassportData } from '#lib/components/recap/passport/passport-design.ts';
import {
  faceOf,
  type PassportLayout,
  type Page,
} from '#lib/components/recap/passport/passport-layout.ts';

import { drawBoundPage } from './page-image';
import { PageImageCache } from './page-image-cache.svelte';

export const pixelRatio = () =>
  Math.min(2, Math.max(1, window.devicePixelRatio || 1));

export const createPageImages = (
  book: PassportLayout,
  single: boolean,
  tabs: Tab[],
  getPage: () => { width: number; height: number; data: PassportData },
  onDrawn: (canvas: HTMLCanvasElement) => void,
) => {
  const total = book.leaves.length;
  type Side = 'front' | 'back';

  const pageKey = (leaf: number, side: Side) =>
    single && side === 'back' && leaf > 1 ? '1:back' : `${leaf}:${side}`;
  /** Plain paper, for a page that is turned faster than it can be drawn. */
  const BLANK_PAGE = 'spare';
  const pageForKey = (key: string): Page => {
    if (key === BLANK_PAGE) return { kind: 'blank', no: null, section: null };
    const [leaf, side] = key.split(':') as [string, Side];
    return faceOf(book, Number(leaf), side);
  };

  const cache = new PageImageCache(
    async (key) => {
      const { width, height, data } = getPage();
      const page = pageForKey(key);
      const cloth = page.kind === 'cover' || page.kind === 'endpaper';
      const scale = pixelRatio();
      const canvas = await drawBoundPage({
        page,
        data,
        width: Math.round((width + (cloth ? COVER_OVERHANG : 0)) * scale),
        height: Math.round((height + (cloth ? COVER_OVERHANG * 2 : 0)) * scale),
        left: key.endsWith('back'),
      });
      canvas.style.cssText = 'display:block;width:100%;height:100%';
      return canvas;
    },

    onDrawn,
  );
  const load = (key: string) => cache.load(key);

  const preload = async (position: number, busy: () => boolean) => {
    // The closed cover needs only its two faces. Maps wait until it opens.
    if (!position && !single) {
      for (const side of ['front', 'back'] as const)
        void load(pageKey(0, side));
      return false;
    }
    const near = (n: number) => {
      const keys = [pageKey(Math.min(position + n, total), 'front')];
      if (position + n > 0 && position + n <= total)
        keys.push(pageKey(position + n - 1, 'back'));
      return position + n < 0 ? [] : keys;
    };
    const wanted = [0, 1, -1, 2, -2].flatMap(near);
    const starts = Object.values(book.starts).flatMap((n) => [
      pageKey(Math.min(n, total), 'front'),
      pageKey(n - 1, 'back'),
    ]);
    // The last page can be lifted, and there is a cover behind it.
    if (position + 2 >= total)
      starts.push(pageKey(total, 'back'), pageKey(total + 1, 'front'));
    // A jump always turns the sheets with a tab, so those are ready too.
    for (const { leaf } of tabs)
      if (leaf < total)
        starts.push(pageKey(leaf, 'front'), pageKey(leaf, 'back'));

    return cache.prepare(
      [...new Set([...wanted, ...starts, BLANK_PAGE])],
      busy,
    );
  };

  const loadTurn = (position: number, goal: number) => {
    const step = goal > position ? 1 : -1;
    // A page must be drawn before it can be seen turning.
    const previous = position > 0 ? pageKey(position - 1, 'back') : null;
    const soon = [
      ...tabs
        .filter(
          (t) =>
            t.leaf >= Math.min(position, goal) &&
            t.leaf < Math.max(position, goal),
        )
        .flatMap((t) => [pageKey(t.leaf, 'front'), pageKey(t.leaf, 'back')]),
      pageKey(Math.min(goal, total), 'front'),
      goal > 0 ? pageKey(goal - 1, 'back') : null,
      step > 0 ? pageKey(position, 'front') : previous,
    ].filter((k) => k !== null);

    return Promise.all(soon.map(load));
  };
  const attachPage = (key: () => string | null) => (node: HTMLElement) => {
    void cache.version;
    const name = key();
    const canvas = name && cache.get(name);
    if (canvas) node.replaceChildren(canvas);
    else {
      node.replaceChildren();
      if (name) void load(name);
    }
  };
  const isCloth = (key: string | null) =>
    !!key && ['cover', 'endpaper'].includes(pageForKey(key).kind);

  const ready = (leaf: number) =>
    !!cache.get(pageKey(leaf, 'front')) && !!cache.get(pageKey(leaf, 'back'));
  const face = (leaf: number, side: Side) =>
    cache.get(pageKey(leaf, side)) ?? cache.get(BLANK_PAGE);
  return {
    cache,
    preload,
    loadTurn,
    ready,
    face,
    attachPage,
    isCloth,
    pageKey,
  };
};
