/*
 * A grid sizes its `max-content` and `auto` columns to the rows it holds. The
 * windowed flight list only holds the rows near the viewport, so its outer
 * columns would shift as rows scroll in and out. This action records the
 * widest the first and last columns have been in `--first-col` and
 * `--last-col`, which the grid template uses as their minimum, so they only
 * grow while the list stays open. Pass it whatever changes when the rendered
 * rows do.
 */
export const growOnlyEdgeColumns = (node: HTMLElement, _rows: unknown) => {
  let first = 0;
  let last = 0;

  const measure = () => {
    const tracks = getComputedStyle(node)
      .gridTemplateColumns.split(' ')
      .map((track) => parseFloat(track) || 0);
    first = Math.max(first, tracks[0] ?? 0);
    last = Math.max(last, tracks.at(-1) ?? 0);
    node.style.setProperty('--first-col', `${first}px`);
    node.style.setProperty('--last-col', `${last}px`);
  };

  measure();
  // Updates arrive before the new rows are in the page, so measure after.
  return { update: () => queueMicrotask(measure) };
};
