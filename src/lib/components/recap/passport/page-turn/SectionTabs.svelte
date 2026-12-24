<script lang="ts">
  import {
    SECTIONS,
    type Section,
    type PassportLayout,
  } from '#lib/components/recap/passport/passport-layout.ts';
  import { Button } from '#lib/components/ui/button/index.ts';

  import type { PageTurn } from './page-turn.svelte';
  import { TAB_H, TAB_IN, TAB_OUT, TABS } from './section-tabs';

  let {
    single,
    book,
    section,
    openTo,
    turn,
    tabElements = $bindable(),
    surface,
  }: {
    single: boolean;
    book: PassportLayout;
    section: Section | null;
    openTo: (section: Section) => void;
    turn: PageTurn;
    tabElements: (HTMLElement | null)[];
    surface: string;
  } = $props();
  const { tabs, tabImages, turning, position } = $derived(turn);
</script>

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
  <div class="section-tabs" role="group" aria-label="Sections">
    {#each tabs as t, i (t.section)}
      {@const past = t.leaf < position}
      <Button
        variant="ghost"
        class="tab {surface} {past ? 'past' : ''} {turning.includes(t.leaf)
          ? 'turning'
          : ''}"
        bind:ref={tabElements[i]}
        style="top:{t.top}px;--th:{TAB_H}px;--tw:{TAB_IN +
          TAB_OUT}px;--in:{TAB_IN}px"
        aria-label={TABS[t.section].label}
        aria-current={section === t.section ? 'page' : undefined}
        onclick={() => openTo(t.section)}
      >
        <span
          class="size-full"
          {@attach (node) => {
            const face = tabImages[i]?.[past ? 'back' : 'front'];
            if (face) node.replaceChildren(face);
          }}
        ></span>
      </Button>
    {/each}
  </div>
{/if}

<style>
  /* Comes out from under its own sheet, over the ones below. */
  .section-tabs :global(.tab) {
    position: absolute;
    left: calc(100% - var(--in));
    translate: var(--d, 0px) calc(var(--d, 0px) * 0.5);
    width: var(--tw);
    height: var(--th);
    border-radius: 0 9px 9px 0;
    outline: none;
  }
  .section-tabs :global(.tab.past) {
    left: auto;
    right: calc(100% - var(--in));
    translate: calc(var(--d, 0px) * -1) calc(var(--d, 0px) * 0.5);
    border-radius: 9px 0 0 9px;
  }
  .section-tabs :global(.tab.turning) {
    opacity: 0;
  }
  .section-tabs :global(.tab:focus-visible) {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--ring);
  }
  @media (hover: hover) {
    .section-tabs :global(.tab:hover),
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
</style>
