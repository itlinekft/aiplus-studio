import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { designOlvas } from './design-olvasas.ts';

test('DESIGN-READ-EN: the refusal message is English, and the Hungarian is pinned byte for byte', async () => {
  const store = createFileStore(mkdtempSync(join(tmpdir(), 'design-olv-en-')));
  const hu = (await designOlvas(store, { version: 9 })) as { ok: boolean; message: string; error: string };
  assert.equal(hu.ok, false);
  assert.equal(hu.error, 'no_such_version');
  assert.equal(hu.message, 'Ilyen számú design-verzió nincs tárolva.');
  const en = (await designOlvas(store, { version: 9 }, 'en')) as { message: string };
  assert.equal(en.message, 'No design version with this number is stored.');
  assert.doesNotMatch(en.message, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
});
