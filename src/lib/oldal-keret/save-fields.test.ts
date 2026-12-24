import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { answered } from '../../components/studio/answered.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { keretMezoMentes } from '../studio/keret-mentes.ts';
import type { Subject } from '../studio/types.ts';
import { saveFrameFields } from './save-fields.ts';

const subject: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'e@pelda.hu', displayName: 'E', role: 'publikalo', status: 'active', tokenVersion: 1, secrets: [] },
};

async function silently<T>(run: () => Promise<T>): Promise<T> {
  const [info, warn] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await run();
  } finally {
    console.info = info;
    console.warn = warn;
  }
}

test('a refused field does not stop the others, and the returned version saves again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'frame-save-'));
  const store = createFileStore(root);
  const save = async (path: string, value: unknown, oid: string) => keretMezoMentes({ store, subject, audit: { backend: createMemoryAuditBackend() } }, { locale: 'hu', ut: path, ertek: value, expectedVersion: { oid } });
  try {
    const first = await silently(async () =>
      saveFrameFields(
        [
          ['savbar.szoveg', 'Sáv szövege.'],
          ['savbar.link', { cimke: 'x', href: 'javascript:alert(1)' }],
          ['fejlec.gomb', 'Ajánlatkérés'],
        ],
        (await store.head()).oid,
        save,
      ),
    );
    assert.deepEqual(first.written, ['savbar.szoveg', 'fejlec.gomb']);
    assert.deepEqual(first.refused.map((r) => r.path), ['savbar.link']);
    assert.equal(first.stopped, null);
    assert.match(readFileSync(join(root, 'oldal-keret-draft.hu.json'), 'utf8'), /Ajánlatkérés/);

    const again = await silently(async () => saveFrameFields([['savbar.szoveg', 'Más szöveg.']], first.version, save));
    assert.deepEqual(again.written, ['savbar.szoveg'], 'the second save read as a colleague’s change');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a request with no answer ends the run and keeps the version of what was written', async () => {
  const result = await silently(() =>
    saveFrameFields(
      [
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ],
      'v0',
      (path) => answered(path === 'b' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ ok: true, irva: true, verzio: 'v1' })),
    ),
  );
  assert.deepEqual([result.version, result.written, result.stopped], ['v1', ['a'], 'unanswered']);
});
