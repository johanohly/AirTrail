import { codeForAirport } from '#lib/stats/aggregations.ts';
import { toTitleCase, type FlightData } from '#lib/utils/index.ts';

export type AirportUsageField =
  'airport' | 'airline' | 'aircraft' | 'runway' | 'terminal' | 'gate';

/**
 * One departure from, or arrival at, an airport. Its `airport` is the one at
 * the other end of the flight.
 */
export type AirportVisit = {
  flight: FlightData;
  direction: 'departure' | 'arrival';
} & Record<AirportUsageField, string | null>;

export type AirportUsageEntry = {
  key: string;
  label: string;
  /** The gate's terminal, since two terminals can share a gate number. */
  terminal: string | null;
  visits: AirportVisit[];
};

const collapse = (value: string | null | undefined) =>
  value?.trim().replace(/\s+/g, ' ').toUpperCase() ?? '';

/** A runway in canonical form: "RWY 9L" and "9l" are both "09L". */
export const normalizeRunway = (
  value: string | null | undefined,
): string | null => {
  const runway = collapse(value).replace(/^(?:RUNWAY|RWY)\s*/, '');
  const match = runway.match(/^(\d{1,2})\s?([LCR]?)$/);
  return match ? match[1]!.padStart(2, '0') + match[2] : runway || null;
};

/** A terminal in canonical form: "Terminal 1", "T1" and "1" are all "1". */
export const normalizeTerminal = (
  value: string | null | undefined,
): string | null => {
  const terminal = (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^TERMINAL(?:\s+|(?=\d))/i, '')
    .replace(/^T\s?(?=\d)/i, '');
  if (!/^[A-Z ]{4,}$/i.test(terminal)) return terminal.toUpperCase() || null;
  // A name like "Main" reads better than "MAIN", but codes stay as they are.
  // Mixed case is deliberate, as in "McNamara".
  return /[a-z]/.test(terminal) && /[A-Z]/.test(terminal)
    ? terminal
    : toTitleCase(terminal);
};

/** A gate in canonical form: "Gate B 22" and "b22" are both "B22". */
export const normalizeGate = (
  value: string | null | undefined,
): string | null => {
  const gate = collapse(value).replace(/^GATE(?:\s+|(?=\d))/, '');
  return /^[A-Z]{0,2} ?\d+ ?[A-Z]?$/.test(gate)
    ? gate.replaceAll(' ', '')
    : gate || null;
};

/** Every departure from and arrival at the airport with this code. */
export const airportVisits = (
  flights: FlightData[],
  code: string,
): AirportVisit[] =>
  flights.flatMap((flight) => {
    const visits: AirportVisit[] = [];
    const airline = flight.airline?.name ?? null;
    const aircraft = flight.aircraft?.name ?? null;
    if (codeForAirport(flight.from) === code) {
      visits.push({
        flight,
        direction: 'departure',
        airport: codeForAirport(flight.to),
        airline,
        aircraft,
        runway: normalizeRunway(flight.departureRunway),
        terminal: normalizeTerminal(flight.departureTerminal),
        gate: normalizeGate(flight.departureGate),
      });
    }
    if (codeForAirport(flight.to) === code) {
      visits.push({
        flight,
        direction: 'arrival',
        airport: codeForAirport(flight.from),
        airline,
        aircraft,
        runway: normalizeRunway(flight.arrivalRunway),
        terminal: normalizeTerminal(flight.arrivalTerminal),
        gate: normalizeGate(flight.arrivalGate),
      });
    }
    return visits;
  });

/**
 * A gate saved without its terminal belongs to the only terminal that gate was
 * saved with elsewhere. With several of them, there is no telling which.
 */
const terminalOfGate = (
  visits: AirportVisit[],
  { gate, terminal }: AirportVisit,
) => {
  if (terminal) return terminal;
  const known = visits
    .filter((visit) => visit.gate === gate)
    .map((visit) => visit.terminal)
    .filter((name) => name !== null);
  return new Set(known.map((name) => name.toUpperCase())).size === 1
    ? known[0]!
    : null;
};

/** The visits grouped by one field, most used first. */
export const airportUsage = (
  visits: AirportVisit[],
  field: AirportUsageField,
): { entries: AirportUsageEntry[]; missing: AirportVisit[] } => {
  const entries = new Map<string, AirportUsageEntry>();
  const missing: AirportVisit[] = [];

  for (const visit of visits) {
    const label = visit[field];
    if (!label) {
      missing.push(visit);
      continue;
    }
    const terminal = field === 'gate' ? terminalOfGate(visits, visit) : null;
    const key = JSON.stringify([label, terminal]).toUpperCase();
    const entry = entries.get(key);
    if (entry) entry.visits.push(visit);
    else entries.set(key, { key, label, terminal, visits: [visit] });
  }

  return {
    entries: [...entries.values()].sort(
      (a, b) =>
        b.visits.length - a.visits.length ||
        a.label.localeCompare(b.label, 'en', { numeric: true }) ||
        (a.terminal ?? '').localeCompare(b.terminal ?? '', 'en', {
          numeric: true,
        }),
    ),
    missing,
  };
};

/** The flights behind some visits, once each. */
export const flightsOf = (visits: AirportVisit[]) => [
  ...new Set(visits.map((visit) => visit.flight)),
];
