<script lang="ts">
  import { ChevronLeft, ChevronRight, Share, X } from '@o7/icon/lucide';
  import { onMount, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';

  import type { Year } from '#lib/recap/data.ts';
  import type { Preferences } from '#lib/zod/user.ts';
  import type { Stop } from './data';
  import { Air, OVER } from './air';
  import { type BookData, PAGE_H, PAGE_W } from './art';
  import {
    describe,
    faceOf,
    type Page,
    pagesAt,
    planBook,
    type Section,
    SECTIONS,
  } from './plan';
  import { printBound } from './print';
  import ShareSheet from './ShareSheet.svelte';
  import { stampBox, stampSlots } from './slots';
  import StampFlights from './StampFlights.svelte';
  import { printTab, TAB_H, TAB_IN, TAB_OUT, TABS, tabsOf } from './tab';
  import { type Flight, Turner } from './turner';

  import { Button } from '#lib/components/ui/button/index.ts';

  let {
    data,
    log,
    prefs,
    single,
    width,
    fold = 0,
    turned = $bindable(0),
    lifted = $bindable(false),
    onsection,
    onclose,
  }: {
    data: BookData;
    log: Year;
    prefs: Preferences;
    /** One page at a time, filling a phone. */
    single: boolean;
    /** Of a page. */
    width: number;
    /** How far the fold is from the edge of the screen, on a phone. */
    fold?: number;
    turned?: number;
    /** Whether the cover is off the first page, or on its way. */
    lifted?: boolean;
    onsection?: (section: Section | null) => void;
    /** Shows a way out, beside turning back to the cover. */
    onclose?: () => void;
  } = $props();

  const year = $derived(data.year);
  // The book is made once. Another year or another way of holding it is
  // another book.
  const book = untrack(() => planBook(data.year, single));
  // On a phone the sections stick out of the back cover instead, at the top,
  // since the outer edge of a turned page is off the screen.
  const tabs = untrack(() => (single ? [] : tabsOf(book)));
  const turner = new Turner(
    book.leaves.map((l, i) => ({
      rigid: l.rigid,
      marked: tabs.some((t) => t.leaf === i),
    })),
  );
  turner.tipping = untrack(() => (single ? 0.45 : 0));
  const H = $derived(Math.round((width * PAGE_H) / PAGE_W));
  const still = $derived(prefersReducedMotion.current);

  const total = book.leaves.length;
  // Each sheet shows this much of its edge past the one on top of it.
  const SHEET = untrack(() =>
    single ? Math.min(0.5, 8 / total) : Math.min(1, 18 / total),
  );

  const EDGES = Array.from(
    { length: Math.ceil((total * SHEET) / 1.4) },
    (_, i) => i * 1.4,
  );

  type Side = 'front' | 'back';

  const keyOf = (leaf: number, side: Side) =>
    single && side === 'back' && leaf > 1 ? '1:back' : `${leaf}:${side}`;
  const pageOf = (key: string): Page => {
    const [leaf, side] = key.split(':') as [string, Side];
    return faceOf(book, Number(leaf), side);
  };

  let stage = $state<HTMLElement>();
  let sky = $state<HTMLCanvasElement>();
  let air: Air | null = null;
  const prints = new Map<string, HTMLCanvasElement>();
  const asked = new Map<string, Promise<void>>();
  let printed = $state(0);
  // What lies still under anything in the air.
  let under = $state.raw(turner.under);
  let at = $state(turner.turned);
  $effect(() => {
    turned = at;
    lifted = at > 0 || (dragging && under.right > 0);
  });

  const rightKey = $derived(keyOf(under.right, 'front'));
  const leftKey = $derived(under.left >= 0 ? keyOf(under.left, 'back') : null);
  /** The leaves in the air, whose tabs are drawn along with them. */
  let aloft = $state('');
  let tabEls = $state<(HTMLElement | null)[]>(tabs.map(() => null));
  let tabPrints = $state.raw<
    {
      leaf: number;
      top: number;
      front: HTMLCanvasElement;
      back: HTMLCanvasElement;
    }[]
  >([]);
  $effect(() => {
    if (tabEls.length || stage) untrack(arrange);
  });
  const opened = $derived(at > 0);
  const shown = $derived(pagesAt(book, at, single));
  let selected = $state<Section>();
  const section = $derived(
    selected && book.starts[selected] === at
      ? selected
      : at
        ? (SECTIONS.findLast((s) => (book.starts[s] ?? Infinity) <= at) ?? null)
        : null,
  );
  $effect(() => {
    onsection?.(section);
  });

  const ratio = () => Math.min(2, Math.max(1, window.devicePixelRatio || 1));

  let failed = $state(false);
  const print = (key: string) => {
    const known = asked.get(key);
    if (known) return known;
    const page = pageOf(key);
    const cloth = page.kind === 'cover' || page.kind === 'endpaper';
    const scale = ratio();
    const w = width;
    const job: Promise<void> = printBound({
      page,
      data,
      width: Math.round((width + (cloth ? OVER : 0)) * scale),
      height: Math.round((H + (cloth ? OVER * 2 : 0)) * scale),
      left: key.endsWith('back'),
    })
      .then((canvas) => {
        if (w !== width || !stage || asked.get(key) !== job) return;
        canvas.style.cssText = 'display:block;width:100%;height:100%';
        prints.set(key, canvas);
        air?.load(canvas);
        printed += 1;
        if (turner.flights.length) run();
      })
      .catch(() => {
        if (stage) failed = true;
      });
    asked.set(key, job);
    return job;
  };

  /** Plain paper, for a page that is turned faster than it can be drawn. */
  let spare: HTMLCanvasElement | null = null;

  const idle = () =>
    new Promise<void>((done) =>
      'requestIdleCallback' in window
        ? requestIdleCallback(() => done(), { timeout: 120 })
        : setTimeout(done, 16),
    );

  /** Draws the pages around the open one, nearest first, and drops the rest. */
  let round = 0;
  const prepare = async () => {
    if (!at && !single) return;
    const mine = (round += 1);
    const near = (n: number) => {
      const keys = [keyOf(Math.min(at + n, total), 'front')];
      if (at + n > 0 && at + n <= total) keys.push(keyOf(at + n - 1, 'back'));
      return at + n < 0 ? [] : keys;
    };
    const wanted = [0, 1, -1, 2, -2].flatMap(near);
    const starts = Object.values(book.starts).flatMap((n) => [
      keyOf(Math.min(n, total), 'front'),
      keyOf(n - 1, 'back'),
    ]);
    // The last page can be lifted, and there is a cover behind it.
    if (at + 2 >= total)
      starts.push(keyOf(total, 'back'), keyOf(total + 1, 'front'));
    // A jump always turns the sheets with a tab, so those are ready too.
    for (const { leaf } of tabs)
      if (leaf < total) starts.push(keyOf(leaf, 'front'), keyOf(leaf, 'back'));
    const all = [...new Set([...wanted, ...starts])];
    for (const key of all) {
      if (asked.has(key)) continue;
      if (turner.flights.length) return;
      await idle();
      if (mine !== round || !stage || turner.flights.length) return;
      await print(key);
    }
    spare ??= await printBound({
      page: { kind: 'blank', no: null, section: null },
      data,
      width: Math.round(width),
      height: H,
    });
    if (prints.size <= 18) return;
    for (const key of prints.keys())
      if (!all.includes(key)) {
        prints.delete(key);
        asked.delete(key);
      }
    air?.keep(
      new Set([
        ...prints.values(),
        ...(spare ? [spare] : []),
        ...tabPrints.flatMap((t) => [t.front, t.back]),
      ]),
    );
  };

  // Room around the book for sheets that rise towards the eye.
  const ROOM = 96;
  let origin = { x: 0, y: 0 };
  const measure = () => {
    if (!stage || !sky) return;
    const w = single ? window.innerWidth : width * 2 + ROOM * 2;
    const h = H + ROOM * 2;
    // From the layout, never measured on the screen: the book may be in the
    // middle of an animation, and a turn would keep that moment's offset.
    origin = { x: single ? fold : w / 2, y: h / 2 };
    sky.style.width = `${w}px`;
    sky.style.height = `${h}px`;
    air?.resize(w, h, ratio());
    turner.width = width;
    turner.height = H;
  };

  let generation = $state(0);
  let unavailable = false;
  const lost = () => {
    unavailable = true;
    air = null;
    turner.jump(at);
    held = null;
    dragging = false;
    settle();
  };
  const animate = () => {
    if (still || unavailable || !sky) return false;
    if (air) return true;
    air = Air.create(sky);
    if (!air) {
      unavailable = true;
      return false;
    }
    sky.addEventListener('webglcontextlost', lost);
    measure();
    return true;
  };
  const dispose = () => {
    sky?.removeEventListener('webglcontextlost', lost);
    air?.destroy();
    air = null;
  };
  const rest = () => {
    if (!air) return;
    if (at) air.clear();
    else {
      dispose();
      // A deliberately lost context needs a fresh canvas on the next turn.
      generation++;
    }
  };

  let frame = 0;
  let last = 0;
  let blankNext = false;
  const paint = (now: number) => {
    frame = 0;
    const flying = turner.step(Math.max(0.001, (now - last) / 1000));
    last = now;
    settle();
    if (flying) {
      air?.draw({
        sheets: turner.flights.map((flight) => ({
          flight,
          front: prints.get(keyOf(flight.leaf, 'front')) ?? spare,
          back: prints.get(keyOf(flight.leaf, 'back')) ?? spare,
          tabs: tabPrints.filter((t) => t.leaf === flight.leaf),
        })),
        origin,
        page: { w: width, h: H },
        left: turner.under.left >= 0,
        right: true,
      });
      blankNext = false;
      const peek = turner.flights[0];
      if (!(
        turner.flights.length === 1 &&
        peek?.mode === 'peek' &&
        Math.abs(peek.angle - peek.target) < 0.0001 &&
        Math.abs(peek.speed) < 0.001
      ))
        frame = requestAnimationFrame(paint);
    } else if (!blankNext) {
      // The page underneath is on screen before the one in the air goes.
      blankNext = true;
      frame = requestAnimationFrame(paint);
    } else {
      rest();
      blankNext = false;
      void prepare();
    }
  };
  const run = () => {
    if (frame) return;
    last = performance.now();
    blankNext = false;
    frame = requestAnimationFrame(paint);
  };
  // Piles follow the sheets in the air on every frame, so they are set on the
  // elements themselves.
  const arrange = () => {
    if (!stage) return;
    const { left, right } = turner.piles;
    stage.style.setProperty('--left', `${Math.max(0, left - 1) * SHEET}px`);
    stage.style.setProperty('--right', `${right * SHEET}px`);
    // The book's own shadow widens under the cover as it comes down.
    const cover = Math.max(0, -Math.cos(turner.angleOf(0)));
    stage.style.setProperty('--spread', String(cover));
    tabs.forEach((t, i) =>
      tabEls[i]?.style.setProperty('--d', `${turner.above(t.leaf) * SHEET}px`),
    );
  };
  const settle = () => {
    const next = turner.under;
    if (next.left !== under.left || next.right !== under.right) under = next;
    if (turner.turned !== at) at = turner.turned;
    const up = turner.flights.map((f) => f.leaf).join();
    if (up !== aloft) aloft = up;
    arrange();
  };

  let action = 0;
  export const go = async (to: number) => {
    const mine = ++action;
    const goal = Math.max(0, Math.min(total, to));
    if (goal === at && !turner.flights.length) return;
    const step = goal > at ? 1 : -1;
    // A page must be drawn before it can be seen turning.
    const soon = [
      ...tabs
        .filter(
          (t) => t.leaf >= Math.min(at, goal) && t.leaf < Math.max(at, goal),
        )
        .flatMap((t) => [keyOf(t.leaf, 'front'), keyOf(t.leaf, 'back')]),
      keyOf(Math.min(goal, total), 'front'),
      goal > 0 ? keyOf(goal - 1, 'back') : null,
      step > 0 ? keyOf(at, 'front') : at > 0 ? keyOf(at - 1, 'back') : null,
    ].filter((k) => k !== null);
    await Promise.all(soon.map(print));
    if (!stage || mine !== action) return;
    if (!animate()) {
      turner.jump(goal);
      settle();
      rest();
      await tick();
      void prepare();
      return;
    }
    turner.go(
      goal,
      (leaf) =>
        prints.has(keyOf(leaf, 'front')) && prints.has(keyOf(leaf, 'back')),
    );
    settle();
    run();
  };
  export const openTo = (to: Section) => {
    selected = to;
    return go(book.starts[to] ?? 1);
  };
  export const focus = () => stage?.focus({ preventScroll: true });

  onMount(() => {
    measure();
    tabPrints = tabs.map((t) => ({
      leaf: t.leaf,
      top: t.top,
      front: printTab(t.section, false, ratio()),
      back: printTab(t.section, true, ratio()),
    }));
    for (const t of tabPrints)
      for (const face of [t.front, t.back]) {
        face.style.cssText = 'display:block;width:100%;height:100%';
      }
    // The closed cover needs only its two faces. Wait for opening before fetching maps.
    if (!single) void print(keyOf(0, 'back'));
    void prepare();
    const resize = () => {
      measure();
      run();
    };
    window.addEventListener('resize', resize);
    return () => {
      dispose();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      round = -1;
      action++;
      asked.clear();
      prints.clear();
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
      prints.clear();
      asked.clear();
      air?.keep(new Set());
      turner.jump(turner.turned);
      settle();
      measure();
      void prepare();
    });
  });

  let held: Flight | null = null;
  let press: { id: number; x: number; y: number; touch: boolean } | null = null;
  let trail: { x: number; t: number }[] = [];
  let dragging = $state(false);
  let slid = false;

  const place = (e: MouseEvent) => {
    const box = stage!.getBoundingClientRect();
    const spine = single ? box.left : box.left + box.width / 2;
    return { x: e.clientX - spine, v: (e.clientY - box.top) / H };
  };
  const down = (e: PointerEvent) => {
    if (e.button || press) return;
    slid = false;
    // The screen's edges belong to the browser's own back swipe.
    if (
      e.pointerType === 'touch' &&
      (e.clientX < 20 || e.clientX > window.innerWidth - 12)
    )
      return;
    press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType === 'touch',
    };
    trail = [{ x: e.clientX, t: e.timeStamp }];
  };
  const move = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) {
      if (e.pointerType === 'mouse' && !e.buttons) hover(e);
      return;
    }
    const { x, v } = place(e);
    if (!held) {
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (Math.abs(dx) < 6) return;
      if (press.touch && Math.abs(dy) > Math.abs(dx)) return;
      const from = x - dx;
      const outward = !single && (from > 0 ? dx > 0 : dx < 0);
      if ((outward || (!at && dx > 0)) && !turner.flights.length) {
        press = null;
        return;
      }
      if (!animate()) {
        slid = true;
        stage!.setPointerCapture(e.pointerId);
        return;
      }
      held = turner.hold(
        from,
        Math.max(0, Math.min(1, v)),
        dx < 0 ? -1 : 1,
        !outward,
      );
      if (!held) {
        press = null;
        return;
      }
      action++;
      dragging = true;
      slid = true;
      stage!.setPointerCapture(e.pointerId);
      settle();
      run();
    }
    turner.drag(held, x);
    trail.push({ x: e.clientX, t: e.timeStamp });
    if (trail.length > 8) trail.shift();
  };
  const up = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x;
    press = null;
    if (!held) {
      if (slid && e.type !== 'pointercancel' && Math.abs(dx) > width * 0.16)
        void go(at + (dx < 0 ? 1 : -1));
      return;
    }
    const recent = trail.filter((p) => e.timeStamp - p.t < 90);
    const first = recent[0];
    const speed =
      first && e.timeStamp - first.t > 8 && e.type !== 'pointercancel'
        ? ((e.clientX - first.x) / (e.timeStamp - first.t)) * 1000
        : 0;
    turner.release(held, speed);
    held = null;
    dragging = false;
    settle();
    run();
  };
  const click = (e: MouseEvent) => {
    // The end of a drag is not a press on what lies underneath.
    if (!slid || !e.detail) {
      // The button beside the book does the same for keyboards.
      const tab = e.target instanceof Element && e.target.closest('.tab');
      if (!at && !tab && place(e).x > 0) void go(1);
      return;
    }
    slid = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const EDGE = 38;
  const sideAt = (x: number): -1 | 1 | 0 =>
    x > width - EDGE && x < width + 14
      ? 1
      : !single && x < -width + EDGE && x > -width - 14
        ? -1
        : 0;
  const hover = (e: PointerEvent) => {
    if (still || unavailable) return;
    const { x, v } = place(e);
    // On its way out, or over a tab, the pointer isn't about to turn a page.
    const away =
      e.type === 'pointerleave' ||
      (e.target instanceof Element && !!e.target.closest('.tab'));
    const side = !away && v > 0 && v < 1 ? sideAt(x) : 0;
    if (!air && (!side || (!at && side < 0) || !animate())) return;
    const before = turner.flights.length;
    turner.peek(side, v);
    if (turner.flights.length || before) {
      settle();
      run();
    }
  };

  const keydown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      PageDown: at + 1,
      PageUp: at - 1,
      Home: 1,
      End: total,
    }[e.key];
    if (to === undefined || (!opened && !single && e.key !== 'ArrowRight'))
      return;
    e.preventDefault();
    void go(to);
  };

  let flights = $state.raw<Stop | null>(null);
  let sharing = $state(false);
  // Opening the book moves the focus to it, which only keyboards need to see.
  let keyboard = $state(false);
  const zones = $derived(
    under.right === at && under.left === at - 1
      ? shown.flatMap((page, i) => {
          if (page.kind !== 'stamps') return [];
          const left = i === 0 && shown.length > 1;
          const unit = width / PAGE_W;
          return stampSlots(page.stops.length, stampBox(PAGE_H)).map(
            (slot, j) => ({
              stop: page.stops[j]!,
              x: slot.x * unit - (left ? width : 0),
              y: slot.y * unit,
              w: slot.w * unit,
              h: slot.h * unit,
            }),
          );
        })
      : [],
  );
  const numbers = $derived(shown.flatMap((p) => (p.no ? [p.no] : [])));
  const where = $derived(
    !numbers.length
      ? 'Cover'
      : numbers.length > 1
        ? `Pages ${numbers.join(' and ')} of ${book.count}`
        : `Page ${numbers[0]} of ${book.count}`,
  );
  const sharable = $derived(
    shown.filter(
      (p, i) =>
        !['cover', 'endpaper', 'blank'].includes(p.kind) &&
        // Both halves of the sky are one picture.
        (p.kind !== 'sky' || shown.findIndex((q) => q.kind === 'sky') === i),
    ),
  );

  const hang = (key: () => string | null) => (node: HTMLElement) => {
    void printed;
    const name = key();
    const canvas = name && prints.get(name);
    if (canvas) node.replaceChildren(canvas);
    else {
      node.replaceChildren();
      if (name) void print(name);
    }
  };
  const surface =
    'absolute p-0 rounded-none bg-transparent hover:bg-transparent transition-none';
  const isCloth = (key: string | null) =>
    !!key && ['cover', 'endpaper'].includes(pageOf(key).kind);
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Arrow keys work from every control in the book.) -->
<div
  class="book"
  class:single
  class:opened
  style:--fold="{fold}px"
  style:--w="{width}px"
  style:--h="{H}px"
  style:--over="{OVER}px"
  role="group"
  aria-roledescription="book"
  aria-label="Your {year.label} passport"
  onkeydown={keydown}
>
  <div
    class="stage"
    class:dragging
    class:shut={!at}
    class:keys={keyboard}
    bind:this={stage}
    tabindex="-1"
    role="group"
    aria-label={where}
    data-book
    data-turned={at}
    data-busy={dragging ? '' : undefined}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onpointerleave={(e) => !press && hover(e)}
    onclickcapture={click}
  >
    <div class="ground" aria-hidden="true"></div>
    {#each ['left', 'right'] as const as side (side)}
      {#if side === 'right' || under.left >= 0}
        <div class="half {side}" aria-hidden="true">
          <div class="board"></div>
          {#each EDGES as e (e)}
            <div class="edge" style:--e="{e}px"></div>
          {/each}
        </div>
      {/if}
    {/each}

    {#if single}
      <div class="index" role="group" aria-label="Sections">
        {#each SECTIONS.filter((s) => book.starts[s]) as s (s)}
          <Button
            variant="ghost"
            class="px-0 {section === s ? 'on' : ''}"
            style="--ink:{TABS[s].color}"
            aria-current={section === s ? 'page' : undefined}
            onclick={() => openTo(s)}
          >
            {TABS[s].label}
          </Button>
        {/each}
      </div>
    {:else}
      <div role="group" aria-label="Sections">
        {#each tabs as t, i (t.section)}
          {@const past = t.leaf < at}
          <Button
            variant="ghost"
            class="tab {surface} {past ? 'past' : ''} {aloft
              .split(',')
              .includes(String(t.leaf))
              ? 'aloft'
              : ''}"
            bind:ref={tabEls[i]}
            style="top:{t.top}px;--th:{TAB_H}px;--tw:{TAB_IN +
              TAB_OUT}px;--in:{TAB_IN}px"
            aria-label={TABS[t.section].label}
            aria-current={section === t.section ? 'page' : undefined}
            onclick={() => openTo(t.section)}
          >
            <span
              class="size-full"
              {@attach (node) => {
                const face = tabPrints[i]?.[past ? 'back' : 'front'];
                if (face) node.replaceChildren(face);
              }}
            ></span>
          </Button>
        {/each}
      </div>
    {/if}

    {#if leftKey}
      <div
        class="page left"
        class:cloth={isCloth(leftKey)}
        role="img"
        aria-label={shown.length > 1 ? describe(shown[0]!, year) : ''}
        {@attach hang(() => leftKey)}
      ></div>
    {/if}
    <div
      class="page right"
      class:cloth={isCloth(rightKey)}
      role="img"
      aria-label={describe(shown.at(-1)!, year)}
      {@attach hang(() => rightKey)}
    ></div>

    {#each zones as z (z.stop.id)}
      <Button
        variant="ghost"
        class="stamp {surface}"
        style="left:calc({single ? 0 : 50}% + {z.x - z.w / 2}px);top:{z.y -
          (z.h - 34 * (width / PAGE_W)) / 2}px;width:{z.w}px;height:{z.h}px"
        aria-label="{z.stop.city} {z.stop.code}, {z.stop.first
          ? 'new'
          : 'return visit'}. Show flights"
        onclick={() => (flights = z.stop)}
      ></Button>
    {/each}

    {#if opened || single}
      {#if at > 0}
        <Button
          variant="ghost"
          class="{surface} turn back"
          aria-label={at === 1
            ? 'Close the passport'
            : single
              ? 'Previous page'
              : 'Previous pages'}
          tabindex="-1"
          onclick={() => go(at - 1)}
        ></Button>
      {/if}
      {#if at < total}
        <Button
          variant="ghost"
          class="{surface} turn next"
          aria-label="Next page"
          tabindex="-1"
          onclick={() => go(at + 1)}
        ></Button>
      {/if}
    {/if}
    {#key generation}
      <canvas class="air" bind:this={sky} aria-hidden="true"></canvas>
    {/key}
  </div>

  {#if opened || single}
    <div class="bar">
      <Button
        variant="outline"
        size="icon"
        class="rounded-full"
        aria-label={at === 1 && !single
          ? 'Close the passport'
          : 'Previous page'}
        disabled={at === 0}
        onclick={() => go(at - 1)}
      >
        <ChevronLeft />
      </Button>
      <span class="where text-muted-foreground tabular-nums">{where}</span>
      <Button
        variant="outline"
        size="icon"
        class="rounded-full"
        aria-label="Next page"
        disabled={at === total}
        onclick={() => go(at + 1)}
      >
        <ChevronRight />
      </Button>
      <span class="grow"></span>
      <Button
        variant="outline"
        disabled={!sharable.length}
        onclick={() => (sharing = true)}
      >
        <Share size={16} />
        {single ? 'Share' : 'Share page'}
      </Button>
      {#if onclose}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close passport"
          onclick={onclose}
        >
          <X size={20} />
        </Button>
      {/if}
    </div>
  {/if}
  <p class="sr-only" aria-live="polite">
    {opened
      ? `${where}. ${shown.map((p) => describe(p, year)).join('. ')}`
      : ''}
  </p>
</div>

<svelte:window
  onkeydown={() => (keyboard = true)}
  onpointerdown={() => (keyboard = false)}
/>

{#if failed}<p role="alert">Could not draw a passport page.</p>{/if}
<StampFlights bind:stop={flights} {data} {prefs} {log} />
<ShareSheet bind:open={sharing} pages={sharable} {data} />

<style>
  .book {
    position: relative;
    width: calc(var(--w) * 2);
    margin: 0 auto;
    --ink: #173e38;
  }
  .book.single {
    width: var(--w);
  }
  .stage {
    position: relative;
    height: var(--h);
    outline: none;
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .stage.keys:focus-visible::after {
    content: '';
    position: absolute;
    z-index: 4;
    inset: 4px;
    border-radius: 10px;
    border: 2px solid #246ae3;
    pointer-events: none;
  }
  .stage.shut .page.right {
    cursor: pointer;
  }
  .stage.dragging {
    cursor: grabbing;
  }
  .half,
  .page {
    position: absolute;
    top: 0;
    width: var(--w);
    height: var(--h);
  }
  .right {
    left: 50%;
  }
  .left {
    right: 50%;
  }
  .single .right {
    left: 0;
  }
  .single .left {
    right: 100%;
  }
  /* Everything under the page stays joined at the spine, and shows at the
     outer edge and the foot as much as there are sheets below. The pile is as
     deep as its last sheet, and the ones above it follow at even steps. */
  .right {
    --deep: var(--right, 0px);
  }
  .left {
    --deep: var(--left, 0px);
  }
  .board,
  .edge {
    --d: max(0px, var(--deep) - var(--e, 0px));
    position: absolute;
    top: calc(var(--d) * 0.5);
    bottom: calc(var(--d) * -0.5);
    left: 0;
    right: calc(var(--d) * -1);
    border-radius: 0 10px 10px 0;
  }
  .board {
    top: calc(var(--over) * -1);
    bottom: calc(var(--over) * -1 - var(--d) * 0.5);
    right: calc(var(--over) * -1 - var(--d));
    background: #0d3431;
    border-radius: 0 20px 20px 0;
  }
  .left .board,
  .left .edge {
    left: calc(var(--d) * -1);
    right: 0;
    border-radius: 10px 0 0 10px;
  }
  .left .board {
    left: calc(var(--over) * -1 - var(--d));
    border-radius: 20px 0 0 20px;
  }
  .edge {
    background: #f6ebcd;
    box-shadow: 0 0 0 0.5px #8f7a4a88;
  }
  .page.cloth {
    top: calc(var(--over) * -1);
    width: calc(var(--w) + var(--over));
    height: calc(var(--h) + var(--over) * 2);
  }
  .page:not(.cloth):empty {
    background: #fff6df;
  }
  .ground {
    position: absolute;
    --half: calc(var(--spread, 0) * (var(--w) + var(--over)));
    left: calc(50% - var(--half));
    top: 0;
    width: calc(var(--w) + var(--over) + var(--half));
    height: calc(var(--h) + var(--over));
    border-radius: 20px;
    box-shadow:
      0 4px 6px rgb(0 0 0 / 0.22),
      0 26px 40px -8px rgb(0 0 0 / 0.36);
  }
  .single .ground {
    left: calc(var(--half) * -1);
  }
  .air {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    pointer-events: none;
    z-index: 5;
    max-width: none;
  }
  .single .air {
    left: calc(var(--fold) * -1);
    translate: 0 -50%;
  }
  .stage :global(.stamp) {
    position: absolute;
    z-index: 2;
    border-radius: 14px;
    outline: none;
    transition: background-color 0.15s ease-out;
  }
  @media (hover: hover) {
    .stage :global(.stamp):hover {
      background: #836c3b1c;
    }
  }
  .stage :global(.stamp):focus-visible {
    box-shadow: 0 0 0 3px #246ae3;
  }
  .stage :global(.turn) {
    position: absolute;
    z-index: 3;
    top: 0;
    width: 38px;
    height: 100%;
    outline: none;
  }
  .stage :global(.turn.next) {
    right: 0;
  }
  .stage :global(.turn.back) {
    left: 0;
  }
  /* What shows of the turned pages. */
  .single .stage :global(.turn.back) {
    left: calc(var(--fold) * -1);
    width: calc(var(--fold) + 8px);
  }
  /* Comes out from under its own sheet, over the ones below. */
  .stage :global(.tab) {
    position: absolute;
    left: calc(100% - var(--in));
    translate: var(--d, 0px) calc(var(--d, 0px) * 0.5);
    width: var(--tw);
    height: var(--th);
    border-radius: 0 9px 9px 0;
    outline: none;
  }
  .stage :global(.tab.past) {
    left: auto;
    right: calc(100% - var(--in));
    translate: calc(var(--d, 0px) * -1) calc(var(--d, 0px) * 0.5);
    border-radius: 9px 0 0 9px;
  }
  .stage :global(.tab.aloft) {
    opacity: 0;
  }
  .stage :global(.tab):focus-visible {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--ring);
  }
  @media (hover: hover) {
    .stage :global(.tab):hover,
    .index :global(button):hover {
      filter: brightness(1.12);
    }
  }
  /* Glued to the back cover, which stays where it is. Pages turn in front. */
  .index {
    position: absolute;
    bottom: calc(100% - 7px);
    left: 12px;
    right: 6px;
    display: flex;
    gap: 5px;
  }
  .index :global(button) {
    flex: 1;
    height: 43px;
    padding-bottom: 7px;
    border-radius: 9px 9px 0 0;
    background: linear-gradient(0deg, rgb(0 0 0 / 0.34), transparent 42%)
      color-mix(in oklab, var(--ink) 66%, #0d3431);
    color: rgb(255 246 223 / 0.8);
    font:
      700 12.5px Arial,
      Helvetica,
      sans-serif;
    letter-spacing: 0.3px;
    outline: none;
    transition:
      background-color 0.2s ease-out,
      color 0.2s ease-out;
  }
  .index :global(button.on) {
    background-color: var(--ink);
    color: #fff6df;
  }
  .index :global(button):focus-visible {
    box-shadow: inset 0 0 0 2px #fff6df;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 46px;
    font-size: 14px;
  }
  .bar :global(button) {
    flex: none;
  }
  .single .bar {
    gap: 6px;
    margin-top: 34px;
  }
  .where {
    min-width: 142px;
    text-align: center;
  }
  .single .where {
    min-width: 88px;
  }
  .grow {
    flex: 1;
  }
</style>
