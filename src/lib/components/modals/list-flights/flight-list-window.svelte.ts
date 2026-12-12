/*
 * Renders only the part of a long flight list that is on screen. Thousands of
 * rows each carry tooltips, menus and an edit form, so mounting all of them
 * would take seconds. The list stays in normal flow between two spacers, so
 * the desktop grid keeps lining its columns up, and the page's own scroll
 * container and scrollbar keep working.
 *
 * Block heights are measured as they render and estimated until then. When a
 * block above the viewport turns out taller or shorter than its estimate, the
 * scroll position moves by the difference so the visible rows stay still.
 */

/** Extra height rendered above and below the viewport, in viewports. */
const OVERSCAN = 1;

type Sized = { key: string };

// The list scrolls inside the desktop dialog and inside a height-capped
// wrapper on phones. A scroll area between the two grows with its content and
// never scrolls, so only an ancestor with a bounded height counts.
const findScroller = (node: HTMLElement) => {
  for (let el = node.parentElement; el; el = el.parentElement) {
    const { overflowY, maxHeight } = getComputedStyle(el);
    if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
    if (maxHeight !== 'none' || el.scrollHeight > el.clientHeight + 1) {
      return el;
    }
  }
  return null;
};

/** Index of the first offset greater than `y`, minus one: the block at `y`. */
const blockAt = (offsets: Float64Array, y: number) => {
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (offsets[mid]! <= y) low = mid;
    else high = mid - 1;
  }
  return Math.min(low, Math.max(0, offsets.length - 2));
};

export class FlightListWindow<T extends Sized> {
  #blocks: () => T[];
  #estimate: (block: T) => number;
  /** Measured heights by block key, reactive through `#version`. */
  #heights: Record<string, number> = {};
  #version = $state(0);
  #nodes = new WeakMap<Element, string>();
  #observer: ResizeObserver | null = null;
  #list: HTMLElement | null = null;
  /** The rendered block that holds focus, or held it last. */
  #focused: Element | null = null;

  #scroller: HTMLElement | null = null;
  /** The visible part of the list, in list coordinates. */
  viewStart = $state(0);
  viewEnd = $state(0);

  constructor(blocks: () => T[], estimate: (block: T) => number) {
    this.#blocks = blocks;
    this.#estimate = estimate;
  }

  offsets = $derived.by(() => {
    void this.#version;
    const blocks = this.#blocks();
    const offsets = new Float64Array(blocks.length + 1);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      offsets[i + 1] =
        offsets[i]! + (this.#heights[block.key] ?? this.#estimate(block));
    }
    return offsets;
  });

  // Kept as numbers so that a scroll which doesn't move the window doesn't
  // hand the list a new range either.
  #viewport = $derived(Math.max(this.viewEnd - this.viewStart, 400));
  #start = $derived(
    blockAt(
      this.offsets,
      Math.max(0, this.viewStart - this.#viewport * OVERSCAN),
    ),
  );
  #end = $derived.by(() =>
    Math.min(
      this.#blocks().length,
      blockAt(this.offsets, this.viewEnd + this.#viewport * OVERSCAN) + 1,
    ),
  );
  range = $derived({ start: this.#start, end: this.#end });

  visible = $derived.by(() =>
    this.#blocks().slice(this.range.start, this.range.end),
  );
  padTop = $derived(this.offsets[this.range.start] ?? 0);
  padBottom = $derived(
    (this.offsets.at(-1) ?? 0) - (this.offsets[this.range.end] ?? 0),
  );

  #observe = (node: Element) => {
    this.#observer ??= new ResizeObserver(this.#onResize);
    this.#observer.observe(node);
  };

  #sync = () => {
    if (!this.#scroller || !this.#list) return;
    const view = this.#scroller.getBoundingClientRect();
    const list = this.#list.getBoundingClientRect();
    this.viewStart = view.top - list.top;
    this.viewEnd = view.bottom - list.top;
  };

  #onResize = (entries: ResizeObserverEntry[]) => {
    let shift = 0;
    let changed = false;
    const blocks = this.#blocks();
    const { start, end } = this.range;

    for (const entry of entries) {
      const key = this.#nodes.get(entry.target);
      if (key === undefined) continue;
      let i = start;
      while (i < end && blocks[i]!.key !== key) i++;
      if (i === end) continue;

      const height = entry.borderBoxSize[0]?.blockSize ?? 0;
      if (height === 0) continue;
      const previous = this.#heights[key] ?? this.#estimate(blocks[i]!);
      if (Math.abs(height - previous) < 0.5) continue;

      this.#heights[key] = height;
      changed = true;
      // Only blocks that start above the viewport push the visible rows.
      if ((this.offsets[i] ?? 0) < this.viewStart) shift += height - previous;
    }

    if (changed) this.#version += 1;
    if (shift !== 0 && this.#scroller) this.#scroller.scrollTop += shift;
    this.#sync();
  };

  #blockOf = (target: EventTarget | null) => {
    for (let el = target as Element | null; el && el !== this.#list;) {
      if (this.#nodes.has(el)) return el;
      el = el.parentElement;
    }
    return null;
  };

  #onFocusIn = (event: FocusEvent) => {
    this.#focused = this.#blockOf(event.target);
  };

  /** Svelte action for the list element, which must hold the spacers. */
  attach = (node: HTMLElement) => {
    this.#list = node;
    this.#scroller = findScroller(node);
    const scroller = this.#scroller;
    if (!scroller) return;

    this.#focused = this.#blockOf(document.activeElement);
    document.addEventListener('focusin', this.#onFocusIn, true);

    const anchor = scroller.style.overflowAnchor;
    // The browser's own scroll anchoring would fight the manual correction.
    scroller.style.overflowAnchor = 'none';
    scroller.addEventListener('scroll', this.#sync, { passive: true });
    this.#observe(scroller);
    this.#observe(node);
    this.#sync();

    return {
      destroy: () => {
        document.removeEventListener('focusin', this.#onFocusIn, true);
        scroller.removeEventListener('scroll', this.#sync);
        scroller.style.overflowAnchor = anchor;
        this.#observer?.unobserve(scroller);
        this.#observer?.unobserve(node);
        this.#list = null;
        this.#scroller = null;
        // The next list opens at the top, not where this one was left.
        this.viewStart = 0;
        this.viewEnd = 0;
      },
    };
  };

  /** Svelte action for each rendered block. */
  measure = (node: HTMLElement, key: string) => {
    this.#nodes.set(node, key);
    this.#observe(node);
    return {
      update: (next: string) => this.#nodes.set(node, next),
      destroy: () => {
        // A dialog's focus trap moves focus to its first control when the
        // element it last focused leaves the page, and scrolls that control
        // into view. Scrolling a focused row out of the window would then
        // throw the reader back to the top, so the list, which must be
        // focusable, takes focus over instead.
        if (node === this.#focused) {
          this.#focused = null;
          this.#list?.focus({ preventScroll: true });
        }
        this.#nodes.delete(node);
        this.#observer?.unobserve(node);
      },
    };
  };

  /** Scrolls so that block `index` starts `offset` pixels below the top. */
  scrollToBlock = (index: number, offset = 0) => {
    if (!this.#scroller || !this.#list) return;
    const view = this.#scroller.getBoundingClientRect();
    const list = this.#list.getBoundingClientRect();
    const listTop = list.top - view.top + this.#scroller.scrollTop;
    this.#scroller.scrollTop = Math.max(
      0,
      listTop + (this.offsets[index] ?? 0) - offset,
    );
    this.#sync();
  };

  scrollToTop = () => {
    if (this.#scroller) this.#scroller.scrollTop = 0;
  };

  /** Index of the block at `y` pixels into the list. */
  blockAt = (y: number) => blockAt(this.offsets, Math.max(0, y));
}
