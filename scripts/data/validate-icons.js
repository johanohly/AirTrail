#!/usr/bin/env node

/**
 * Validates airline icon files.
 * - Ensures icon filenames match airline IDs in airlines.json
 * - Reports orphaned icons (no matching airline)
 *
 * Usage:
 *   bun scripts/data/validate-icons.js
 *
 * Exit codes:
 *   0 - All validations passed
 *   1 - Orphaned icons found (icons without matching airline)
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, parse } from 'node:path';

const DATA_DIR = join(import.meta.dirname, '../../data');
const ICONS_DIR = join(DATA_DIR, 'icons/airlines');

const ALLOWED_EXTENSIONS = ['.svg', '.png', '.jpg', '.jpeg', '.webp'];

function loadAirlineIds() {
  const content = readFileSync(join(DATA_DIR, 'airlines.json'), 'utf8');
  const airlines = JSON.parse(content);
  return new Set(airlines.map((a) => a.id));
}

function getIconFiles() {
  return readdirSync(ICONS_DIR).filter((f) => {
    const ext = parse(f).ext.toLowerCase();
    return ALLOWED_EXTENSIONS.includes(ext);
  });
}

const airlineIds = loadAirlineIds();
const iconFiles = getIconFiles();
const orphanedIcons = iconFiles.filter(
  (file) => !airlineIds.has(parse(file).name),
);

console.log(
  `Found ${iconFiles.length} icon(s) for ${airlineIds.size} airline(s)\n`,
);

if (orphanedIcons.length > 0) {
  console.log(
    `❌ ${orphanedIcons.length} orphaned icon(s) (no matching airline):`,
  );
  orphanedIcons.forEach((icon) => {
    console.log(`   - ${icon}`);
  });
  console.log(
    '\nTo fix: Either add the airline to airlines.json or rename the icon to match an existing airline ID.\n',
  );
}

if (orphanedIcons.length > 0) {
  process.exit(1);
} else {
  console.log('✅ All icons match airline IDs');
}
