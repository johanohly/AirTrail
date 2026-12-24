import type { Highlight } from '#lib/recap/highlights.ts';
import type { YearMapData } from '#lib/recap/share-data.ts';
import type { RecapYear, RecapTrip } from '#lib/recap/types.ts';

// Only the selected flights are in full colour. Earlier flights stay visible as faint lines.
export const recapScene = (
  year: RecapYear,
  geometry: YearMapData,
  highlight: Highlight | null,
  trip: RecapTrip | null,
  landed: number,
) => {
  const ids = year.legs.map((l) => l.i);
  const { fresh, named } = geometry;
  if (highlight)
    return {
      lit: highlight.legs,
      quiet: ids.filter((i) => !highlight.legs.includes(i)),
      frame: highlight.legs,
      named: highlight.places,
      dotted: fresh.filter(
        (id) => highlight.id === 'new' || highlight.places.includes(id),
      ),
    };
  if (trip) {
    const start = trip.legs[0]!.i;
    const flown = year.legs.slice(start, landed);
    const reached = year.stops
      .filter((s) => s.legs[0]!.i < landed)
      .map((s) => s.id);
    const stops = flown.flatMap((l) => (l.to ? [l.to.id] : [])).reverse();
    const from = trip.legs[0]!.from;
    return {
      lit: flown.map((l) => l.i),
      quiet: ids.slice(0, start),
      frame: trip.legs.map((l) => l.i),
      named: [...new Set([...stops, ...(from ? [from.id] : [])])],
      dotted: fresh.filter((id) => reached.includes(id)),
    };
  }
  return { lit: ids, quiet: [], frame: ids, named, dotted: fresh };
};

export type RecapScene = ReturnType<typeof recapScene>;
