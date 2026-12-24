import {
  PAGE_W,
  PAGE_H,
} from '#lib/components/recap/passport/passport-design.ts';
import type { Page } from '#lib/components/recap/passport/passport-layout.ts';

import { stampPositions, stampBox } from './stamp-layout';

export const stampHotspots = (shown: Page[], width: number) =>
  shown.flatMap((page, i) => {
    if (page.kind !== 'stamps') return [];
    const left = i === 0 && shown.length > 1;
    const unit = width / PAGE_W;
    return stampPositions(page.stops.length, stampBox(PAGE_H)).map(
      (slot, j) => ({
        stop: page.stops[j]!,
        x: slot.x * unit - (left ? width : 0),
        y: slot.y * unit,
        w: slot.w * unit,
        h: slot.h * unit,
      }),
    );
  });
