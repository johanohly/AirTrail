import { onMount, tick, untrack } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';

import {
  createPageImages,
  pixelRatio,
} from '#lib/components/recap/passport/page-images/book-images.ts';
import type { PassportData } from '#lib/components/recap/passport/passport-design.ts';
import type { PassportLayout } from '#lib/components/recap/passport/passport-layout.ts';

import { pageTurnGestures } from './page-turn-gestures';
import { PageTurnPhysics } from './page-turn-physics';
import { PageTurnRenderer } from './page-turn-renderer';
import { drawTab, sectionTabs } from './section-tabs';

type BookView = {
  stage?: HTMLElement;
  canvasHost?: HTMLElement;
  width: number;
  height: number;
  fold: number;
  single: boolean;
  data: PassportData;
  tabElements: (HTMLElement | null)[];
};

export const createPageTurn = (
  book: PassportLayout,
  getView: () => BookView,
) => {
  const view = $derived(getView());
  const single = untrack(() => view.single);
  const width = $derived(view.width);
  const height = $derived(view.height);
  const fold = $derived(view.fold);
  const stage = $derived(view.stage);
  const canvasHost = $derived(view.canvasHost);
  // On a phone the sections stick out of the back cover instead, at the top,
  // since the outer edge of a turned page is off the screen.
  const tabs = untrack(() => (single ? [] : sectionTabs(book, height)));
  const physics = new PageTurnPhysics(
    book.leaves.map((l, i) => ({
      rigid: l.rigid,
      marked: tabs.some((t) => t.leaf === i),
    })),
  );
  physics.tipping = untrack(() => (single ? 0.45 : 0));
  const still = $derived(prefersReducedMotion.current);

  const total = book.leaves.length;
  // Each sheet shows this much of its edge past the one on top of it.
  const sheetOffset = untrack(() =>
    single ? Math.min(0.5, 8 / total) : Math.min(1, 18 / total),
  );

  const edges = Array.from(
    { length: Math.ceil((total * sheetOffset) / 1.4) },
    (_, i) => i * 1.4,
  );

  let renderer: PageTurnRenderer | null = null;
  // The stationary pages remain visible under the turning pages.
  let under = $state.raw(physics.under);
  let position = $state(physics.turned);

  let dragging = $state(false);
  let turning = $state.raw<number[]>([]);
  let tabImages = $state.raw<
    {
      leaf: number;
      top: number;
      front: HTMLCanvasElement;
      back: HTMLCanvasElement;
    }[]
  >([]);
  $effect(() => {
    if (view.tabElements.length || stage) untrack(positionStacks);
  });

  const images = createPageImages(
    book,
    single,
    tabs,
    () => ({ width, height, data: view.data }),
    (canvas) => {
      renderer?.load(canvas);
      if (physics.turningPages.length) requestFrame();
    },
  );

  const preload = async () => {
    if (await images.preload(position, () => physics.turningPages.length > 0)) {
      renderer?.keep(
        new Set([
          ...images.cache.all(),
          ...tabImages.flatMap((tab) => [tab.front, tab.back]),
        ]),
      );
    }
  };
  // Room around the book for sheets that rise towards the eye.
  const ROOM = 96;
  let origin = { x: 0, y: 0 };
  const measure = () => {
    if (!stage || !canvasHost) return;
    const w = single ? window.innerWidth : width * 2 + ROOM * 2;
    const h = height + ROOM * 2;
    // From the layout, never measured on the screen: the book may be in the
    // middle of an animation, and a turn would keep that moment's offset.
    origin = { x: single ? fold : w / 2, y: h / 2 };
    canvasHost.style.width = `${w}px`;
    canvasHost.style.height = `${h}px`;
    renderer?.resize(w, h, pixelRatio());
    physics.width = width;
    physics.height = height;
  };

  let unavailable = false;
  const onContextLost = () => {
    unavailable = true;
    renderer = null;
    physics.jump(position);
    gestures.cancelDrag();
    syncPages();
  };
  const startAnimation = () => {
    if (still || unavailable || !canvasHost) return false;
    if (renderer) return true;
    renderer = PageTurnRenderer.take();
    if (!renderer) {
      unavailable = true;
      return false;
    }
    renderer.canvas.addEventListener('webglcontextlost', onContextLost);
    canvasHost.replaceChildren(renderer.canvas);
    measure();
    return true;
  };
  const releaseRenderer = () => {
    renderer?.canvas.removeEventListener('webglcontextlost', onContextLost);
    renderer?.release();
    renderer = null;
  };
  const finishAnimation = () => {
    if (!renderer) return;
    if (position) renderer.clear();
    else releaseRenderer();
  };

  let frame = 0;
  let last = 0;
  let clearNextFrame = false;
  const renderFrame = (now: number) => {
    frame = 0;
    const animating = physics.step(Math.max(0.001, (now - last) / 1000));
    last = now;
    syncPages();
    if (animating) {
      renderer?.draw({
        sheets: physics.turningPages.map((turn) => ({
          turn,
          front: images.face(turn.leaf, 'front'),
          back: images.face(turn.leaf, 'back'),
          tabs: tabImages.filter((t) => t.leaf === turn.leaf),
        })),
        origin,
        page: { w: width, h: height },
        left: physics.under.left >= 0,
        right: true,
      });
      clearNextFrame = false;
      const peek = physics.turningPages[0];
      if (!(
        physics.turningPages.length === 1 &&
        peek?.mode === 'peek' &&
        Math.abs(peek.angle - peek.target) < 0.0001 &&
        Math.abs(peek.speed) < 0.001
      ))
        frame = requestAnimationFrame(renderFrame);
    } else if (!clearNextFrame) {
      // The page underneath is on screen before the turning page goes.
      clearNextFrame = true;
      frame = requestAnimationFrame(renderFrame);
    } else {
      finishAnimation();
      clearNextFrame = false;
      void preload();
    }
  };
  const requestFrame = () => {
    if (frame) return;
    last = performance.now();
    clearNextFrame = false;
    frame = requestAnimationFrame(renderFrame);
  };
  // Stacks follow the turning sheets on every frame, so they are set on the
  // elements themselves.
  const positionStacks = () => {
    if (!stage) return;
    const { left, right } = physics.piles;
    stage.style.setProperty(
      '--left',
      `${Math.max(0, left - 1) * sheetOffset}px`,
    );
    stage.style.setProperty('--right', `${right * sheetOffset}px`);
    // The book's own shadow widens under the cover as it comes down.
    const cover = Math.max(0, -Math.cos(physics.angleOf(0)));
    stage.style.setProperty('--spread', String(cover));
    tabs.forEach((t, i) =>
      view.tabElements[i]?.style.setProperty(
        '--d',
        `${physics.above(t.leaf) * sheetOffset}px`,
      ),
    );
  };
  const syncPages = () => {
    const next = physics.under;
    if (next.left !== under.left || next.right !== under.right) under = next;
    if (physics.turned !== position) position = physics.turned;
    const moving = physics.turningPages;
    if (
      moving.length !== turning.length ||
      moving.some((page, index) => page.leaf !== turning[index])
    )
      turning = moving.map((page) => page.leaf);
    positionStacks();
  };

  let requestId = 0;
  const turnTo = async (to: number) => {
    requestId++;
    const request = requestId;
    const goal = Math.max(0, Math.min(total, to));
    if (goal === position && !physics.turningPages.length) return;

    await images.loadTurn(position, goal);
    if (!stage || request !== requestId) return;
    if (!startAnimation()) {
      physics.jump(goal);
      syncPages();
      finishAnimation();
      await tick();
      void preload();
      return;
    }

    physics.turnTo(goal, images.ready);
    gestures.releaseIfTurning();
    syncPages();
    requestFrame();
  };
  const gestures = pageTurnGestures(physics, {
    get stage() {
      return stage;
    },
    single,
    get canHover() {
      return !still && !unavailable;
    },
    get hasRenderer() {
      return !!renderer;
    },
    startAnimation,
    syncPages,
    requestFrame,
    turnTo,
    setDragging(value) {
      if (value) requestId++;
      dragging = value;
    },
  });
  onMount(() => {
    measure();
    tabImages = tabs.map((t) => ({
      leaf: t.leaf,
      top: t.top,
      front: drawTab(t.section, false, pixelRatio()),
      back: drawTab(t.section, true, pixelRatio()),
    }));
    for (const t of tabImages)
      for (const face of [t.front, t.back]) {
        face.style.cssText = 'display:block;width:100%;height:100%';
      }
    void preload();
    const resize = () => {
      measure();
      requestFrame();
    };
    window.addEventListener('resize', resize);
    return () => {
      releaseRenderer();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      requestId++;
      images.cache.clear();
    };
  });
  // Another size needs the pages drawn again.
  let drawnAt = untrack(() => width);
  $effect(() => {
    if (single && fold) untrack(measure);
  });
  $effect(() => {
    if (width === drawnAt) return;
    drawnAt = width;
    untrack(() => {
      images.cache.clear();
      renderer?.keep(new Set());
      physics.jump(physics.turned);
      gestures.cancelDrag();
      syncPages();
      measure();
      void preload();
    });
  });

  return {
    images,
    gestures,
    turnTo,
    tabs,
    edges,
    get tabImages() {
      return tabImages;
    },
    get position() {
      return position;
    },
    get under() {
      return under;
    },
    get turning() {
      return turning;
    },
    get dragging() {
      return dragging;
    },
  };
};
export type PageTurn = ReturnType<typeof createPageTurn>;
