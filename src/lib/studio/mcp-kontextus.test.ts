import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryAuditBackend } from './audit/index.ts';
import { kontextus, kontextusban, vanKontextus, type McpKontextus } from './mcp-kontextus.ts';
import type { Subject } from './types.ts';

// SELFTEST — `studio-mcp-surface` 3.7.
//
// A tárgy: hogy a kontextus HIÁNYA dobjon. Egy „alany nélkül is fusson" alapértelmezés
// naplózatlan vagy ismeretlen megbízójú írást adna.

const ALANY: Subject = {
  origin: 'machine',
  editor: {
    id: 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
};

const CTX = (): McpKontextus => ({ subject: ALANY, audit: { backend: createMemoryAuditBackend() } });

test('⚠⚠ kontextus NÉLKÜL a lekérdezés DOB', () => {
  assert.equal(vanKontextus(), false);
  assert.throws(() => kontextus(), /WITHOUT a request context/);
});

test('a kontextuson belül az alany megvan', async () => {
  await kontextusban(CTX(), async () => {
    assert.equal(kontextus().subject.editor.id, 'ember-1');
  });
});

test('⚠ ASZINKRON határon ÁT is megvan — különben a tool-kezelő elveszítené', async () => {
  // Ez a lényegi állítás: a kezelő nem a `run` szinkron törzsében fut, hanem `await`-ek
  // után. Ha itt elveszne, a naplózás némán maradna el.
  await kontextusban(CTX(), async () => {
    await new Promise((r) => setTimeout(r, 1));
    await Promise.resolve();
    assert.equal(kontextus().subject.editor.id, 'ember-1');
  });
});

test('a kontextus a futás UTÁN megszűnik — nem szivárog a következő kérésre', async () => {
  await kontextusban(CTX(), async () => {
    assert.ok(vanKontextus());
  });
  assert.equal(vanKontextus(), false);
});

test('⚠ két PÁRHUZAMOS futás nem látja egymás alanyát', async () => {
  const masik: Subject = { ...ALANY, editor: { ...ALANY.editor, id: 'ember-2' } };
  const [a, b] = await Promise.all([
    kontextusban(CTX(), async () => {
      await new Promise((r) => setTimeout(r, 5));
      return kontextus().subject.editor.id;
    }),
    kontextusban({ subject: masik, audit: { backend: createMemoryAuditBackend() } }, async () => {
      await new Promise((r) => setTimeout(r, 1));
      return kontextus().subject.editor.id;
    }),
  ]);
  assert.equal(a, 'ember-1');
  assert.equal(b, 'ember-2');
});
