const CACHE_LIMIT = 18;

const idle = () =>
  new Promise<void>((done) =>
    'requestIdleCallback' in globalThis
      ? requestIdleCallback(() => done(), { timeout: 120 })
      : setTimeout(done, 16),
  );

/*
 * When a book closes or changes size, discard in-flight renders too.
 * Only the latest request for each key may populate the cache.
 */
export class PageImageCache {
  /** Goes up with every page, for what waits for one. */
  version = $state(0);
  failed = $state(false);
  private readonly images = new Map<string, HTMLCanvasElement>();
  private readonly requests = new Map<string, Promise<void>>();
  private generation = 0;

  constructor(
    private readonly draw: (key: string) => Promise<HTMLCanvasElement>,
    private readonly onDrawn: (page: HTMLCanvasElement) => void = () => {},
  ) {}

  get(key: string) {
    return this.images.get(key) ?? null;
  }

  all() {
    return [...this.images.values()];
  }

  load(key: string): Promise<void> {
    const known = this.requests.get(key);
    if (known) return known;
    const job: Promise<void> = this.draw(key).then(
      (page) => {
        if (this.requests.get(key) !== job) return;
        this.images.set(key, page);
        this.failed = false;
        this.version += 1;
        this.onDrawn(page);
      },
      () => {
        if (this.requests.get(key) !== job) return;
        // The next time it is needed is another try.
        this.requests.delete(key);
        this.failed = true;
      },
    );
    this.requests.set(key, job);
    return job;
  }

  /*
   * Draws these when there is time, and drops the others once there are many.
   * Returns false when it was interrupted, by a newer call or a turning page.
   */
  async prepare(keys: string[], busy: () => boolean) {
    this.generation++;
    const generation = this.generation;
    const interrupted = () => generation !== this.generation || busy();
    for (const key of keys) {
      if (this.requests.has(key)) continue;
      if (interrupted()) return false;
      await idle();
      if (interrupted()) return false;
      await this.load(key);
    }
    if (interrupted()) return false;
    if (this.images.size > CACHE_LIMIT)
      for (const key of this.images.keys())
        if (!keys.includes(key)) {
          this.images.delete(key);
          this.requests.delete(key);
        }
    return true;
  }

  clear() {
    this.generation += 1;
    this.requests.clear();
    this.images.clear();
  }
}
