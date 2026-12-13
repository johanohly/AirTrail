import { normalizeMapTheme, type MapProvider } from '#lib/map/basemap.ts';

export const AIRPORT_STYLE_ROUTE_PATH = '/api/map-styles/airport/style.json';
export const getAirportGatePillImageId = (theme: string) =>
  normalizeMapTheme(theme) === 'dark'
    ? 'airport-gate-pill-dark'
    : 'airport-gate-pill-light';

const AIRPORT_SOURCE = 'airport-overlay';
const OPENSTREETMAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const AIRPORT_FILL = '#ededed';
const AIRPORT_FILL_DARK = '#e4e4e4';
const AIRPORT_OUTLINE = '#d0d0d0';
const AIRPORT_MARKING = '#ffffff';
const AIRPORT_MARKING_DARK = '#e9ecf2';
const AIRPORT_TERMINAL = '#f1f1f1';
const AIRPORT_TERMINAL_SHADOW = '#c8c8c8';
const AIRPORT_TERMINAL_SHADOW_OPACITY = 0.68;
const AIRPORT_TERMINAL_SHADOW_OFFSET_Z13: [number, number] = [1.25, 1.25];
const AIRPORT_TERMINAL_SHADOW_OFFSET_Z15: [number, number] = [3.25, 3.25];
const AIRPORT_TERMINAL_LABEL_SIZE_Z13 = 11.75;
const AIRPORT_TERMINAL_LABEL_SIZE_Z16 = 15.25;
const AIRPORT_LABEL = '#666666';
const AIRPORT_LABEL_STRONG = '#4f4f4f';
const AIRPORT_HALO = '#ffffff';
const AIRPORT_NAME = '#5a5a5a';
const DARK_AIRPORT_PAINT_OVERRIDES = {
  'airport-overlay-taxiway-outline': {
    'line-color': '#2f3640',
  },
  'airport-overlay-taxiway-line': {
    'line-color': '#4d5663',
  },
  'airport-overlay-apron': {
    'fill-color': '#4d5663',
  },
  'airport-overlay-taxiway-polygon': {
    'fill-color': '#4d5663',
  },
  'airport-overlay-taxiway-polygon-outline': {
    'line-color': '#2f3640',
  },
  'airport-overlay-runway-polygon-outline': {
    'line-color': '#2f3640',
  },
  'airport-overlay-apron-outline': {
    'line-color': '#2f3640',
  },
  'airport-overlay-runway-outline': {
    'line-color': '#2f3640',
  },
  'airport-overlay-runway-line': {
    'line-color': '#596271',
  },
  'airport-overlay-runway-polygon': {
    'fill-color': '#596271',
  },
  'airport-overlay-marking-fill': {
    'fill-color': AIRPORT_MARKING_DARK,
  },
  'airport-overlay-marking-line': {
    'line-color': AIRPORT_MARKING_DARK,
  },
  'airport-overlay-terminals-shadow': {
    'fill-color': '#0c0f14',
    'fill-opacity': 0.5,
  },
  'airport-overlay-terminals': {
    'fill-color': '#707a87',
  },
  'airport-overlay-jetbridge-shadow': {
    'line-color': '#0c0f14',
    'line-opacity': 0.5,
  },
  'airport-overlay-jetbridge': {
    'line-color': '#707a87',
  },
  'airport-overlay-name-label': {
    'text-color': '#f5f7fa',
    'text-halo-color': '#0b0e13',
  },
  'airport-overlay-terminal-labels': {
    'text-color': '#edf2f7',
    'text-halo-color': '#0b0e13',
  },
  'airport-overlay-taxiway-labels': {
    'text-color': '#d4d9e0',
    'text-halo-color': '#0b0e13',
  },
  'airport-overlay-runway-labels': {
    'text-color': '#edf2f7',
    'text-halo-color': '#0b0e13',
  },
  'airport-overlay-gate-label': {
    'text-color': '#111111',
  },
  'airport-overlay-navigationaid-circle': {
    'circle-color': [
      'case',
      ['==', ['get', 'light_colour'], 'red'],
      '#ef4444',
      ['==', ['get', 'light_colour'], 'green'],
      '#22c55e',
      ['==', ['get', 'light_colour'], 'yellow'],
      '#facc15',
      ['==', ['get', 'light_colour'], 'blue'],
      '#3b82f6',
      [
        'match',
        ['get', 'navigationaid'],
        ['txc', 'rwt'],
        '#22c55e',
        ['txe'],
        '#3b82f6',
        '#ffffff',
      ],
    ],
  },
} as const;
const DARK_AIRPORT_LAYOUT_OVERRIDES = {
  'airport-overlay-gate-label': {
    'text-font': ['Roboto Bold'],
  },
  'airport-overlay-navigationaid-directed': {
    'icon-image': [
      'match',
      ['get', 'light_colour'],
      'red',
      'chevron-red',
      'green',
      'chevron-green',
      'yellow',
      'chevron-yellow',
      'blue',
      'chevron-blue',
      [
        'match',
        ['get', 'navigationaid'],
        'txe',
        'chevron-blue',
        'chevron-white',
      ],
    ],
  },
} as const;
const RUNWAY_WIDTH_VALUE = [
  'to-number',
  [
    'coalesce',
    ['get', 'width'],
    ['*', ['to-number', ['get', 'width_m']], 3.28084],
  ],
] as const;

const taxiwayAerowayFilter = [
  'match',
  ['get', 'aeroway'],
  ['taxiway', 'taxilane'],
  true,
  false,
] as const;

const terminalFilter = [
  'any',
  ['==', ['get', 'aeroway'], 'terminal'],
  [
    'all',
    ['==', ['get', 'aeroway'], 'jet_bridge'],
    ['==', ['geometry-type'], 'Polygon'],
  ],
];

export const AIRPORT_DETAIL_LAYER_IDS = [
  'airport-overlay-runway-threshold-synth',
  'airport-overlay-runway-centerline-synth',
  'airport-overlay-marking-fill',
  'airport-overlay-marking-line',
  'airport-overlay-taxiway-centerline',
  'airport-overlay-parking-position',
  'airport-overlay-navigationaid-circle',
  'airport-overlay-navigationaid-directed',
  'airport-overlay-papi',
  'airport-overlay-windsock',
  'airport-overlay-tower',
  'airport-overlay-runway-designator-synth',
] as const;

const airportGroundLayers = [
  {
    id: 'airport-overlay-taxiway-outline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 8,
    filter: [
      'all',
      taxiwayAerowayFilter,
      ['!=', ['geometry-type'], 'Polygon'],
      ['!', ['has', 'width_m']],
    ],
    layout: {
      'line-cap': 'square',
      'line-join': 'miter',
    },
    paint: {
      'line-color': AIRPORT_OUTLINE,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.3,
        11,
        1.5,
        14,
        7,
        20,
        28,
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 8.5, 1],
    },
  },
  {
    id: 'airport-overlay-taxiway-line',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 8,
    filter: [
      'all',
      taxiwayAerowayFilter,
      ['!=', ['geometry-type'], 'Polygon'],
      ['!', ['has', 'width_m']],
    ],
    layout: {
      'line-cap': 'square',
      'line-join': 'miter',
    },
    paint: {
      'line-color': AIRPORT_FILL,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.25,
        11,
        0.75,
        14,
        4,
        20,
        24,
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 8.5, 1],
    },
  },
  {
    id: 'airport-overlay-taxiway-polygon-outline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 8,
    filter: ['all', taxiwayAerowayFilter, ['==', ['geometry-type'], 'Polygon']],
    paint: {
      'line-color': AIRPORT_OUTLINE,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.3,
        12,
        0.75,
        16,
        1.25,
        20,
        2,
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 8.5, 1],
    },
  },
  {
    id: 'airport-overlay-runway-polygon-outline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 7,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['==', ['geometry-type'], 'Polygon'],
    ],
    paint: {
      'line-color': AIRPORT_OUTLINE,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.5,
        12,
        1,
        16,
        1.5,
        20,
        3,
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8, 1],
    },
  },
  {
    id: 'airport-overlay-apron',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    filter: ['==', ['get', 'aeroway'], 'apron'],
    paint: {
      'fill-antialias': true,
      'fill-color': AIRPORT_FILL,
    },
  },
  {
    id: 'airport-overlay-apron-outline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    filter: ['==', ['get', 'aeroway'], 'apron'],
    paint: {
      'line-color': AIRPORT_OUTLINE,
      'line-width': 0,
      'line-opacity': 0,
    },
  },
  {
    id: 'airport-overlay-taxiway-polygon',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 8,
    filter: ['all', taxiwayAerowayFilter, ['==', ['geometry-type'], 'Polygon']],
    paint: {
      'fill-antialias': true,
      'fill-color': AIRPORT_FILL,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0, 8.5, 1],
    },
  },
  {
    id: 'airport-overlay-runway-polygon',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 7,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['==', ['geometry-type'], 'Polygon'],
    ],
    paint: {
      'fill-antialias': true,
      'fill-color': AIRPORT_FILL_DARK,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8, 1],
    },
  },
  {
    id: 'airport-overlay-runway-outline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 7,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['!=', ['geometry-type'], 'Polygon'],
      ['!', ['has', 'width_m']],
    ],
    layout: {
      'line-cap': 'square',
    },
    paint: {
      'line-color': AIRPORT_OUTLINE,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.75,
        10,
        4.5,
        11,
        6,
        14,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['+', ['*', 0.07, RUNWAY_WIDTH_VALUE], 4],
          9,
        ],
        16,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['+', ['/', RUNWAY_WIDTH_VALUE, 3.28], 6],
          31,
        ],
        20,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['+', ['*', 1.22, RUNWAY_WIDTH_VALUE], 8],
          99,
        ],
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8, 1],
    },
  },
  {
    id: 'airport-overlay-runway-line',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 7,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['!=', ['geometry-type'], 'Polygon'],
      ['!', ['has', 'width_m']],
    ],
    layout: {
      'line-cap': 'square',
    },
    paint: {
      'line-color': AIRPORT_FILL_DARK,
      'line-width': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        8,
        0.5,
        10,
        2,
        11,
        4,
        14,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['*', 0.07, RUNWAY_WIDTH_VALUE],
          5,
        ],
        16,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['/', RUNWAY_WIDTH_VALUE, 3.28],
          23,
        ],
        20,
        [
          'case',
          ['any', ['has', 'width_m'], ['has', 'width']],
          ['*', 1.22, RUNWAY_WIDTH_VALUE],
          91,
        ],
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8, 1],
    },
  },
] as const;

const airportMarkingLayers = [
  {
    id: 'airport-overlay-runway-threshold-synth',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: ['==', ['get', 'aeroway'], 'runway_threshold'],
    layout: { 'line-cap': 'butt' },
    paint: {
      'line-color': AIRPORT_MARKING,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 18, 4],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1],
    },
  },
  {
    id: 'airport-overlay-runway-centerline-synth',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['!=', ['geometry-type'], 'Polygon'],
      ['!=', ['get', 'has_osm_markings'], true],
    ],
    layout: {
      'line-cap': 'butt',
      'line-join': 'miter',
    },
    paint: {
      'line-color': AIRPORT_MARKING,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.8, 18, 2],
      'line-dasharray': [16, 12],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1],
    },
  },
  {
    id: 'airport-overlay-marking-fill',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'marking'],
      ['==', ['geometry-type'], 'Polygon'],
    ],
    paint: {
      'fill-antialias': true,
      'fill-color': AIRPORT_MARKING,
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1],
    },
  },
  {
    id: 'airport-overlay-marking-line',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'marking'],
      ['!=', ['geometry-type'], 'Polygon'],
    ],
    layout: {
      'line-cap': 'butt',
      'line-join': 'miter',
    },
    paint: {
      'line-color': AIRPORT_MARKING,
      'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 18, 2.5],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1],
    },
  },
  {
    id: 'airport-overlay-taxiway-centerline',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    filter: ['all', taxiwayAerowayFilter, ['!=', ['geometry-type'], 'Polygon']],
    layout: {
      'line-cap': 'butt',
      'line-join': 'round',
    },
    paint: {
      'line-color': '#eab308',
      'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 18, 1.5],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 0.9],
    },
  },
  {
    id: 'airport-overlay-parking-position',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    filter: ['==', ['get', 'aeroway'], 'parking_position'],
    layout: {
      'line-cap': 'butt',
      'line-join': 'round',
    },
    paint: {
      'line-color': '#a16207',
      'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 18, 1.5],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 0.9],
    },
  },
  {
    id: 'airport-overlay-navigationaid-circle',
    type: 'circle',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'navigationaid'],
      ['!=', ['get', 'light_shape'], 'directed'],
      ['!=', ['get', 'navigationaid'], 'papi'],
    ],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 2.5],
      'circle-color': [
        'case',
        ['==', ['get', 'light_colour'], 'red'],
        '#ef4444',
        ['==', ['get', 'light_colour'], 'green'],
        '#22c55e',
        ['==', ['get', 'light_colour'], 'yellow'],
        '#facc15',
        ['==', ['get', 'light_colour'], 'blue'],
        '#3b82f6',
        [
          'match',
          ['get', 'navigationaid'],
          ['txc', 'rwt'],
          '#22c55e',
          ['txe'],
          '#3b82f6',
          '#9ca3af',
        ],
      ],
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 1],
      'circle-stroke-width': 0,
    },
  },
  {
    id: 'airport-overlay-navigationaid-directed',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'navigationaid'],
      ['==', ['get', 'light_shape'], 'directed'],
    ],
    layout: {
      'icon-image': [
        'match',
        ['get', 'light_colour'],
        'red',
        'chevron-red',
        'green',
        'chevron-green',
        'yellow',
        'chevron-yellow',
        'blue',
        'chevron-blue',
        [
          'match',
          ['get', 'navigationaid'],
          'txe',
          'chevron-blue',
          'chevron-gray',
        ],
      ],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 18, 1],
      'icon-anchor': 'bottom',
      'icon-rotation-alignment': 'map',
      'icon-rotate': ['coalesce', ['to-number', ['get', 'light_direction']], 0],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: {
      'icon-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 1],
    },
  },
  {
    id: 'airport-overlay-papi',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'navigationaid'],
      ['==', ['get', 'navigationaid'], 'papi'],
    ],
    layout: {
      'icon-image': 'papi',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.7, 18, 1.6],
      'icon-rotation-alignment': 'map',
      'icon-rotate': ['coalesce', ['to-number', ['get', 'light_direction']], 0],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: {
      'icon-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 1],
    },
  },
  {
    id: 'airport-overlay-windsock',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: ['==', ['get', 'aeroway'], 'windsock'],
    layout: {
      'icon-image': 'windsock',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 1, 18, 1.9],
      'icon-allow-overlap': true,
    },
    paint: {
      'icon-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 13.5, 1],
    },
  },
] as const;

const airportTowerLayers = [
  {
    id: 'airport-overlay-tower',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 12,
    filter: ['==', ['get', 'aeroway'], 'tower'],
    layout: {
      'icon-image': 'tower',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 18, 1.6],
      'icon-allow-overlap': true,
    },
    paint: {
      'icon-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 12.5, 1],
    },
  },
] as const;

const airportBuildingLayers = [
  {
    id: 'airport-overlay-terminals-shadow',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    filter: terminalFilter,
    paint: {
      'fill-color': AIRPORT_TERMINAL_SHADOW,
      'fill-opacity': AIRPORT_TERMINAL_SHADOW_OPACITY,
      'fill-translate': [
        'interpolate',
        ['linear'],
        ['zoom'],
        13,
        ['literal', AIRPORT_TERMINAL_SHADOW_OFFSET_Z13],
        15,
        ['literal', AIRPORT_TERMINAL_SHADOW_OFFSET_Z15],
      ],
    },
  },
  {
    id: 'airport-overlay-terminals',
    type: 'fill',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    filter: terminalFilter,
    paint: {
      'fill-color': AIRPORT_TERMINAL,
    },
  },
  {
    id: 'airport-overlay-jetbridge-shadow',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 15,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'jet_bridge'],
      ['!=', ['geometry-type'], 'Polygon'],
    ],
    layout: {
      'line-cap': 'butt',
    },
    paint: {
      'line-color': AIRPORT_TERMINAL_SHADOW,
      'line-opacity': AIRPORT_TERMINAL_SHADOW_OPACITY,
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2, 19, 16],
      'line-translate': [
        'interpolate',
        ['linear'],
        ['zoom'],
        13,
        ['literal', AIRPORT_TERMINAL_SHADOW_OFFSET_Z13],
        15,
        ['literal', AIRPORT_TERMINAL_SHADOW_OFFSET_Z15],
      ],
    },
  },
  {
    id: 'airport-overlay-jetbridge',
    type: 'line',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 15,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'jet_bridge'],
      ['!=', ['geometry-type'], 'Polygon'],
    ],
    layout: {
      'line-cap': 'butt',
    },
    paint: {
      'line-color': AIRPORT_TERMINAL,
      'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2, 19, 16],
    },
  },
] as const;

const airportLabelLayers = [
  {
    id: 'airport-overlay-gate-label',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport_labels',
    minzoom: 15,
    filter: ['all', ['==', ['get', 'type'], 'gate'], ['has', 'name']],
    layout: {
      'icon-image': getAirportGatePillImageId('light'),
      'icon-size': 1.2,
      'icon-text-fit': 'both',
      'icon-text-fit-padding': [2, 2, 0, 2],
      'text-field': ['get', 'name'],
      'text-font': ['Roboto Regular'],
      'text-size': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        14,
        8,
        16,
        11,
      ],
      'text-anchor': 'center',
      'icon-anchor': 'center',
      visibility: 'visible',
    },
    paint: {
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.5, 1],
      'text-color': '#3b82f6',
      'icon-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.5, 1],
    },
  },
  {
    id: 'airport-overlay-terminal-labels',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport_labels',
    minzoom: 13,
    filter: ['==', ['get', 'type'], 'terminal'],
    layout: {
      'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
      'text-font': [
        'Montserrat Regular',
        'Open Sans Regular',
        'Noto Sans Regular',
      ],
      'text-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        13,
        AIRPORT_TERMINAL_LABEL_SIZE_Z13,
        16,
        AIRPORT_TERMINAL_LABEL_SIZE_Z16,
      ],
      visibility: 'visible',
    },
    paint: {
      'text-color': AIRPORT_LABEL_STRONG,
      'text-halo-color': AIRPORT_HALO,
      'text-halo-width': 1.25,
    },
  },
  {
    id: 'airport-overlay-taxiway-labels',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 13,
    maxzoom: 24,
    filter: ['all', taxiwayAerowayFilter, ['!=', ['geometry-type'], 'Polygon']],
    layout: {
      'text-field': '{ref}',
      'text-font': [
        'Montserrat Regular',
        'Open Sans Italic',
        'Noto Sans Italic',
      ],
      'text-size': ['interpolate', ['exponential', 1], ['zoom'], 13, 7, 20, 18],
      'text-anchor': 'center',
      'symbol-placement': 'line',
      visibility: 'visible',
    },
    paint: {
      'text-color': AIRPORT_LABEL,
      'text-halo-color': AIRPORT_HALO,
      'text-halo-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        11,
        0.1,
        15,
        0.75,
      ],
    },
  },
  {
    id: 'airport-overlay-runway-labels',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 11,
    maxzoom: 24,
    filter: [
      'all',
      ['==', ['get', 'aeroway'], 'runway'],
      ['!=', ['geometry-type'], 'Polygon'],
    ],
    layout: {
      'text-field': '{ref}',
      'text-font': ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Bold'],
      'text-size': [
        'interpolate',
        ['exponential', 1.2],
        ['zoom'],
        12,
        8,
        18,
        28,
      ],
      'text-anchor': 'center',
      'symbol-placement': 'line',
      visibility: 'visible',
    },
    paint: {
      'text-color': AIRPORT_LABEL_STRONG,
      'text-halo-color': AIRPORT_HALO,
      'text-halo-width': ['interpolate', ['linear'], ['zoom'], 11, 0.1, 15, 1],
    },
  },
  {
    id: 'airport-overlay-runway-designator-synth',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport',
    minzoom: 14,
    maxzoom: 24,
    filter: ['==', ['get', 'aeroway'], 'runway_designator'],
    layout: {
      'text-field': ['get', 'ref'],
      'text-font': ['Montserrat Bold', 'Open Sans Bold', 'Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 14, 12, 18, 22],
      'text-rotation-alignment': 'map',
      'text-rotate': ['get', 'bearing'],
      'text-anchor': 'center',
      'text-letter-spacing': 0.15,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': AIRPORT_MARKING,
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.5, 1],
    },
  },
  {
    id: 'airport-overlay-name-label',
    type: 'symbol',
    source: AIRPORT_SOURCE,
    'source-layer': 'airport_nodes',
    minzoom: 9,
    filter: ['has', 'name'],
    layout: {
      'text-field': [
        'format',
        [
          'coalesce',
          ['get', 'label_name'],
          ['get', 'name:en'],
          ['get', 'name'],
        ],
        {
          'font-scale': 1,
        },
        '\n',
        {},
        ['coalesce', ['get', 'iata'], ['get', 'icao']],
        {
          'font-scale': 0.84,
        },
      ],
      'text-font': ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 9, 12, 12, 14, 15, 18],
      'text-line-height': 1,
      'text-letter-spacing': 0.02,
      'text-max-width': 10,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 1000],
      'text-anchor': 'center',
      'text-allow-overlap': true,
      visibility: 'visible',
    },
    paint: {
      'text-color': AIRPORT_NAME,
      'text-halo-color': AIRPORT_HALO,
      'text-halo-width': 1.5,
      'text-halo-blur': 0.5,
    },
  },
] as const;

type AirportStyleDocument = {
  name?: string;
  center?: [number, number];
  zoom?: number;
  sources?: Record<string, Record<string, unknown>>;
  layers?: Array<Record<string, unknown>>;
};

export type AirportStyleTheme = 'light' | 'dark';

export type AirportStyleFonts = {
  regular: readonly string[];
  emphasis: readonly string[];
};

export type AirportStyleProvider = MapProvider | 'local';

type AirportStyleLayer = NonNullable<AirportStyleDocument['layers']>[number];

const excludeAerodromes = ['!=', ['get', 'kind'], 'aerodrome'];

const adaptProviderLayers = (
  layers: AirportStyleLayer[],
  provider: AirportStyleProvider,
): AirportStyleLayer[] => {
  switch (provider) {
    case 'openfreemap':
      return layers.filter(
        (layer) =>
          layer.type !== 'symbol' ||
          layer['source-layer'] !== 'aerodrome_label',
      );
    case 'carto':
    case 'local':
      return layers;
    case 'protomaps':
      return layers.map((layer) => {
        if (
          layer.type !== 'symbol' ||
          layer['source-layer'] !== 'pois' ||
          layer.id !== 'pois'
        ) {
          return layer;
        }

        return {
          ...layer,
          filter: layer.filter
            ? ['all', layer.filter, excludeAerodromes]
            : excludeAerodromes,
        };
      });
    default: {
      const exhaustive: never = provider;
      return exhaustive;
    }
  }
};

const hasOpenStreetMapAttribution = (style: AirportStyleDocument) =>
  Object.values(style.sources ?? {}).some(
    (source) =>
      typeof source.attribution === 'string' &&
      source.attribution.toLowerCase().includes('openstreetmap'),
  );

const insertOverlayLayers = (
  style: AirportStyleDocument,
  layersToInsert: ReadonlyArray<Record<string, unknown>>,
) => {
  const layers = style.layers ?? [];
  const groundInsertIndex = layers.findIndex(
    (layer) => layer.id === 'housenumber',
  );
  const fallbackInsertIndex = layers.findIndex(
    (layer) => layer.type === 'symbol',
  );
  // OpenFreeMap dark draws water labels before its runways and roads, so the
  // first symbol layer alone can land the overlay underneath them.
  const groundLinesInsertIndex =
    layers.findLastIndex(
      (layer) =>
        layer.type !== 'symbol' &&
        (layer['source-layer'] === 'aeroway' ||
          layer['source-layer'] === 'transportation'),
    ) + 1;
  const insertIndex = Math.max(
    groundLinesInsertIndex,
    groundInsertIndex !== -1
      ? groundInsertIndex + 1
      : fallbackInsertIndex !== -1
        ? fallbackInsertIndex
        : layers.length,
  );

  style.layers = [
    ...layers.slice(0, insertIndex),
    ...layersToInsert,
    ...layers.slice(insertIndex),
  ];
};

const applyThemeOverrides = (
  style: AirportStyleDocument,
  theme: AirportStyleTheme,
) => {
  if (theme !== 'dark') {
    return;
  }

  style.layers = (style.layers ?? []).map((layer) => {
    const overrides =
      DARK_AIRPORT_PAINT_OVERRIDES[
        layer.id as keyof typeof DARK_AIRPORT_PAINT_OVERRIDES
      ];
    const layoutOverrides =
      DARK_AIRPORT_LAYOUT_OVERRIDES[
        layer.id as keyof typeof DARK_AIRPORT_LAYOUT_OVERRIDES
      ];
    if (!overrides && !layoutOverrides) {
      return layer;
    }

    return {
      ...layer,
      layout: {
        ...(layer.layout ?? {}),
        ...(layoutOverrides ?? {}),
      },
      paint: {
        ...(layer.paint ?? {}),
        ...(overrides ?? {}),
      },
    };
  });
};

const applyAirportFonts = (
  style: AirportStyleDocument,
  fonts: AirportStyleFonts,
) => {
  style.layers = (style.layers ?? []).map((layer) => {
    if (layer.source !== AIRPORT_SOURCE || layer.type !== 'symbol') {
      return layer;
    }

    const layout = layer.layout;
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) {
      return layer;
    }

    const textFont = Reflect.get(layout, 'text-font');
    const emphasized =
      Array.isArray(textFont) &&
      textFont.some(
        (font) =>
          typeof font === 'string' &&
          (font.includes('Bold') || font.includes('SemiBold')),
      );

    return {
      ...layer,
      layout: {
        ...layout,
        'text-font': [...(emphasized ? fonts.emphasis : fonts.regular)],
      },
    };
  });
};

export const buildAirportStyle = (
  style: Record<string, unknown>,
  {
    theme = 'light',
    fonts,
    creditsOpenStreetMap = false,
    provider,
  }: {
    theme?: AirportStyleTheme;
    fonts: AirportStyleFonts;
    creditsOpenStreetMap?: boolean;
    provider: AirportStyleProvider;
  },
) => {
  const rewrittenStyle = structuredClone(style) as AirportStyleDocument;
  rewrittenStyle.layers = adaptProviderLayers(
    rewrittenStyle.layers ?? [],
    provider,
  );
  const needsOpenStreetMapAttribution =
    !creditsOpenStreetMap && !hasOpenStreetMapAttribution(rewrittenStyle);

  rewrittenStyle.name =
    theme === 'dark' ? 'Airport Style (Dark)' : 'Airport Style';
  rewrittenStyle.sources = {
    ...(rewrittenStyle.sources ?? {}),
    [AIRPORT_SOURCE]: {
      type: 'vector',
      url: 'pmtiles:///airport-overlay.pmtiles',
      attribution: needsOpenStreetMapAttribution
        ? OPENSTREETMAP_ATTRIBUTION
        : '',
    },
  };

  insertOverlayLayers(rewrittenStyle, [
    ...airportGroundLayers,
    ...airportMarkingLayers,
    ...airportBuildingLayers,
    ...airportTowerLayers,
    ...airportLabelLayers,
  ]);

  rewrittenStyle.layers = (rewrittenStyle.layers ?? []).map((layer) => {
    if (layer.id !== 'airport-overlay-gate-label') {
      return layer;
    }

    return {
      ...layer,
      layout: {
        ...(layer.layout ?? {}),
        'icon-image': getAirportGatePillImageId(theme),
      },
    };
  });

  applyThemeOverrides(rewrittenStyle, theme);
  applyAirportFonts(rewrittenStyle, fonts);

  return rewrittenStyle;
};
