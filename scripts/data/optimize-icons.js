/**
 * Optimizes every airline SVG icon with SVGO (multipass, default preset).
 *
 * SVGs that embed a raster `<image>` are skipped, since SVGO can shift their
 * rendering.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { optimize } from 'svgo';

const ICONS_DIR = join(import.meta.dirname, '../../data/icons/airlines');
const RASTER_IMAGE = /<image[\s>/]/i;

const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;

/**
 * @param {{ check?: boolean }} options
 * @returns {string[]} Errors, one per icon that isn't optimized or failed.
 */
export const optimizeIcons = ({ check = false } = {}) => {
  const errors = [];
  const files = readdirSync(ICONS_DIR)
    .filter((file) => file.toLowerCase().endsWith('.svg'))
    .sort();

  let skipped = 0;

  for (const file of files) {
    const filePath = join(ICONS_DIR, file);
    const name = `data/icons/airlines/${file}`;

    try {
      const content = readFileSync(filePath, 'utf8');

      if (RASTER_IMAGE.test(content)) {
        skipped++;
        continue;
      }

      const { data } = optimize(content, { path: filePath, multipass: true });

      if (data === content) continue;

      if (check) {
        errors.push(`Error: ${name} is not optimized`);
      } else {
        writeFileSync(filePath, data);
        console.log(
          `Optimized: ${name} (${kb(Buffer.byteLength(content))} → ${kb(Buffer.byteLength(data))})`,
        );
      }
    } catch (err) {
      errors.push(`Error optimizing ${name}: ${err.message}`);
    }
  }

  console.log(
    `Checked ${files.length} SVG icons` +
      (skipped ? ` (${skipped} skipped: embed a raster image)` : ''),
  );

  return errors;
};
