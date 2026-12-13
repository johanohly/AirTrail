import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const { env } = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
}));

vi.mock('$app/env/private', () => ({
  get UPLOAD_LOCATION() {
    return env.UPLOAD_LOCATION;
  },
}));

import { resolveUploadPath, uploadManager } from './uploads';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airtrail-uploads-'));
const root = path.join(tmp, 'uploads');
const sibling = path.join(tmp, 'uploads-other');

describe('resolveUploadPath', () => {
  it('resolves paths inside the root', () => {
    expect(resolveUploadPath('/data/uploads', 'airlines/1.svg')).toBe(
      path.resolve('/data/uploads/airlines/1.svg'),
    );
  });

  it('refuses paths that climb out of the root', () => {
    expect(resolveUploadPath('/data/uploads', '../.env')).toBeNull();
    expect(resolveUploadPath('/data/uploads', 'airlines/../../x')).toBeNull();
  });

  it('refuses a sibling directory that shares the root as a prefix', () => {
    expect(
      resolveUploadPath('/data/uploads', '../uploads-other/x.svg'),
    ).toBeNull();
  });

  it('refuses absolute paths and the root itself', () => {
    expect(resolveUploadPath('/data/uploads', '/etc/passwd')).toBeNull();
    expect(resolveUploadPath('/data/uploads', '.')).toBeNull();
  });
});

describe('uploadManager', () => {
  beforeAll(async () => {
    fs.mkdirSync(root);
    fs.mkdirSync(sibling);
    env.UPLOAD_LOCATION = root;
    await uploadManager.init();
  });

  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('does not delete files outside the upload root', async () => {
    const outside = path.join(sibling, 'keep.txt');
    fs.writeFileSync(outside, 'keep');

    expect(await uploadManager.deleteFile('../uploads-other/keep.txt')).toBe(
      false,
    );
    expect(fs.existsSync(outside)).toBe(true);
  });

  it('does not write or report files outside the upload root', async () => {
    expect(
      await uploadManager.saveFile(
        '../uploads-other/new.txt',
        Buffer.from('x'),
      ),
    ).toBe(false);
    expect(fs.existsSync(path.join(sibling, 'new.txt'))).toBe(false);

    fs.writeFileSync(path.join(sibling, 'there.txt'), 'x');
    expect(uploadManager.fileExists('../uploads-other/there.txt')).toBe(false);
    expect(uploadManager.getFilePath('../uploads-other/there.txt')).toBeNull();
  });

  it('still saves and deletes files inside the root', async () => {
    expect(
      await uploadManager.saveFile('airlines/1.svg', Buffer.from('<svg/>')),
    ).toBe(true);
    expect(uploadManager.fileExists('airlines/1.svg')).toBe(true);
    expect(await uploadManager.deleteFile('airlines/1.svg')).toBe(true);
    expect(uploadManager.fileExists('airlines/1.svg')).toBe(false);
  });
});
