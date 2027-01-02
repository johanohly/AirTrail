<script lang="ts">
  import { ArrowRight } from '@o7/icon/lucide';
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';

  import { loadSerif } from '#lib/components/recap/passport/page-images/passport-fonts.ts';
  import { PageTurnRenderer } from '#lib/components/recap/passport/page-turn/page-turn-renderer.ts';
  import { whose } from '#lib/components/recap/recap-url.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { RecapYear } from '#lib/recap/types.ts';
  import type { Preferences } from '#lib/zod/user.ts';

  import PassportBook from './PassportBook.svelte';
  import PassportCover from './PassportCover.svelte';
  import type { PassportData } from './passport-design';
  import {
    hasSky,
    layoutPassport,
    type Section,
    SECTIONS,
  } from './passport-layout';
  import { passportNavigation } from './passport-navigation.svelte';
  import { passportYear } from './passport-year';

  const {
    year: recapYear,
    distance,
    prefs,
    soFar,
  }: {
    year: RecapYear;
    distance: (km: number) => string;
    prefs: Preferences;
    soFar: boolean;
  } = $props();

  // A phone on its side is too low for a whole page, so it gets the spread in
  // the page, which scrolls.
  const breakpoint =
    '(min-width: 900px), (orientation: landscape) and (max-height: 500px)';
  const wide = new MediaQuery(breakpoint, true);

  const year = $derived(passportYear(recapYear));
  const spread = $derived(layoutPassport(year, false));
  const data = $derived.by<PassportData>(() => {
    const layout = layoutPassport(year, !wide.current);
    const names: Record<Section, string> = {
      photo: 'Photo page',
      stamps: 'Stamps',
      countries: 'Countries',
      sky: 'Sky',
    };
    const all = [
      ...layout.leaves.flatMap((l) => [l.front, l.back]),
      layout.end,
    ];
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
  const invite = $derived.by(() => {
    if (!year.stops.length) return `${whose()} flights in one place.`;
    if (year.stops.length === 1)
      return year.fresh.length
        ? 'One new stamp.'
        : 'One stamp from a familiar airport.';
    const fresh = year.fresh.length
      ? `${year.fresh.length} of them new`
      : 'all familiar';
    const ending = hasSky(year) ? ', and the sky on the way.' : '.';
    return `${year.stops.length} stamps, ${fresh}${ending}`;
  });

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

  let book = $state<PassportBook>();
  let turned = $state(0);
  let lifted = $state(false);

  let section = $state<HTMLElement>();
  let opener = $state<HTMLElement | null>(null);

  onMount(() => {
    const measure = () => {
      screen = { w: window.innerWidth, h: window.innerHeight };
    };
    measure();
    void loadSerif();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      // After the book has handed its renderer back.
      void tick().then(() => PageTurnRenderer.retire());
    };
  });

  const edition = $derived(JSON.stringify([year, prefs.distanceUnit]));
  const navigation = passportNavigation(
    {
      get year() {
        return year;
      },
      get wide() {
        return wide.current;
      },
      get edition() {
        return edition;
      },
      get turned() {
        return turned;
      },
      get section() {
        return section;
      },
      get opener() {
        return opener;
      },
      get book() {
        return book;
      },
    },
    breakpoint,
  );
  const { open, close, closeFull, updateSection } = navigation;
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
  aria-label="{whose()} {year.label} passport"
>
  {#if wide.current && page > 0}
    <div class="desk" class:shut={!isOpen} style:--w="{page}px">
      <div class="invite" class:gone={lifted} inert={lifted}>
        <h2>{whose()} {year.label} passport</h2>
        <p class="text-muted-foreground text-balance">{invite}</p>
        <Button size="lg" bind:ref={opener} onclick={open}>
          Open passport <ArrowRight size={16} />
        </Button>
      </div>
      {#key edition}
        <PassportBook
          bind:this={book}
          bind:turned
          bind:lifted
          {data}
          {recapYear}
          {prefs}
          single={false}
          width={page}
          onsection={updateSection}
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
      aria-label="Open {whose('your')} {year.label} passport"
    >
      {#if screen.w}
        <PassportCover
          label={year.label}
          soFar={data.soFar}
          width={190}
          leaves={spread.leaves.length}
        />
      {/if}
      <span class="words">
        <span class="title">{whose()} {year.label} passport</span>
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

{#if navigation.full && !wide.current}
  <div
    {@attach onTop}
    class="full bg-background"
    role="dialog"
    aria-modal="true"
    aria-label="{whose()} {year.label} passport"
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
        <PassportBook
          bind:this={book}
          {data}
          {recapYear}
          {prefs}
          single
          width={page}
          {fold}
          onsection={updateSection}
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
