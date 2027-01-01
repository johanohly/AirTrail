import type { MergedFlights } from '#lib/import/review/merge-results.ts';

/** `CPH`, or what the file calls an airport that AirTrail doesn't know. */
export const codeOf = (
  { flights, flightCodes }: MergedFlights,
  index: number,
  side: 'from' | 'to',
): string => {
  const airport = flights[index]![side];
  return (
    airport?.iata || airport?.icao || flightCodes[index]?.[side] || 'unknown'
  );
};
