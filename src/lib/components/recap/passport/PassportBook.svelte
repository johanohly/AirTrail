<script lang="ts">
  import { tick, untrack } from 'svelte';

  import PassportShareDialog from '#lib/components/recap/passport/export/PassportShareDialog.svelte';
  import SectionTabs from '#lib/components/recap/passport/page-turn/SectionTabs.svelte';
  import { COVER_OVERHANG } from '#lib/components/recap/passport/page-turn/page-turn-renderer.ts';
  import { createPageTurn } from '#lib/components/recap/passport/page-turn/page-turn.svelte.ts';
  import { stampHotspots } from '#lib/components/recap/passport/pages/stamp-hotspots.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { RecapYear } from '#lib/recap/types.ts';
  import type { Preferences } from '#lib/zod/user.ts';

  import PassportControls from './PassportControls.svelte';
  import PassportPageStack from './PassportPageStack.svelte';
  import StampFlightsDialog from './StampFlightsDialog.svelte';
  import { type PassportData, PAGE_H, PAGE_W } from './passport-design';
  import {
    describe,
    pagesAt,
    describePages,
    pagesToShare,
    layoutPassport,
    type Section,
    SECTIONS,
  } from './passport-layout';
  import type { PassportAirport } from './passport-year';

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
    data: PassportData;
    log: RecapYear;
    prefs: Preferences;
    single: boolean;
    width: number;
    /** How far the fold is from the edge of the screen, on a phone. */
    fold?: number;
    turned?: number;
    lifted?: boolean;
    onsection?: (section: Section | null) => void;
    onclose?: () => void;
  } = $props();

  const year = $derived(data.year);
  // Changing the year or switching to a single page remounts the book.
  const book = untrack(() => layoutPassport(data.year, single));
  const height = $derived(Math.round((width * PAGE_H) / PAGE_W));

  let stage = $state<HTMLElement>();
  let canvasHost = $state<HTMLElement>();
  let tabElements = $state<(HTMLElement | null)[]>([]);
  const turn = createPageTurn(book, () => ({
    stage,
    canvasHost,
    single,
    width,
    height,
    fold,
    data,
    tabElements,
  }));
  tabElements = turn.tabs.map(() => null);
  const { position, under, dragging } = $derived(turn);
  const { images, gestures } = turn;
  const { pageKey, isCloth, attachPage } = images;
  const total = book.leaves.length;
  export const turnTo = turn.turnTo;
  $effect(() => {
    turned = position;
    lifted = position > 0 || (dragging && under.right > 0);
  });

  const rightKey = $derived(pageKey(under.right, 'front'));
  const leftKey = $derived(
    under.left >= 0 ? pageKey(under.left, 'back') : null,
  );

  const opened = $derived(position > 0);
  const shown = $derived(pagesAt(book, position, single));
  let selected = $state<Section>();
  const section = $derived.by(() => {
    if (selected && book.starts[selected] === position) return selected;
    if (!position) return null;
    return (
      SECTIONS.findLast(
        (section) => (book.starts[section] ?? Infinity) <= position,
      ) ?? null
    );
  });
  $effect(() => {
    onsection?.(section);
  });
  export const openTo = (to: Section) => {
    selected = to;
    return turnTo(book.starts[to] ?? 1);
  };
  export const focus = () => stage?.focus({ preventScroll: true });

  const keydown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = {
      ArrowRight: position + 1,
      ArrowLeft: position - 1,
      PageDown: position + 1,
      PageUp: position - 1,
      Home: 1,
      End: total,
    }[e.key];
    if (to === undefined || (!opened && !single && e.key !== 'ArrowRight'))
      return;
    e.preventDefault();
    void turnTo(to);
  };

  let selectedAirport = $state.raw<PassportAirport | null>(null);
  let sharing = $state(false);
  // Opening the book moves the focus to it, which only keyboards need to see.
  let keyboard = $state(false);

  const hotspots = $derived(
    under.right === position && under.left === position - 1
      ? stampHotspots(shown, width)
      : [],
  );
  // A turn can take away the control that has the focus, and the keys with it.
  let root = $state<HTMLElement>();
  $effect.pre(() => {
    void [position, hotspots];
    if (!root?.contains(document.activeElement)) return;
    void tick().then(() => {
      const now = document.activeElement;
      if (
        (position || single) &&
        (!root?.contains(now) || now?.matches(':disabled'))
      )
        focus();
    });
  });
  const pageLabel = $derived(describePages(shown, book.count));
  const previousLabel = $derived(single ? 'Previous page' : 'Previous pages');
  const shareablePages = $derived(pagesToShare(shown));

  const surface =
    'absolute p-0 rounded-none bg-transparent hover:bg-transparent transition-none';
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Arrow keys work from every control in the book.) -->
<div
  bind:this={root}
  class="book"
  class:single
  class:opened
  style:--fold="{fold}px"
  style:--w="{width}px"
  style:--h="{height}px"
  style:--over="{COVER_OVERHANG}px"
  role="group"
  aria-roledescription="book"
  aria-label="Your {year.label} passport"
  onkeydown={keydown}
>
  <div
    class="stage"
    class:dragging
    class:shut={!position}
    class:keys={keyboard}
    bind:this={stage}
    tabindex="-1"
    role="group"
    aria-label={pageLabel}
    data-book
    data-turned={position}
    data-busy={dragging ? '' : undefined}
    onpointerdown={gestures.pointerDown}
    onpointermove={gestures.pointerMove}
    onpointerup={gestures.pointerUp}
    onpointercancel={gestures.pointerUp}
    onpointerleave={gestures.leave}
    onclickcapture={gestures.click}
  >
    <PassportPageStack {single} left={under.left >= 0} edges={turn.edges} />
    <SectionTabs
      {single}
      {book}
      {section}
      {openTo}
      {turn}
      {surface}
      bind:tabElements
    />
    {#if leftKey}
      <div
        class="page left"
        class:cloth={isCloth(leftKey)}
        role="img"
        aria-label={shown.length > 1 ? describe(shown[0]!, year) : ''}
        {@attach attachPage(() => leftKey)}
      ></div>
    {/if}
    <div
      class="page right"
      class:cloth={isCloth(rightKey)}
      role="img"
      aria-label={describe(shown.at(-1)!, year)}
      {@attach attachPage(() => rightKey)}
    ></div>

    {#each hotspots as zone (zone.stop.id)}
      <Button
        variant="ghost"
        class="stamp {surface}"
        style="left:calc({single ? 0 : 50}% + {zone.x -
          zone.w / 2}px);top:{zone.y -
          (zone.h - 34 * (width / PAGE_W)) /
            2}px;width:{zone.w}px;height:{zone.h}px"
        aria-label="{zone.stop.city} {zone.stop.code}, {zone.stop.first
          ? 'new'
          : 'return visit'}. Show flights"
        onclick={() => {
          selectedAirport = zone.stop;
        }}
      ></Button>
    {/each}

    {#if opened || single}
      {#if position > 0}
        <Button
          variant="ghost"
          class="{surface} turn back"
          aria-label={position === 1 ? 'Close the passport' : previousLabel}
          tabindex="-1"
          onclick={() => turnTo(position - 1)}
        ></Button>
      {/if}
      {#if position < total}
        <Button
          variant="ghost"
          class="{surface} turn next"
          aria-label="Next page"
          tabindex="-1"
          onclick={() => turnTo(position + 1)}
        ></Button>
      {/if}
    {/if}
    <div class="page-turn-host" bind:this={canvasHost} aria-hidden="true"></div>
  </div>

  {#if opened || single}
    <PassportControls
      {single}
      {position}
      {total}
      where={pageLabel}
      {turnTo}
      {onclose}
      canShare={!!shareablePages.length}
      onshare={() => {
        sharing = true;
      }}
    />
  {/if}
  <p class="sr-only" aria-live="polite">
    {opened
      ? `${pageLabel}. ${shown.map((p) => describe(p, year)).join('. ')}`
      : ''}
  </p>
</div>

<svelte:window
  onkeydown={() => {
    keyboard = true;
  }}
  onpointerdown={() => {
    keyboard = false;
  }}
/>

{#if images.cache.failed}<p role="alert">
    Could not draw a passport page.
  </p>{/if}
<StampFlightsDialog bind:stop={selectedAirport} {data} {prefs} {log} />
<PassportShareDialog bind:open={sharing} pages={shareablePages} {data} />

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
  .page.cloth {
    top: calc(var(--over) * -1);
    width: calc(var(--w) + var(--over));
    height: calc(var(--h) + var(--over) * 2);
  }
  .page:not(.cloth):empty {
    background: #fff6df;
  }
  .page-turn-host {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    pointer-events: none;
    z-index: 5;
    max-width: none;
  }
  .single .page-turn-host {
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
</style>
