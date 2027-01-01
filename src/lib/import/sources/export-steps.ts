import type { SourceValue } from './sources';

type ExportSteps = {
  steps: string[];
  site?: { label: string; href: string };
  /** Code to paste in the browser's console. */
  code?: string;
  /** Instead of steps, where there is nothing left to export from. */
  note?: string;
  /** The section of the documentation with what the steps don't say. */
  docs?: string;
};

const LUFTHANSA_TRIPS = `const r = await fetch(
  'https://api.travelid.lufthansa.com/flights/v3/me/past-trips?numberOfDays=3650',
  { headers: { tenant: 'LH', lang: 'en-DE' }, credentials: 'include' },
);
const a = document.createElement('a');
a.href = URL.createObjectURL(await r.blob());
a.download = 'lufthansa-trips.json';
a.click();`;

/** How to get a file with flights out of each source. */
export const EXPORT_STEPS: Record<SourceValue, ExportSteps> = {
  aita: {
    note: 'App in the Air shut down in October 2024. A file you exported before then still works.',
    steps: [],
  },
  byair: {
    steps: [
      'In the app, open Profile',
      'Under Help, tap Export data',
      'Enter your email address and save the file you get',
    ],
  },
  fr24: {
    site: {
      label: 'my.flightradar24.com',
      href: 'https://my.flightradar24.com',
    },
    steps: [
      'Log in and click Settings in the top right corner',
      'Open the Export tab',
      'Click Download CSV',
    ],
  },
  flighty: {
    steps: [
      'In the app, open Profile, then Settings',
      'Under Manage, tap Account Data',
      'Tap Export Your Flights and save the file',
    ],
  },
  jetlog: {
    steps: [
      'Go to your JetLog instance',
      'Open Settings in the top right corner',
      'Click Export to CSV',
    ],
  },
  jetlovers: {
    site: { label: 'jetlovers.com', href: 'https://www.jetlovers.com' },
    steps: ['Log in and open My flights', 'Click CSV Export'],
  },
  logmytrip: {
    site: { label: 'logmytrip.net', href: 'https://www.logmytrip.net' },
    steps: ['Log in and export your flights as a CSV file'],
    docs: 'logmytrip',
  },
  milesandmore: {
    site: { label: 'lufthansa.com', href: 'https://www.lufthansa.com' },
    code: LUFTHANSA_TRIPS,
    steps: [
      'Log in on a computer',
      "Open your browser's console with F12, or Cmd+Option+I on a Mac",
      'Paste this code and press Enter. It saves your trips as a file',
    ],
    docs: 'miles--more',
  },
  openflights: {
    site: { label: 'openflights.org', href: 'https://openflights.org' },
    steps: ['Log in and open Settings', 'Click Backup to CSV'],
    docs: 'openflights',
  },
  tripit: {
    site: { label: 'tripit.com', href: 'https://www.tripit.com' },
    steps: [
      'Log in and open a trip',
      'Use the export or calendar option to save it as an .ics file',
      'Do the same for your other trips',
    ],
    docs: 'tripit',
  },
  csv: {
    steps: [
      'Use one row per flight, with a date and both airports',
      'Save it as CSV. Excel: File > Save As. Google Sheets: File > Download. Numbers: File > Export To',
    ],
    docs: 'any-csv-file',
  },
  airtrail: {
    steps: [
      'In the other AirTrail, open Settings, then Export',
      'Download the .json file, from any version',
    ],
    docs: 'airtrail-backups',
  },
};
