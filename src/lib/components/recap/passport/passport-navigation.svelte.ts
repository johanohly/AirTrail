import { onMount, tick, untrack } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';

import { goto } from '$app/navigation';

import type PassportBook from './PassportBook.svelte';
import {
  layoutPassport,
  type Section,
  SECTIONS,
  turnedAt,
} from './passport-layout';
import type { PassportYear } from './passport-year';

type Navigation = {
  year: PassportYear;
  wide: boolean;
  edition: string;
  turned: number;
  book?: PassportBook;
  section?: HTMLElement;
  opener: HTMLElement | null;
};

export const passportNavigation = (view: Navigation, breakpoint: string) => {
  const year = $derived(view.year);
  const wide = $derived(view.wide);
  const edition = $derived(view.edition);
  const turned = $derived(view.turned);
  const book = $derived(view.book);
  const section = $derived(view.section);
  const opener = $derived(view.opener);
  let full = $state(false);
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
  const requestedSection = () => {
    const value = new URLSearchParams(location.search).get('book');
    return SECTIONS.find((s) => s === value) ?? null;
  };

  const requestedStamp = () =>
    new URLSearchParams(location.search).get('stamp');
  const openTo = (to: Section, code: string | null) => {
    const position =
      code && turnedAt(layoutPassport(year, !wide), Number(code));
    void (position ? book?.turnTo(position) : book?.openTo(to));
  };

  let opening: ReturnType<typeof setTimeout>;
  /** The closed cover says nothing about the address until the book opens. */
  let waitingForBookToOpen = true;
  const reveal = async (to: Section, code: string | null = null) => {
    clearTimeout(opening);
    waitingForBookToOpen = true;
    full = !wide;
    await tick();
    if (!section) return;
    if (wide) section.scrollIntoView({ block: 'center' });
    book?.focus();
    const delay = wide ? 350 : 260;
    opening = setTimeout(
      () => openTo(to, code),
      prefersReducedMotion.current ? 0 : delay,
    );
  };
  /** On its way back in the history, which takes a moment. */
  let waitingForBack = false;
  const exitFullscreen = async () => {
    clearTimeout(opening);
    clearTimeout(urlTimer);
    full = false;
    pushed = false;
    waitingForBack = false;
    await tick();
    opener?.focus({ preventScroll: true });
  };
  const closeFull = () => {
    if (waitingForBack) return;
    if (pushed) {
      waitingForBack = true;
      history.back();
    } else {
      void goto(address(null), { shallow: true, replace: true });
      void exitFullscreen();
    }
  };

  const open = () => {
    if (wide) {
      void book?.turnTo(1);
      book?.focus();
    } else {
      void goto(address('photo'), { shallow: true });
      pushed = true;
      void reveal('photo');
    }
  };
  const close = () => book?.turnTo(0);
  let urlTimer: ReturnType<typeof setTimeout> | undefined;
  const updateSection = (to: Section | null) => {
    if (waitingForBookToOpen && !to) return;
    waitingForBookToOpen = false;
    clearTimeout(opening);
    clearTimeout(urlTimer);
    // Browsers limit how often the address may change.
    urlTimer = setTimeout(() => {
      if (!wide && !full) return;
      if (!wide && !to) {
        closeFull();
        return;
      }
      if (requestedSection() !== to || requestedStamp())
        void goto(address(to), { shallow: true, replace: true });
    }, 250);
  };

  let previousEdition = untrack(() => edition);
  $effect(() => {
    if (edition === previousEdition) return;
    previousEdition = edition;
    clearTimeout(urlTimer);
    waitingForBookToOpen = true;
    const to = requestedSection();
    if (!to) return;
    void tick().then(() => {
      openTo(to, null);
      book?.focus();
    });
  });

  onMount(() => {
    const showAddress = () => {
      const to = requestedSection();
      if (to) {
        waitingForBookToOpen = true;
        void reveal(to, requestedStamp());
      } else if (full) void exitFullscreen();
      else if (turned) void book?.turnTo(0);
    };
    const back = () => {
      if (wide && requestedSection() && turned) return;
      if (full === !!requestedSection() && !wide) return;
      if (wide && !requestedSection() && !turned) return;
      showAddress();
    };
    const layout = matchMedia(breakpoint);
    showAddress();
    layout.addEventListener('change', showAddress);
    window.addEventListener('popstate', back);
    return () => {
      clearTimeout(opening);
      clearTimeout(urlTimer);
      layout.removeEventListener('change', showAddress);
      window.removeEventListener('popstate', back);
    };
  });
  return {
    open,
    close,
    closeFull,
    updateSection,
    get full() {
      return full;
    },
  };
};
