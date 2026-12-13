import { UPLOAD_LOCATION } from '$app/env/private';

import * as fs from 'node:fs';
import * as path from 'node:path';

export const ALLOWED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/svg+xml',
  'image/webp',
];
export const ALLOWED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.svg', '.webp'];
export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/*
 * Relative paths reach the upload manager from request URLs and from stored
 * `iconPath` values, so every file operation resolves them here and refuses
 * anything that lands outside the upload root.
 */
export const resolveUploadPath = (
  root: string,
  relativePath: string,
): string | null => {
  const base = path.resolve(root);
  const fullPath = path.resolve(base, relativePath);
  const prefix = base.endsWith(path.sep) ? base : base + path.sep;
  return fullPath.startsWith(prefix) ? fullPath : null;
};

class UploadManager {
  #uploadLocation: string | null = null;
  #isConfigured: boolean = false;
  #isReady: boolean = false;

  async init(): Promise<void> {
    this.#uploadLocation = UPLOAD_LOCATION || null;

    if (!this.#uploadLocation) {
      console.warn('UPLOAD_LOCATION not set. File uploads will be disabled.');
      return;
    }

    this.#isConfigured = true;

    try {
      // Check if directory exists
      if (!fs.existsSync(this.#uploadLocation)) {
        console.warn(
          `UPLOAD_LOCATION "${this.#uploadLocation}" does not exist. File uploads will fail.`,
        );
        return;
      }

      // Check read/write permissions by attempting to create and delete a test file
      const testFile = path.join(this.#uploadLocation, '.write_test');
      fs.writeFileSync(testFile, 'test');
      fs.unlinkSync(testFile);

      this.#isReady = true;
      console.log(`Upload location configured: ${this.#uploadLocation}`);
    } catch (err) {
      console.warn(
        `UPLOAD_LOCATION "${this.#uploadLocation}" is not readable/writable. File uploads will fail.`,
        err,
      );
    }
  }

  get isConfigured(): boolean {
    return this.#isConfigured;
  }

  get isReady(): boolean {
    return this.#isReady;
  }

  get uploadLocation(): string | null {
    return this.#uploadLocation;
  }

  getFilePath(relativePath: string): string | null {
    if (!this.#uploadLocation) return null;
    return resolveUploadPath(this.#uploadLocation, relativePath);
  }

  async saveFile(
    relativePath: string,
    data: Buffer | Uint8Array,
  ): Promise<boolean> {
    if (!this.#isReady || !this.#uploadLocation) return false;

    const fullPath = resolveUploadPath(this.#uploadLocation, relativePath);
    if (!fullPath) return false;
    const dir = path.dirname(fullPath);

    // Ensure directory exists
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullPath, data);
    return true;
  }

  async deleteFile(relativePath: string): Promise<boolean> {
    if (!this.#isReady || !this.#uploadLocation) return false;

    const fullPath = resolveUploadPath(this.#uploadLocation, relativePath);
    if (fullPath && fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      return true;
    }
    return false;
  }

  fileExists(relativePath: string): boolean {
    const fullPath = this.getFilePath(relativePath);
    return fullPath !== null && fs.existsSync(fullPath);
  }
}

export const uploadManager = new UploadManager();
