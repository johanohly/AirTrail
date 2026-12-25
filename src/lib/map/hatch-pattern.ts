export type RgbColor = readonly [red: number, green: number, blue: number];

/*
 * Draws one square tile of diagonal lines, each a quarter of the tile wide. A
 * line leaving one edge re-enters at the opposite one, so tiles join up.
 *
 * The pixels are ready at once because MapLibre copies a pattern's edges into
 * a wrapped border when it first loads a map tile. An image that fills in later
 * never updates that border, which leaves gaps between the tiles.
 */
export const createHatchPattern = (
  [red, green, blue]: RgbColor,
  size: number,
  pixelRatio: number,
) => {
  const width = size * pixelRatio;
  const lineWidth = width / 4;
  const data = new Uint8Array(width * width * 4);

  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      // Pixels on the same diagonal share `x + y`. The 1 is two half pixels, as
      // the distance is measured from the pixel's center.
      const offset = (x + y + 1) % width;
      const distance = Math.min(offset, width - offset) / Math.SQRT2;
      const coverage = Math.min(Math.max(lineWidth / 2 + 0.5 - distance, 0), 1);
      data.set(
        [red, green, blue, Math.round(coverage * 255)],
        (y * width + x) * 4,
      );
    }
  }

  return { width, height: width, data };
};
