import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { elesit } from './elesites-mentes.ts';
import type { Subject } from './types.ts';

// SELFTEST — `first-run-in-desktop` 4.3: the go-live write behind the „Indulás" tab's button.

const alany = (role: Subject['editor']['role']): Subject => ({
  origin: 'human',
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});
const BEMENET = {
  renderelt: [{ hol: 'org.phone', ertek: '+36 1 234 5678' }],
  nyelvek: ['hu'],
  alapNyelv: 'hu',
  link: { sajatHostok: [], headerResolvesContact: true },
  renderedFrame: [{ field: 'kolofon.cegLeiras', value: 'Kávét pörkölünk.' }],
  ownLine: true,
};
const MOST = () => new Date('2026-10-28T09:30:00.000Z');

function tar(o: { kesz?: boolean; oldal?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'elesit-'));
  mkdirSync(join(dir, 'pages'));
  writeFileSync(join(dir, 'pages', 'landing.hu.json'), JSON.stringify({ path: 'landing', template: 'l1-landing', blocks: [] }));
  // the go-live check asks for a published Impresszum (`legal-pages-and-registration-number` D5)
  writeFileSync(join(dir, 'pages', 'impresszum.hu.json'), JSON.stringify({ path: 'impresszum', template: 'l5-explainer', blocks: [] }));
  writeFileSync(join(dir, 'oldal.json'), o.oldal ?? '{"v":1,"allapot":"epul","elsoKapcsolat":"2026-10-27T20:00:00.000Z"}\n');
  if (o.kesz !== false) writeFileSync(join(dir, 'ceg.json'), JSON.stringify({ v: 1, email: 'info@kavezo.example' }));
  const backend = createMemoryAuditBackend();
  return {
    f: (role: Subject['editor']['role'] = 'publikalo') => ({ store: createFileStore(dir), subject: alany(role), audit: { backend }, most: MOST }),
    oldal: () => JSON.parse(readFileSync(join(dir, 'oldal.json'), 'utf8')),
    backend,
    done: () => rmSync(dir, { recursive: true, force: true }),
  };
}

const csendben = async <T>(f: () => Promise<T>) => {
  const [i] = [console.info];
  console.info = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
  }
};

test('nothing blocks: the click writes elo with the time and keeps the first connection', async () => {
  const t = tar();
  try {
    const v = await csendben(() => elesit(t.f(), BEMENET));
    assert.deepEqual(v, { ok: true, elesitve: '2026-10-28T09:30:00.000Z', mar: false });
    assert.deepEqual(t.oldal(), { v: 1, allapot: 'elo', elesitve: '2026-10-28T09:30:00.000Z', elsoKapcsolat: '2026-10-27T20:00:00.000Z' });
    assert.ok(t.backend.entries.some((e) => (e as { action?: string }).action === 'oldal.elesites'), 'the audit log records the go-live');
  } finally {
    t.done();
  }
});

test('a blocking finding refuses on the server, whatever the tab showed', async () => {
  const t = tar({ kesz: false });
  try {
    const v = await csendben(() => elesit(t.f(), BEMENET));
    assert.equal(!v.ok && v.hiba, 'blokkolva');
    assert.equal(t.oldal().allapot, 'epul');
  } finally {
    t.done();
  }
});

test('an editor without publishing rights may not go live', async () => {
  const t = tar();
  try {
    await assert.rejects(() => csendben(() => elesit(t.f('szerkeszto'), BEMENET)), /content\.publish/);
    assert.equal(t.oldal().allapot, 'epul');
  } finally {
    t.done();
  }
});

test('an already live site stays as it is (no second write, the original time kept)', async () => {
  const t = tar({ oldal: '{"v":1,"allapot":"elo","elesitve":"2026-10-01T00:00:00.000Z"}\n' });
  try {
    const v = await csendben(() => elesit(t.f(), BEMENET));
    assert.deepEqual(v, { ok: true, elesitve: '2026-10-01T00:00:00.000Z', mar: true });
  } finally {
    t.done();
  }
});

test('golive-dead-links D7: a publish or hide between the check and the commit answers konfliktus, nothing is written', async () => {
  const t = tar();
  try {
    const f = t.f();
    // The read head the check ran on is older than the store's head now: another write came in between.
    const regi = new Proxy(f.store, {
      get: (s, k) => (k === 'head' ? async () => ({ oid: 'regi-fej' }) : (Reflect.get(s, k) as unknown) instanceof Function ? (Reflect.get(s, k) as (...a: unknown[]) => unknown).bind(s) : Reflect.get(s, k)),
    });
    const v = await csendben(() => elesit({ ...f, store: regi }, BEMENET));
    assert.equal(v.ok, false);
    assert.equal((v as { hiba: string }).hiba, 'konfliktus');
    assert.equal(t.oldal().allapot, 'epul');
  } finally {
    t.done();
  }
});

test('studio-self-host-setup 2.2: a sample left in the article frame blocks the go-live write', async () => {
  const t = tar();
  try {
    const v = await csendben(() => elesit(t.f(), { ...BEMENET, renderedFrame: [{ field: 'kapcsolodo.cim', value: 'SAMPLE: related' }] }));
    assert.equal(v.ok, false);
    assert.ok(!v.ok && v.hiba === 'blokkolva' && v.ellenorzes.blokkolo.some((b) => b.kod === 'minta_cikk_keretben'));
    assert.equal(t.oldal().allapot, 'epul');
  } finally {
    t.done();
  }
});

test('GOLIVE-DRAFT-16 the click goes live past a waiting draft only with the places the person accepted', async () => {
  const t = tar();
  try {
    const { store } = t.f();
    await store.commit([{ op: 'put', path: 'pages-draft/impresszum.hu.json', bytes: new TextEncoder().encode('{"path":"impresszum","template":"l5-explainer","blocks":[]}') }], {
      message: 'draft',
      expectedVersion: await store.head(),
    });
    for (const withoutDrafts of [undefined, ['landing (hu)']]) {
      const refused = await csendben(() => elesit(t.f(), { ...BEMENET, withoutDrafts }));
      assert.deepEqual(!refused.ok && refused.hiba === 'blokkolva' && refused.ellenorzes.blokkolo.map((b) => [b.kod, b.hol]), [['draft_waiting', ['impresszum (hu)']]]);
      assert.equal(t.oldal().allapot, 'epul');
    }
    const v = await csendben(() => elesit(t.f(), { ...BEMENET, withoutDrafts: ['impresszum (hu)'] }));
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.equal(t.oldal().allapot, 'elo');
  } finally {
    t.done();
  }
});
