// Keys also label the mapping picker. Include the source name and both codes
// so a choice for a defunct airline does not affect an airline reusing its code.
export const getAirlineMappingKey = (source: {
  name: string | null;
  iata: string | null;
  icao: string | null;
}): string | null => {
  const name = source.name?.trim() || null;
  const iata = source.iata?.trim().toUpperCase() || '';
  const icao = source.icao?.trim().toUpperCase() || '';
  if (!iata && !icao) return name;

  const codes = `${iata}/${icao}`;
  return name ? `${name} (${codes})` : codes;
};

// An IATA code is two characters, one of which can be a digit. An ICAO code is
// three letters. Sources write a space, `*` or `-` between it and the number.
// `N512AB` is an American registration, not a flight of airline `N5`.
const AIRLINE_CODE =
  /^(?!N\d+[A-Z]{2}$)([A-Z]{3}|[A-Z][A-Z\d]|\d[A-Z])[^A-Z\d]*\d/;

/** The airline code a flight number starts with: `U2` for `U28003`. */
export const airlineCodeOf = (flightNumber: string | null): string | null =>
  AIRLINE_CODE.exec(flightNumber?.trim().toUpperCase() ?? '')?.[1] ?? null;
