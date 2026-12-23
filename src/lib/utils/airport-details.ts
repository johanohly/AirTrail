export type AirportDetails = {
  terminal: string | null;
  gate: string | null;
  runway: string | null;
};

export const airportDetailParts = ({
  terminal,
  gate,
  runway,
}: AirportDetails): string[] => {
  const parts: string[] = [];
  if (terminal) parts.push(`Terminal ${terminal}`);
  if (gate) parts.push(`Gate ${gate}`);
  if (runway) parts.push(`Runway ${runway}`);
  return parts;
};
