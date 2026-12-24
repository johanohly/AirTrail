<script lang="ts">
  import { ArrowRight } from '@o7/icon/lucide';
  import { onMount, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';

  import type { Year } from '#lib/recap/data.ts';
  import { Air } from './air';
  import { passportYear } from './data';
  import type { Preferences } from '#lib/zod/user.ts';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { BookData } from './art';
  import Book from './Book.svelte';
  import Closed from './Closed.svelte';
  import { hasSky, planBook, type Section, SECTIONS, turnedAt } from './plan';
  import { loadSerif } from './serif';

  import { goto } from '$app/navigation';
  import { Button } from '#lib/components/ui/button/index.ts';

  const {
    year: log,
    distance,
    prefs,
    soFar,
  }: {
    year: Year;
    distance: (km: number) => string;
    prefs: Preferences;
    soFar: boolean;
  } = $props();

  // A phone on its side is too low for a whole page, so it gets the spread in
  // the page, which scrolls.
  const breakpoint =
    '(min-width: 900px), (orientation: landscape) and (max-height: 500px)';
  const wide = new MediaQuery(breakpoint, true);

  const year = $derived(passportYear(log));
  const spread = $derived(planBook(year, false));
  const data = $derived.by<BookData>(() => {
    const plan = planBook(year, !wide.current);
    const names: Record<Section, string> = {
      photo: 'Photo page',
      stamps: 'Stamps',
      countries: 'Countries',
      sky: 'Sky',
    };
    const all = [...plan.leaves.flatMap((l) => [l.front, l.back]), plan.end];
    return {
      year,
      distance,
      distanceUnit: prefs.distanceUnit,
      soFar,
      contents: SECTIONS.flatMap((s) => {
        const first = all.find((p) => p.section === s && p.no);
        return first ? [{ title: names[s], no: first.no! }] : [];
      }),
    };
  });
  const invite = $derived(
    !year.stops.length
      ? 'Your flights in one place.'
      : year.stops.length === 1
        ? year.fresh.length
          ? 'One new stamp.'
          : 'One stamp from a familiar airport.'
        : [
            `${year.stops.length} stamps`,
            year.fresh.length
              ? `${year.fresh.length} of them new`
              : 'all familiar',
          ].join(', ') + (hasSky(year) ? ', and the sky on the way.' : '.'),
  );

  const TURNED = 22;
  const EDGE = 16;

  let area = $state(0);
  let screen = $state({ w: 0, h: 0 });
  // Two pages, their tabs and a little air.
  const page = $derived(
    wide.current
      ? Math.floor(Math.min(430, (area - 108) / 2))
      : Math.floor(
          Math.min(
            screen.w - TURNED - EDGE,
            ((screen.h - 218) * 540) / 705,
            440,
          ),
        ),
  );
  // Whole pixels, so a page is as sharp in the air as it is lying down.
  const fold = $derived(Math.max(TURNED, Math.floor((screen.w - page) / 2)));

  let book = $state<Book>();
  let turned = $state(0);
  let lifted = $state(false);
  let full = $state(false);

  let section = $state<HTMLElement>();
  let opener = $state<HTMLElement | null>(null);
  /** Whether closing goes back in the browser's history. */
  let pushed = false;

  const address = (to: Section | null) => {
    const url = new URL(location.href);
    url.searchParams.delete('stamp');
    if (to) {
      url.searchParams.set('year', String(year.label));
      url.searchParams.set('book', to);
    } else url.searchParams.delete('book');
    return url;
  };
  const asked = () => {
    const value = new URLSearchParams(location.search).get('book');
    return SECTIONS.find((s) => s === value) ?? null;
  };

  const askedStamp = () => new URLSearchParams(location.search).get('stamp');
  const openTo = (to: Section, code: string | null) => {
    const at = code && turnedAt(planBook(year, !wide.current), Number(code));
    void (at ? book?.go(at) : book?.openTo(to));
  };

  let opening: ReturnType<typeof setTimeout>;
  const reveal = async (to: Section, code: string | null = null) => {
    clearTimeout(opening);
    initial = true;
    full = !wide.current;
    await tick();
    if (!section) return;
    if (wide.current) section.scrollIntoView({ block: 'center' });
    book?.focus();
    opening = setTimeout(
      () => openTo(to, code),
      prefersReducedMotion.current ? 0 : wide.current ? 350 : 260,
    );
  };
  /** On its way back in the history, which takes a moment. */
  let leaving = false;
  const shut = async () => {
    clearTimeout(opening);
    clearTimeout(settling);
    full = false;
    pushed = false;
    leaving = false;
    await tick();
    opener?.focus({ preventScroll: true });
  };
  const closeFull = () => {
    if (leaving) return;
    if (pushed) {
      leaving = true;
      history.back();
    } else {
      void goto(address(null), { shallow: true, replace: true });
      void shut();
    }
  };

  const open = () => {
    if (wide.current) {
      void book?.go(1);
      book?.focus();
    } else {
      void goto(address('photo'), { shallow: true });
      pushed = true;
      void reveal('photo');
    }
  };
  const close = () => book?.go(0);
  // However the book was closed, the focus goes back to what opens it.
  let wasOpen = false;
  $effect(() => {
    if (!wide.current) return;
    const closed = wasOpen && !turned;
    wasOpen = turned > 0;
    if (!closed) return;
    void tick().then(() => {
      const now = document.activeElement;
      if (now === document.body || section?.contains(now))
        opener?.focus({ preventScroll: true });
    });
  });

  let settling: ReturnType<typeof setTimeout> | undefined;
  let initial = true;
  const mark = (to: Section | null) => {
    if (initial && !to) return;
    initial = false;
    clearTimeout(opening);
    clearTimeout(settling);
    // Browsers limit how often the address may change.
    settling = setTimeout(() => {
      if (!wide.current && !full) return;
      if (!wide.current && !to) {
        closeFull();
        return;
      }
      if (asked() !== to || askedStamp())
        void goto(address(to), { shallow: true, replace: true });
    }, 250);
  };

  // Other flights or another unit make another book, open where this one was.
  const edition = $derived(JSON.stringify([year, prefs.distanceUnit]));
  let bound = untrack(() => edition);
  $effect(() => {
    if (edition === bound) return;
    bound = edition;
    clearTimeout(settling);
    initial = true;
    const to = asked();
    if (!to) return;
    void tick().then(() => {
      openTo(to, null);
      book?.focus();
    });
  });

  onMount(() => {
    const measure = () =>
      (screen = { w: window.innerWidth, h: window.innerHeight });
    measure();
    void loadSerif();
    const showAddress = () => {
      const to = asked();
      if (to) {
        initial = true;
        void reveal(to, askedStamp());
      } else if (full) void shut();
      else if (turned) void book?.go(0);
    };
    const back = () => {
      if (wide.current && asked() && turned) return;
      if (full === !!asked() && !wide.current) return;
      if (wide.current && !asked() && !turned) return;
      showAddress();
    };
    const layout = matchMedia(breakpoint);
    showAddress();
    layout.addEventListener('change', showAddress);
    window.addEventListener('popstate', back);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(opening);
      clearTimeout(settling);
      layout.removeEventListener('change', showAddress);
      window.removeEventListener('popstate', back);
      window.removeEventListener('resize', measure);
      // After the book has handed its renderer back.
      void tick().then(() => Air.retire());
    };
  });

  const onTop = (node: HTMLElement) => {
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    document.body.append(node);
    const behind = [...document.body.children].filter(
      (c): c is HTMLElement => c !== node && c instanceof HTMLElement,
    );
    const app = behind.find((c) => c.contains(section ?? null));
    const wasInert = app?.inert ?? false;
    if (app) app.inert = true;
    return () => {
      root.style.overflow = overflow;
      if (app) app.inert = wasInert;
      node.remove();
    };
  };
  const isOpen = $derived(wide.current && turned > 0);
</script>

<section
  bind:this={section}
  bind:clientWidth={area}
  class="wrap"
  class:wide={wide.current}
  aria-label="Your {year.label} passport"
>
  {#if wide.current && page > 0}
    <div class="desk" class:shut={!isOpen} style:--w="{page}px">
      <div class="invite" class:gone={lifted} inert={lifted}>
        <h2>Your {year.label} passport</h2>
        <p class="text-muted-foreground text-balance">{invite}</p>
        <Button size="lg" bind:ref={opener} onclick={open}>
          Open passport <ArrowRight size={16} />
        </Button>
      </div>
      {#key edition}
        <Book
          bind:this={book}
          bind:turned
          bind:lifted
          {data}
          {log}
          {prefs}
          single={false}
          width={page}
          onsection={mark}
          onclose={close}
        />
      {/key}
    </div>
  {:else if !wide.current}
    <Button
      variant="ghost"
      class="closed h-auto text-base font-normal whitespace-normal hover:bg-transparent"
      bind:ref={opener}
      onclick={open}
      aria-label="Open your {year.label} passport"
    >
      {#if screen.w}
        <Closed
          label={year.label}
          soFar={data.soFar}
          width={190}
          leaves={spread.leaves.length}
        />
      {/if}
      <span class="words">
        <span class="title">Your {year.label} passport</span>
        <span class="text-muted-foreground text-balance">{invite}</span>
        <span
          class="text-primary mt-1 flex items-center gap-1.5 text-sm font-medium"
        >
          Open passport <ArrowRight size={16} />
        </span>
      </span>
    </Button>
  {/if}
</section>

{#if full && !wide.current}
  <div
    {@attach onTop}
    class="full bg-background"
    role="dialog"
    aria-modal="true"
    aria-label="Your {year.label} passport"
    tabindex="-1"
    onkeydown={(e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        closeFull();
      }
    }}
  >
    <div class="held" style:margin-left="{fold}px">
      {#key edition}
        <Book
          bind:this={book}
          {data}
          {log}
          {prefs}
          single
          width={page}
          {fold}
          onsection={mark}
          onclose={closeFull}
        />
      {/key}
    </div>
  </div>
{/if}

<svelte:window
  onkeydown={(e) => {
    if (
      e.key === 'Escape' &&
      isOpen &&
      !e.defaultPrevented &&
      section?.contains(document.activeElement)
    ) {
      e.preventDefault();
      void close();
    }
  }}
/>

<style>
  .wrap.wide {
    padding: 44px 0 72px;
  }
  .desk {
    position: relative;
    /* The book, and its buttons once it is open. */
    min-height: calc(var(--w) * 1.3056 + 84px);
    transition: translate 0.7s cubic-bezier(0.5, 0, 0.2, 1);
  }
  /* Closed, the book is half as wide and shares the middle with its words. */
  .desk.shut {
    translate: -36px 0;
  }
  .invite {
    position: absolute;
    z-index: 1;
    top: calc(var(--w) * 0.65);
    right: calc(50% + 64px);
    width: min(300px, 50% - 100px);
    translate: 0 -50%;
    display: grid;
    justify-items: start;
    gap: 10px;
    transition: opacity 0.2s ease-out;
  }
  .invite.gone {
    opacity: 0;
  }
  .invite :global(button) {
    margin-top: 8px;
  }
  h2,
  .title {
    font-size: 30px;
    line-height: 1.12;
    font-weight: 700;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }
  .wrap :global(.closed) {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 34px;
    width: 100%;
    padding: 34px 16px 28px;
    border-radius: 16px;
    outline: none;
    text-align: center;
  }
  .wrap :global(.closed):focus-visible {
    box-shadow: 0 0 0 2px var(--ring);
  }
  .words {
    display: grid;
    justify-items: center;
    gap: 6px;
  }
  .title {
    font-size: 24px;
  }
  .full {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: grid;
    align-content: center;
    justify-content: start;
    overflow: clip;
    padding-top: 40px;
    outline: none;
    animation: rise 0.24s cubic-bezier(0.23, 1, 0.32, 1);
  }
  @keyframes rise {
    from {
      opacity: 0;
      scale: 0.94;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .full {
      animation: none;
    }
    .desk,
    .invite {
      transition: none;
    }
  }
</style>
