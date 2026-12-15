#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  COUNTRY_CODE_PROPERTY,
  geometryBounds,
  mergeCountryFeatures,
  validateCountryPointAssignments,
} from './country-geojson.js';

const execFileAsync = promisify(execFile);

const WORLD_SOURCE_URL =
  'https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_RG_01M_2024_4326.geojson';
const NUTS_SOURCE_URL =
  'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2024_4326_LEVL_0.geojson';
const NATURAL_EARTH_SOURCE_URL =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson';
const TEMP_GEOJSON = join(tmpdir(), 'countries-01m.geojson');
const OUTPUT_PMTILES = join(process.cwd(), 'static/countries.pmtiles');
const OUTPUT_BOUNDS = join(process.cwd(), 'static/countries-bounds.json');

const fetchGeojson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to download ${url}: ${response.status} ${response.statusText}`,
    );
  }
  return response.json();
};

const downloadGeojson = async () => {
  const [worldCountries, nutsCountries, naturalEarthCountries] =
    await Promise.all([
      fetchGeojson(WORLD_SOURCE_URL),
      fetchGeojson(NUTS_SOURCE_URL),
      fetchGeojson(NATURAL_EARTH_SOURCE_URL),
    ]);
  const merged = mergeCountryFeatures(worldCountries, {
    nuts: nutsCountries,
    naturalEarth: naturalEarthCountries,
  });
  validateCountryPointAssignments(merged);
  writeFileSync(TEMP_GEOJSON, JSON.stringify(merged));
};

const runTippecanoe = async () => {
  await execFileAsync('tippecanoe', [
    '--force',
    '-o',
    OUTPUT_PMTILES,
    '-l',
    'countries',
    '-Z0',
    '-z5',
    '--drop-densest-as-needed',
    '--simplify-only-low-zooms',
    '-y',
    COUNTRY_CODE_PROPERTY,
    '-s',
    'EPSG:4326',
    TEMP_GEOJSON,
  ]);
};

const generateBounds = () => {
  const data = JSON.parse(readFileSync(TEMP_GEOJSON, 'utf8'));
  const bounds = {};

  for (const feature of data.features ?? []) {
    const code = feature?.properties?.[COUNTRY_CODE_PROPERTY];
    if (!code) continue;
    const result = geometryBounds(feature?.geometry);
    if (result) bounds[code] = result;
  }

  writeFileSync(OUTPUT_BOUNDS, `${JSON.stringify(bounds, null, 2)}\n`);
};

// --bounds-only regenerates countries-bounds.json without tippecanoe.
const boundsOnly = process.argv.includes('--bounds-only');

const main = async () => {
  if (!boundsOnly) await checkTippecanoe();

  console.log('Downloading GeoJSON...');
  await downloadGeojson();

  if (!boundsOnly) {
    console.log('Generating PMTiles...');
    await runTippecanoe();
  }

  console.log('Generating bounds JSON...');
  generateBounds();

  console.log('Done.');
};

const checkTippecanoe = async () => {
  try {
    await execFileAsync('tippecanoe', ['--version']);
  } catch (error) {
    console.error(
      'tippecanoe is required. Install it with: brew install tippecanoe',
    );
    process.exit(1);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
