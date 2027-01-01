export type FlightCategory = 'VFR' | 'MVFR' | 'IFR' | 'LIFR';

export type CloudLayer = {
  coverage: 'SKC' | 'FEW' | 'SCT' | 'BKN' | 'OVC';
  baseFt: number;
};

export type ParsedMetar = {
  raw: string;
  observedAtIso: string;
  wind: {
    dirDeg: number | null;
    speedKt: number;
    gustKt: number | null;
    varies?: { from: number; to: number } | null;
  };
  visibilityM: number;
  cavok: boolean;
  clouds: CloudLayer[];
  verticalVisibilityFt: number | null;
  tempC: number | null;
  flightCategory: FlightCategory;
};
