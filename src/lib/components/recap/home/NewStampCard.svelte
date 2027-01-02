<script lang="ts">
  import { ArrowRight } from '@o7/icon/lucide';
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';

  import { fly } from '#lib/components/recap/fly-transition.ts';
  import { loadSerif } from '#lib/components/recap/passport/page-images/passport-fonts.ts';
  import CaptionedStamp from '#lib/components/recap/passport/pages/CaptionedStamp.svelte';
  import StampsPage from '#lib/components/recap/passport/pages/StampsPage.svelte';
  import {
    stampBox,
    stampPositions,
  } from '#lib/components/recap/passport/pages/stamp-layout.ts';
  import {
    type PassportData,
    PAGE_H,
    PAGE_W,
  } from '#lib/components/recap/passport/passport-design.ts';
  import { getPreferences } from '#lib/utils/preferences/index.ts';
  import { page } from '$app/state';

  import HandStamp from './HandStamp.svelte';
  import type { NewStampNotice, StampPage } from './stamp-notice';
  import {
    onStampCardExit,
    dismissStampCard,
    onStampCardEnter,
    openStamp,
    stampLink,
    newStamp,
  } from './save-confirmation.svelte';

  onMount(() => void loadSerif());

  const notice = $derived(newStamp.notice);
  const still = $derived(prefersReducedMotion.current);
  /** When the page has settled, and between two stamps. */
  const FIRST = 520;
  const NEXT = 940;
  const STAY = 5200;

  const pageData = (card: NewStampNotice): PassportData => ({
    year: card.year,
    distance: () => '',
    distanceUnit: getPreferences(page.data.user).distanceUnit,
    contents: [],
  });
  const positionsFor = (stampPage: StampPage) =>
    stampPositions(stampPage.stops.length, stampBox(PAGE_H));
  /** In which order a stamp is pressed. Many come up almost together. */
  const delay = (card: NewStampNotice, id: number) => {
    const all = card.pages.flatMap((stampPage) => stampPage.fresh);
    return card.kind === 'press'
      ? FIRST + all.indexOf(id) * NEXT
      : FIRST + all.indexOf(id) * 70;
  };

  // It leaves by itself, but not from under someone's pointer or focus. The
  // next flight takes over the screen at once.
  let hovered = $state(false);
  let focused = $state(false);
  $effect(() => {
    if (!notice || hovered || focused || newStamp.importFocused) return;
    const extra =
      notice.kind === 'press'
        ? (notice.pages.flatMap((stampPage) => stampPage.fresh).length - 1) *
          NEXT
        : 0;
    const timer = setTimeout(dismissStampCard, STAY + extra);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    if (!notice) {
      hovered = false;
      focused = false;
    }
  });
</script>

{#key notice}
  {#if notice}
    {@const card = notice}
    <div
      class="notice"
      class:still
      data-stamp-moment
      in:fly|global
      out:fly|global={{ out: true }}
      onintroend={onStampCardEnter}
      onoutroend={() => onStampCardExit(card)}
      onpointermove={() => {
        hovered = true;
      }}
      onpointerleave={() => {
        hovered = false;
      }}
      onfocusin={() => {
        focused = true;
      }}
      onfocusout={() => {
        focused = false;
      }}
      role="group"
      aria-label={card.title}
    >
      <div class="pages" class:pair={card.pages.length > 1} aria-hidden="true">
        {#each card.pages as stampPage (stampPage.no)}
          {@const positions = positionsFor(stampPage)}
          <div class="sheet">
            <div
              class="page"
              style:animation-delay={stampPage.fresh
                .map((c) => `${delay(card, c) + 330}ms`)
                .slice(0, card.kind === 'press' ? 2 : 1)
                .join()}
              style:animation-name={still || card.kind === 'count'
                ? 'none'
                : stampPage.fresh.map((_, n) => `jolt-${n}`).join()}
            >
              <StampsPage
                data={pageData(card)}
                stops={stampPage.stops}
                h={PAGE_H}
                no={stampPage.no}
                left={stampPage.no % 2 === 0}
                without={stampPage.fresh}
              />
              {#each stampPage.stops as stop, i (stop.id)}
                {#if stampPage.fresh.includes(stop.id)}
                  <svg
                    class="ink"
                    class:quick={card.kind === 'count'}
                    viewBox="0 0 {PAGE_W} {PAGE_H}"
                    text-anchor="middle"
                    style:--t="{delay(card, stop.id)}ms"
                    style:transform-origin="{(positions[i]!.x / PAGE_W) * 100}% {(positions[
                      i
                    ]!.y /
                      PAGE_H) *
                      100}%"
                  >
                    <CaptionedStamp
                      {stop}
                      index={i}
                      year={card.year.label}
                      position={positions[i]!}
                    />
                  </svg>
                {/if}
              {/each}
            </div>
            {#if card.kind === 'press' && !still}
              {#each stampPage.stops as stop, i (stop.id)}
                {#if stampPage.fresh.includes(stop.id)}
                  {@const s = positions[i]!}
                  <div
                    class="tool"
                    style:--t="{delay(card, stop.id)}ms"
                    style:left="{(s.x / PAGE_W) * 100}%"
                    style:top="{(s.y / PAGE_H) * 100}%"
                    style:width="{((240 * s.scale) / PAGE_W) * 100}%"
                  >
                    <span class="shade"></span>
                    <span class="hand"><HandStamp index={i} /></span>
                  </div>
                {/if}
              {/each}
            {/if}
          </div>
        {/each}
      </div>
      <div
        class="words bg-background/95 dark:bg-dark-2/95 rounded-xl px-3.5 py-2.5 shadow-lg ring-1 ring-black/8 dark:ring-white/12"
      >
        <p class="text-sm leading-tight font-semibold text-pretty">
          {card.title}
        </p>
        <a
          href={stampLink(card)}
          onclick={openStamp}
          class="text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-1 inline-flex items-center gap-1 rounded-sm text-xs focus-visible:ring-2 focus-visible:outline-hidden"
        >
          {card.note}
          <ArrowRight size={13} />
        </a>
      </div>
    </div>
  {/if}
{/key}

<style>
  .notice {
    position: fixed;
    /* Over an import that is still open, and never in the way of a press. */
    z-index: 1300;
    right: 30px;
    bottom: 34px;
    display: grid;
    justify-items: center;
    pointer-events: none;
    transition: bottom 0.25s ease-out;
  }
  /* Other messages come up in the same corner. */
  :global(body:has([data-sonner-toast])) .notice {
    bottom: 104px;
  }
  .pages {
    display: flex;
    rotate: 3deg;
  }
  .sheet {
    position: relative;
    width: 236px;
  }
  .page {
    position: relative;
    overflow: hidden;
    border-radius: 7px;
    background: #fff6df;
    box-shadow:
      0 0 0 0.5px #8f7a4a88,
      2px 2px 0 -0.5px #f1e4c2,
      0 14px 34px -8px rgb(0 0 0 / 0.42),
      0 3px 8px rgb(0 0 0 / 0.16);
    animation-duration: 0.34s;
    animation-timing-function: cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .pair .sheet {
    width: 196px;
  }
  .page :global(svg) {
    display: block;
    width: 100%;
  }
  .page > .ink {
    position: absolute;
    inset: 0;
  }
  .words {
    position: relative;
    z-index: 2;
    max-width: 270px;
    margin-top: -26px;
    text-align: center;
    pointer-events: auto;
  }

  /* The tool hides its print until it lifts, and the ink dries after. */
  .ink {
    animation: ink 0.9s ease-out calc(var(--t) + 330ms) backwards;
  }
  .ink :global(.city) {
    animation: appear 0.35s ease-out calc(var(--t) + 720ms) backwards;
  }
  .tool {
    position: absolute;
    translate: -50% -50%;
    z-index: 1;
  }
  .hand,
  .shade {
    display: block;
    animation: 0.98s linear var(--t) both;
  }
  .hand {
    position: relative;
    animation-name: press;
  }
  .shade {
    position: absolute;
    inset: 8% 5%;
    border-radius: 40%;
    background: rgb(40 24 6 / 0.5);
    animation-name: shade;
  }
  @keyframes press {
    0% {
      opacity: 0;
      transform: translate(290px, -56px) scale(1.5) rotate(20deg);
      animation-timing-function: cubic-bezier(0.55, 0, 0.9, 0.5);
    }
    10% {
      opacity: 1;
    }
    34% {
      transform: none;
      animation-timing-function: ease-out;
    }
    40% {
      transform: scale(0.965);
      animation-timing-function: ease-in-out;
    }
    54% {
      opacity: 1;
      transform: none;
      animation-timing-function: cubic-bezier(0.4, 0, 0.5, 1);
    }
    86% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(290px, -64px) scale(1.5) rotate(16deg);
    }
  }
  @keyframes shade {
    0% {
      opacity: 0;
      transform: translate(310px, 26px) scale(1.4);
      filter: blur(16px);
      animation-timing-function: cubic-bezier(0.55, 0, 0.9, 0.5);
    }
    34%,
    54% {
      opacity: 1;
      transform: translate(2%, 5%);
      filter: blur(3px);
      animation-timing-function: cubic-bezier(0.4, 0, 0.5, 1);
    }
    100% {
      opacity: 0;
      transform: translate(310px, 26px) scale(1.4);
      filter: blur(16px);
    }
  }
  @keyframes ink {
    0% {
      opacity: 0;
    }
    1% {
      opacity: 1;
      filter: brightness(0.62) saturate(1.5);
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  /* Two names, since a page can be pressed twice. */
  @keyframes -global-jolt-0 {
    30% {
      transform: translateY(4px) scale(0.982) rotate(-0.7deg);
    }
  }
  @keyframes -global-jolt-1 {
    30% {
      transform: translateY(4px) scale(0.982) rotate(0.7deg);
    }
  }

  .ink.quick {
    animation: quick 0.34s cubic-bezier(0.2, 1.2, 0.4, 1) var(--t) backwards;
  }
  .ink.quick :global(.city) {
    animation: none;
  }
  @keyframes quick {
    from {
      opacity: 0;
      scale: 1.25;
    }
  }
  .notice.still {
    transition: none;
  }
  .still .ink,
  .still .ink :global(.city) {
    animation: none;
  }

  /* Above the dock, which stays free for the next flight. */
  @media (max-width: 767px) {
    .notice {
      right: 16px;
      bottom: 100px;
    }
    .sheet {
      width: 178px;
    }
    .pair .sheet {
      width: 140px;
    }
    .words {
      max-width: 218px;
      margin-top: -14px;
      padding: 8px 12px;
    }
  }
</style>
