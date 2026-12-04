import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createDiskAssetStore } from './store-disk-assets.ts';

test('DA-01 the disk asset store refuses a name that leaves its directory, including a sibling sharing the prefix', async () => {
  const root = mkdtempSync(join(tmpdir(), 'disk-assets-'));
  const dir = join(root, 'assets');
  mkdirSync(dir);
  mkdirSync(join(root, 'assets-evil'));
  writeFileSync(join(root, 'assets-evil', 'x.png'), 'secret');
  const store = createDiskAssetStore(dir);
  await assert.rejects(store.read('../assets-evil/x.png'), /kilép a tárból/);
  await assert.rejects(store.exists('../../etc/passwd'), /kilép a tárból/);
  assert.equal(await store.read('missing.png'), null);
});
