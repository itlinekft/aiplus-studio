import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CommitOptions, ContentDoc, ContentStore, ContentVersion, ContentWrite } from '../content-store/contract.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { cikkDraftElvet, cikkMuvelet, cikkValtozasai } from './cikk-eletciklus.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import type { Subject } from './types.ts';

// SELFTEST — `article-lifecycle` 3.1, 4.3: a cikk AUDITÁLT végrehajtója.
//
// ⚠ AMIT EZ MÉR: a gép-alany terv-azonosító nélkül elakad (a kétfázisú út nem kerülhető meg a
// végrehajtón át), az Elvetés az élő cikkhez nem nyúl, és a változáslista a láthatóságot nem sorolja.

const ALANY: Subject = {
  origin: 'human',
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
const GEP: Subject = { ...ALANY, origin: 'machine' };
const enc = new TextEncoder();
const CIKK = 'proba-cikk';
const cikkJson = (publishAt: string | null, title = 'Próba cikk') =>
  JSON.stringify({ slug: CIKK, title, summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null });

function tar(alany: Subject = ALANY) {
  const files = new Map<string, string>();
  let head = 1;
  let commitek = 0;
  const store: ContentStore = {
    async read(path) {
      const raw = files.get(path);
      return raw === undefined ? null : ({ bytes: enc.encode(raw), version: { oid: `oid-${head}` } } as ContentDoc);
    },
    async list(prefix) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head(): Promise<ContentVersion> {
      return { oid: `oid-${head}` };
    },
    async commit(writes: readonly ContentWrite[], _o: CommitOptions) {
      commitek += 1;
      for (const w of writes) {
        if (w.op === 'delete') files.delete(w.path);
        else files.set(w.path, new TextDecoder().decode(w.bytes));
      }
      head += 1;
      return { oid: `oid-${head}` };
    },
  };
  const f: MentesFuggosegek = { store, subject: alany, audit: { backend: createMemoryAuditBackend() } };
  return { files, f, commitek: () => commitek };
}

test('CIKK 3.1 a GÉP-alany terv-azonosító nélkül a végrehajtón is elakad (`nem_tamogatott`)', async () => {
  const t = tar(GEP);
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  const v = await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK });
  assert.equal(!v.ok && v.hiba, 'nem_tamogatott', JSON.stringify(v));
  assert.equal(t.commitek(), 0);
});

test('CIKK 4.3 Elvetés: a draft törlődik, az élő bájtra változatlan; draft nélkül `nincs_draft`; gép terv nélkül elakad', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  t.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Draft-cím'));
  const eloElotte = t.files.get(`articles/${CIKK}.json`);
  const v = await cikkDraftElvet(t.f, { slug: CIKK });
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(t.files.has(`articles-draft/${CIKK}.json`), false);
  assert.equal(t.files.get(`articles/${CIKK}.json`), eloElotte);
  const ujra = await cikkDraftElvet(t.f, { slug: CIKK });
  assert.equal(!ujra.ok && ujra.hiba, 'nincs_draft');
  const g = tar(GEP);
  g.files.set(`articles-draft/${CIKK}.json`, cikkJson(null));
  const gv = await cikkDraftElvet(g.f, { slug: CIKK });
  assert.equal(!gv.ok && gv.hiba, 'nem_tamogatott');
  assert.equal(g.files.has(`articles-draft/${CIKK}.json`), true);
});

test('CIKK 4.3 változáslista: csak a draftban eltérő mezők, a `publishAt` nem; draft nélkül üres', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson('2026-01-01T00:00:00Z'));
  assert.deepEqual(await cikkValtozasai(t.f, CIKK), { ok: true, sorok: [], draftVan: false });
  t.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Új cím'));
  const v = await cikkValtozasai(t.f, CIKK);
  assert.ok(v.ok);
  assert.deepEqual(
    v.ok ? v.sorok.map((s) => [s.mezo, s.regi, s.uj]) : null,
    [['title', 'Próba cikk', 'Új cím']],
  );
});

test('a tag-only draft is a change: the publish list names `tags`, and the draft is reported as existing', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson('2026-01-01T00:00:00Z'));
  const elo = JSON.parse(cikkJson('2026-01-01T00:00:00Z')) as Record<string, unknown>;
  t.files.set(`articles-draft/${CIKK}.json`, JSON.stringify({ ...elo, publishAt: null, tags: ['Tél'] }));
  const v = await cikkValtozasai(t.f, CIKK);
  assert.ok(v.ok && v.draftVan);
  assert.deepEqual(v.ok ? v.sorok.map((s) => s.mezo) : null, ['tags']);
  // a draft equal to the live article: no rows, but it exists (the pane's follower tests this, not the rows)
  t.files.set(`articles-draft/${CIKK}.json`, JSON.stringify({ ...elo, publishAt: null }));
  const u = await cikkValtozasai(t.f, CIKK);
  assert.deepEqual(u.ok ? [u.sorok.length, u.draftVan] : null, [0, true]);
});

test('CE-EN article-lifecycle success messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson('2026-01-01T00:00:00Z'));
  t.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Új cím'));
  const v = await cikkMuvelet({ ...t.f, lang: 'en' as const }, { fajta: 'kozzetetel', slug: CIKK, tervAzonosito: 'terv-1' });
  assert.ok(v.ok, JSON.stringify(v));
  assert.ok(typeof v.uzenet === 'string', 'uzenet undefined');
  assert.doesNotMatch(v.uzenet!, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'published not EN');

  const t2 = tar();
  t2.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Draft'));
  const d = await cikkDraftElvet({ ...t2.f, lang: 'en' as const }, { slug: CIKK, tervAzonosito: 'terv-2' });
  assert.ok(d.ok, JSON.stringify(d));
  assert.ok(typeof d.uzenet === 'string', 'uzenet undefined');
  assert.doesNotMatch(d.uzenet!, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'draftDiscarded not EN');
});

// `golive-waits-for-draft`: Élesítés shows the PUBLISHED document, so with a newer draft waiting it
// would put a stale article live. Both the immediate and the scheduled go-live are refused until the draft is gone.
test('GOLIVE-DRAFT-01 a go-live of an article with a waiting draft is refused and names Publikálás…; nothing is written', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  t.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Later title'));
  for (const idopont of [undefined, new Date(Date.now() + 86_400_000).toISOString()]) {
    const v = await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK, ...(idopont === undefined ? {} : { idopont }) });
    assert.equal(v.ok, false, JSON.stringify(v));
    assert.match(!v.ok ? v.uzenet : '', /Publikálás…/);
  }
  assert.equal(t.commitek(), 0);
  const en = await cikkMuvelet({ ...t.f, lang: 'en' as const }, { fajta: 'lathatova', slug: CIKK });
  assert.match(!en.ok ? en.uzenet : '', /waiting draft/);
});

// The scheduled go-live reads the site's state too: with no `oldal.json` the site is still being built.
test('GOLIVE-SCHEDULE-BUILDING: scheduling an article on a building site promises the visitor nothing', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  const v = await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK, idopont: new Date(Date.now() + 86_400_000).toISOString() });
  assert.ok(v.ok, JSON.stringify(v));
  assert.doesNotMatch(v.uzenet!, /láthatóvá a látogatónak/);
  assert.match(v.uzenet!, /„Épül” oldalt/);
});

test('GOLIVE-DRAFT-02 after Publikálás… the same go-live puts the later text live', async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  t.files.set(`articles-draft/${CIKK}.json`, cikkJson(null, 'Later title'));
  assert.equal((await cikkMuvelet(t.f, { fajta: 'kozzetetel', slug: CIKK })).ok, true);
  assert.equal((await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK })).ok, true);
  assert.match(t.files.get(`articles/${CIKK}.json`) ?? '', /Later title/);
});

test('HK-ARTICLE: publishing or activating an article with [KITÖLTENDŐ] is refused with zero commits', async () => {
  const t = tar();
  const dirty = JSON.stringify({ ...JSON.parse(cikkJson(null)), body: 'Törzs [KITÖLTENDŐ: határidő].' });
  t.files.set(`articles/${CIKK}.json`, dirty);
  t.files.set(`articles-draft/${CIKK}.json`, dirty);
  for (const fajta of ['kozzetetel', 'kozzetetel-elesites'] as const) {
    const r = await cikkMuvelet(t.f, { fajta, slug: CIKK });
    assert.equal(r.ok, false, fajta);
    assert.match(!r.ok ? r.uzenet : '', /KITÖLTENDŐ/);
  }
  t.files.delete(`articles-draft/${CIKK}.json`);
  const show = await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK });
  assert.equal(show.ok, false);
  assert.match(!show.ok ? show.uzenet : '', /KITÖLTENDŐ/);
  assert.equal(t.commitek(), 0);
});
