import {
  LngLat,
  MercatorCoordinate,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';

import { bindPortraitLimits, constrainPortraitView } from './portrait-limits';

const phone = { width: 390, height: 844, usableHeight: 678, maxZoom: 22 };

const worldSize = (zoom: number) => 512 * 2 ** zoom;
const mercatorY = (center: LngLat) => MercatorCoordinate.fromLngLat(center).y;

describe('constrainPortraitView', () => {
  it('zooms out until one world fits across the screen', () => {
    const { zoom } = constrainPortraitView(phone, new LngLat(0, 0), -2);
    expect(worldSize(zoom)).toBeCloseTo(390);
  });

  it("keeps MapLibre's limit where it already fits the world", () => {
    const tablet = { ...phone, width: 1000, height: 1050, usableHeight: 884 };
    const { zoom } = constrainPortraitView(tablet, new LngLat(0, 0), -2);
    expect(worldSize(zoom)).toBeCloseTo(884);

    const covered = { ...tablet, usableHeight: 300 };
    expect(constrainPortraitView(covered, new LngLat(0, 0), -2).zoom).toBe(0);
  });

  it('stops at the highest zoom', () => {
    const view = { ...phone, maxZoom: 5 };
    expect(constrainPortraitView(view, new LngLat(0, 0), 9).zoom).toBe(5);
  });

  it('keeps the poles out of view when zoomed in', () => {
    const { center } = constrainPortraitView(phone, new LngLat(200, 80), 1);
    expect(center.lng).toBe(200);
    expect(mercatorY(center) * 1024).toBeCloseTo(339);
  });

  it('keeps a world shorter than the map inside it', () => {
    const view = { ...phone, height: 600, usableHeight: 600 };
    const { center } = constrainPortraitView(view, new LngLat(10, 85), -2);
    expect(mercatorY(center) * 390).toBeCloseTo(90);
  });

  it('keeps the center on the world', () => {
    const { center } = constrainPortraitView(phone, new LngLat(10, 89), -2);
    expect(mercatorY(center)).toBeCloseTo(0);
  });

  it('leaves other views alone', () => {
    const center = new LngLat(-122.4, 37.6);
    expect(constrainPortraitView(phone, center, 6)).toEqual({
      center,
      zoom: 6,
    });
  });

  it('never moves the center when the details pane opens', () => {
    for (const zoom of [-2, 0, 0.4, 0.6, 1, 3]) {
      for (const lat of [-85, -60, 0, 60, 85]) {
        const before = constrainPortraitView(phone, new LngLat(0, lat), zoom);
        const after = constrainPortraitView(
          { ...phone, usableHeight: 340 },
          before.center,
          before.zoom,
        );
        expect(after.center.lat).toBeCloseTo(before.center.lat);
        expect(after.zoom).toBe(before.zoom);
      }
    }
  });
});

describe('bindPortraitLimits', () => {
  it("keeps MapLibre's own limits unless the map is higher than wide", () => {
    const container = { clientWidth: 1440, clientHeight: 900 };
    const handlers = new Map<string, () => void>();
    const map = {
      getContainer: () => container,
      getPadding: () => ({ top: 60, bottom: 106 }),
      getMaxZoom: () => 22,
      setTransformConstrain: vi.fn(),
      setMinZoom: vi.fn(),
      on: (event: string, handler: () => void) => handlers.set(event, handler),
      off: (event: string) => handlers.delete(event),
    };
    const unbind = bindPortraitLimits(map as unknown as MapLibreMap);
    expect(map.setTransformConstrain).toHaveBeenLastCalledWith(null);
    expect(map.setMinZoom).toHaveBeenLastCalledWith(0);

    Object.assign(container, { clientWidth: 390, clientHeight: 844 });
    handlers.get('resize')?.();
    const constrain = map.setTransformConstrain.mock.lastCall?.[0];
    const center = new LngLat(200, 80);
    expect(constrain(center, 1)).toEqual(
      constrainPortraitView(phone, center, 1),
    );
    expect(map.setMinZoom).toHaveBeenLastCalledWith(null);

    unbind();
    expect(map.setTransformConstrain).toHaveBeenLastCalledWith(null);
    expect(map.setMinZoom).toHaveBeenLastCalledWith(0);
    expect(handlers.size).toBe(0);
  });
});
