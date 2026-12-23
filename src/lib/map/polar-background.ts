import type { Map as MapLibreMap } from 'maplibre-gl';

type Pixel = { x: number; y: number };

// Follow a line from the camera centre to the corner furthest past this
// pole. Sample just inside the map, even if only a triangle is exposed.
export const polarSample = (
  center: Pixel,
  pole: Pixel,
  width: number,
  height: number,
) => {
  const dx = pole.x - center.x;
  const dy = pole.y - center.y;
  const x = Math.abs(dx) < 1e-6 ? 0 : dx > 0 ? width - center.x : -center.x;
  const y = Math.abs(dy) < 1e-6 ? 0 : dy > 0 ? height - center.y : -center.y;
  const distance = Math.hypot(dx, dy);
  const extent = x * dx + y * dy;
  if (extent <= distance * distance) return;
  const t = (Math.max(0, distance - 2) * distance) / extent;
  return { x: center.x + t * x, y: center.y + t * y };
};

const POLE_LATITUDES = [85.05112878, -85.05112878];

// The Ross Sea is the only water that reaches the south edge. Sampling it would
// turn the whole strip from ice to sea while panning past it.
const ROSS_SEA = { west: -165, east: -140 };

/** Degrees from this longitude to the nearest ice, 0 when already on it. */
export const offsetFromRossSea = (lng: number) => {
  // The camera can be several worlds away while panning.
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  const { west, east } = ROSS_SEA;
  if (wrapped <= west || wrapped >= east) return 0;
  return wrapped - west < east - wrapped ? west - wrapped : east - wrapped;
};

// Copying from the WebGL canvas makes the GPU finish and duplicate the whole
// frame, so an animated map must not do it every frame.
const COPY_INTERVAL_MS = 100;

// Style changes fade over 300 ms. The strips follow every frame of that, or
// they would visibly trail the map.
const STYLE_FADE_MS = 500;

export const extendPolarColors = (map: MapLibreMap) => {
  const source = map.getCanvas();
  // A two-pixel backdrop follows the map without reading pixels back to JS.
  const background = document.createElement('canvas');
  background.width = 1;
  background.height = 2;
  background.style.cssText =
    'display:none;position:absolute;pointer-events:none;image-rendering:pixelated';
  const ctx = background.getContext('2d');
  if (!ctx) return;
  source.before(background);

  let copiedEdges = '';
  let copiedAt = 0;
  let fadesUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const paint = () => {
    const { clientWidth: width, clientHeight: height } = source;
    if (!width || !height) return;
    const center = map.getCenter();
    const origin = map.project(center);
    const samples = POLE_LATITUDES.map((lat) => {
      const pole = map.project([center.lng, lat]);
      const pixel = polarSample(origin, pole, width, height);
      if (!pixel || lat > 0) return pixel;
      const beside = map.project([
        center.lng + offsetFromRossSea(center.lng),
        lat,
      ]);
      const x = pixel.x + beside.x - pole.x;
      const y = pixel.y + beside.y - pole.y;
      // Zoomed in on the inlet, only water is in view.
      return x >= 0 && x < width && y >= 0 && y < height ? { x, y } : pixel;
    });
    const edges = samples.map(Boolean).join();
    if (!samples.some(Boolean)) {
      if (copiedEdges) background.style.display = 'none';
      copiedEdges = '';
      return;
    }

    const radius = Math.ceil(Math.hypot(width, height));
    background.style.width = background.style.height = `${2 * radius}px`;
    background.style.left = `${origin.x - radius}px`;
    background.style.top = `${origin.y - radius}px`;
    background.style.transform = `rotate(${-map.getBearing()}deg)`;

    const now = performance.now();
    if (
      edges === copiedEdges &&
      now > fadesUntil &&
      now - copiedAt < COPY_INTERVAL_MS
    ) {
      // The last frame may be a skipped one, and its pixels are gone by the
      // time the timer runs, so ask for another.
      timer ??= setTimeout(() => {
        timer = undefined;
        map.triggerRepaint();
      }, COPY_INTERVAL_MS);
      return;
    }
    clearTimeout(timer);
    timer = undefined;
    copiedEdges = edges;
    copiedAt = now;

    background.style.display = 'block';
    ctx.clearRect(0, 0, 1, 2);
    for (const [row, pixel] of samples.entries()) {
      if (!pixel) continue;
      // Copy the active style's pixels while the WebGL frame is available.
      // A transparent tile leaves the usual page background visible.
      ctx.drawImage(
        source,
        Math.floor((pixel.x * source.width) / width),
        Math.floor((pixel.y * source.height) / height),
        1,
        1,
        0,
        row,
        1,
        1,
      );
    }
  };
  const followFade = () => {
    fadesUntil = performance.now() + STYLE_FADE_MS;
  };
  map.on('styledata', followFade);
  map.on('render', paint);
  map.triggerRepaint();
  return () => {
    map.off('styledata', followFade);
    map.off('render', paint);
    clearTimeout(timer);
    background.remove();
  };
};
