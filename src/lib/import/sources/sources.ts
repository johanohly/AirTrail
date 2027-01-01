type SourceKind = 'app' | 'spreadsheet' | 'backup';

/** What AirTrail can import from. Apps by the alphabet, own files last. */
export const SOURCES = [
  {
    value: 'aita',
    name: 'App in the Air',
    kind: 'app',
    extension: '.txt',
    options: { filterOwner: true, airlineFromFlightNumber: true },
  },
  {
    value: 'byair',
    name: 'byAir',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: true, airlineFromFlightNumber: true },
  },
  {
    value: 'fr24',
    name: 'Flightradar24',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
  {
    value: 'flighty',
    name: 'Flighty',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
  {
    value: 'jetlog',
    name: 'JetLog',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: true },
  },
  {
    value: 'jetlovers',
    name: 'JetLovers',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: true },
  },
  {
    value: 'logmytrip',
    name: 'LogMyTrip',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
  {
    value: 'milesandmore',
    name: 'Miles & More',
    kind: 'app',
    extension: '.json',
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
  {
    value: 'openflights',
    name: 'OpenFlights',
    kind: 'app',
    extension: '.csv',
    options: { filterOwner: false, airlineFromFlightNumber: true },
  },
  {
    value: 'tripit',
    name: 'TripIt',
    kind: 'app',
    extension: '.ics',
    options: { filterOwner: false, airlineFromFlightNumber: true },
  },
  {
    value: 'csv',
    name: 'Any CSV file',
    kind: 'spreadsheet',
    extension: '.csv',
    // Its airline always comes from the flight number when no column has it.
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
  {
    value: 'airtrail',
    name: 'AirTrail backup',
    kind: 'backup',
    extension: '.json',
    options: { filterOwner: false, airlineFromFlightNumber: false },
  },
] as const satisfies {
  value: string;
  name: string;
  kind: SourceKind;
  extension: string;
  /** Which choices make a difference for its files. */
  options: { filterOwner: boolean; airlineFromFlightNumber: boolean };
}[];

export type Source = (typeof SOURCES)[number];
export type SourceValue = Source['value'];
/** A source with its own format. Any other CSV file goes through `csv/`. */
export type AppSource = Exclude<SourceValue, 'csv'>;

export const sourceOf = (value: SourceValue): Source =>
  SOURCES.find((source) => source.value === value)!;

/** How a source reads in "212 flights from Flighty". */
export const fromSource = (value: SourceValue) => {
  if (value === 'csv') return 'a spreadsheet';
  if (value === 'airtrail') return 'an AirTrail backup';
  return sourceOf(value).name;
};
