const MOST = 18;

const idle = () =>
  new Promise<void>((done) =>
    'requestIdleCallback' in globalThis
      ? requestIdleCallback(() => done(), { timeout: 120 })
      : setTimeout(done, 16),
  );

/*
 * The pages drawn so far, by key. Clearing it, for another size or when the
 * book goes away, also discards whatever was still being drawn.
 */
export class Prints {
  /** Goes up with every page, for what waits for one. */
  version = $state(0);
  failed = $state(false);
  private drawn = new Map<string, HTMLCanvasElement>();
  private asked = new Map<string, Promise<void>>();
  private round = 0;

  constructor(
    private draw: (key: string) => Promise<HTMLCanvasElement>,
    private ondrawn: (page: HTMLCanvasElement) => void = () => {},
  ) {}

  get(key: string) {
    return this.drawn.get(key) ?? null;
  }

  all() {
    return [...this.drawn.values()];
  }

  print(key: string): Promise<void> {
    const known = this.asked.get(key);
    if (known) return known;
    const job: Promise<void> = this.draw(key).then(
      (page) => {
        if (this.asked.get(key) !== job) return;
        this.drawn.set(key, page);
        this.failed = false;
        this.version += 1;
        this.ondrawn(page);
      },
      () => {
        if (this.asked.get(key) !== job) return;
        // The next time it is needed is another try.
        this.asked.delete(key);
        this.failed = true;
      },
    );
    this.asked.set(key, job);
    return job;
  }

  /*
   * Draws these when there is time, and drops the others once there are many.
   * Returns false when it was interrupted, by a newer call or a turning page.
   */
  async prepare(keys: string[], busy: () => boolean) {
    const mine = (this.round += 1);
    const interrupted = () => mine !== this.round || busy();
    for (const key of keys) {
      if (this.asked.has(key)) continue;
      if (interrupted()) return false;
      await idle();
      if (interrupted()) return false;
      await this.print(key);
    }
    if (interrupted()) return false;
    if (this.drawn.size > MOST)
      for (const key of this.drawn.keys())
        if (!keys.includes(key)) {
          this.drawn.delete(key);
          this.asked.delete(key);
        }
    return true;
  }

  clear() {
    this.round += 1;
    this.asked.clear();
    this.drawn.clear();
  }
}
