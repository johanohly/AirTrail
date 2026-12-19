import type {
  FlightListBlock,
  FlightListYearSummary,
} from './flight-list-groups';
import type { FlightListWindow } from './flight-list-window.svelte';

export type YearMark = FlightListYearSummary & {
  /** Offset of the year's first block in the list. */
  top: number;
  inView: boolean;
};

type FlightList<T> = {
  blocks: FlightListBlock<T>[];
  years: FlightListYearSummary[];
};

/** Where the reader is in the list, year by year, for the year navigation. */
export class FlightListYears<T> {
  #list: () => FlightList<T>;
  #window: FlightListWindow<FlightListBlock<T>>;
  #inset: () => number;

  /** `inset` is how much of the top of the list something pinned covers. */
  constructor(
    list: () => FlightList<T>,
    listWindow: FlightListWindow<FlightListBlock<T>>,
    inset: () => number = () => 0,
  ) {
    this.#list = list;
    this.#window = listWindow;
    this.#inset = inset;
  }

  marks = $derived.by((): YearMark[] => {
    const { years, blocks } = this.#list();
    const { offsets, viewStart, viewEnd } = this.#window;
    // A year that is wholly under something pinned isn't on screen.
    const visibleStart = viewStart + this.#inset();
    return years.map((summary, i) => {
      const top = offsets[summary.firstBlock] ?? 0;
      const bottom = offsets[years[i + 1]?.firstBlock ?? blocks.length] ?? top;
      return {
        ...summary,
        top,
        inView: bottom > visibleStart && top < viewEnd,
      };
    });
  });

  /** The year at the top of the viewport, below anything pinned there. */
  current = $derived.by(() => {
    const top = this.#window.viewStart + this.#inset() + 1;
    return this.#list().blocks[this.#window.blockAt(top)]?.year;
  });

  // Year navigation only earns its place once the list runs well past a
  // screen, and has more than one year to move between.
  show = $derived.by(() => {
    const { viewStart, viewEnd, offsets } = this.#window;
    return (
      this.#list().years.length > 1 &&
      (offsets.at(-1) ?? 0) > 2 * (viewEnd - viewStart)
    );
  });

  jump = (year: number) => {
    const summary = this.#list().years.find(
      (candidate) => candidate.year === year,
    );
    if (summary) {
      this.#window.scrollToBlock(summary.firstBlock, this.#inset());
    }
  };
}
