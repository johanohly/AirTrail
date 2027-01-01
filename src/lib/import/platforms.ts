export const platforms = [
  {
    name: 'FlightRadar24',
    value: 'fr24',
    description: 'CSV export from MyFlightRadar24 settings.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: false,
    },
  },
  {
    name: 'App in the Air',
    value: 'aita',
    description: 'Text export from App in the Air (via email).',
    extensions: ['.txt'],
    options: {
      filterOwner: true,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'JetLog',
    value: 'jetlog',
    description: 'CSV export from JetLog settings.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'TripIt (ICS)',
    value: 'tripit',
    description: 'Trip export from TripIt as an ICS file.',
    extensions: ['.ics'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'Flighty',
    value: 'flighty',
    description: 'CSV export from Flighty flight tracker app.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: false,
    },
  },
  {
    name: 'byAir',
    value: 'byair',
    description: 'CSV export from byAir flight tracker.',
    extensions: ['.csv'],
    options: {
      filterOwner: true,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'JetLovers',
    value: 'jetlovers',
    description: 'CSV export from JetLovers flight tracker.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'OpenFlights',
    value: 'openflights',
    description: 'CSV backup from OpenFlights.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: true,
    },
  },
  {
    name: 'Miles & More',
    value: 'milesandmore',
    description: 'JSON trip history from lufthansa.com or Miles & More.',
    extensions: ['.json'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: false,
    },
  },
  {
    name: 'LogMyTrip',
    value: 'logmytrip',
    description: 'CSV export from LogMyTrip.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: false,
    },
  },
  {
    name: 'AirTrail',
    value: 'airtrail',
    description: 'JSON export from any version of AirTrail.',
    extensions: ['.json'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: false,
    },
  },
  {
    name: 'Any CSV file',
    value: 'csv',
    description:
      'Your own spreadsheet or logbook. You choose what each column means.',
    extensions: ['.csv'],
    options: {
      filterOwner: false,
      airlineFromFlightNumber: true,
    },
  },
] as const;

export type Platform = (typeof platforms)[number];
export type PlatformValue = Platform['value'];
