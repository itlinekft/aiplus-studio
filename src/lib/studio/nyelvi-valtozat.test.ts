import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { EditorRole, Subject, SubjectOrigin } from './types.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { nyelviValtozat, nyelviValtozatKiut, nyelviValtozatKovetkezoLepes, singleLocaleRefusal } from './nyelvi-valtozat.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// A nyelvi változat KÉT nyelvet feltételez; egy csak-magyar bérlőn (D12) KIHAGYVA — kimondva.
const CSAK_KETNYELVU_BERLON = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

// SELFTEST — `page-read-create` 3.2. A valódi tár-lapok; a `CSAK_HU` lap angol változata törölve.

const CSAK_HU = 'megoldasok/gyartoszoftver';
const KETNYELVU = 'megoldasok/becsles';
const kulcs = (ut: string, l: string) => `pages/${ut.replaceAll('/', '__')}.${l}.json`;

const alany = (origin: SubjectOrigin = 'human', role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-1`, kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

async function kornyezet(subject: Subject = alany()) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-nyv-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  const store = createFileStore(gyoker);
  await store.commit([{ op: 'delete', path: kulcs(CSAK_HU, 'en') }], { message: 'seed: csak hu' });
  const f: MentesFuggosegek = { store, subject, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const olvas = async (s: ContentStore, k: string): Promise<PageDocument | null> => {
  const d = await s.read(k);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};

test('NYV-TERV a terv NEM ír; a sorok és a figyelmeztetés kimondja: rejtetten, a hu szövegével', { skip: TEST_STORE_SKIP || CSAK_KETNYELVU_BERLON.skip }, async () => {
  const k = await kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await nyelviValtozat(k.f, { utak: [`/${CSAK_HU}`], nyelvek: ['en'] });
    assert.ok(e.ok && e.fazis === 'terv', JSON.stringify(e));
    if (!e.ok || e.fazis !== 'terv') return;
    assert.equal((await k.store.head()).oid, fej, 'a terv írt');
    assert.equal(await olvas(k.store, kulcs(CSAK_HU, 'en')), null);
    assert.deepEqual(e.terv.sorok.map((s) => [s.ut, s.nyelv, s.forrasNyelv]), [[CSAK_HU, 'en', 'hu']]);
    assert.match(e.terv.figyelmeztetes, /REJTETTEN/);
    assert.ok(e.terv.figyelmeztetes.includes(`/${CSAK_HU} (en)`), 'a figyelmeztetés nem nevezi meg, MI jön létre');
    assert.match(nyelviValtozatKovetkezoLepes(e), /tervAzonosito/);
  } finally {
    k.takarit();
  }
});

test('NYV-ALKALMAZ azonosítóval: az en változat rejtetten, a hu szövegével; a második alkalmazás elavult', { skip: TEST_STORE_SKIP || CSAK_KETNYELVU_BERLON.skip }, async () => {
  const k = await kornyezet(alany('machine'));
  try {
    const t = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek: ['en'] });
    assert.ok(t.ok && t.fazis === 'terv');
    if (!t.ok || t.fazis !== 'terv') return;
    const a = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek: ['en'], tervAzonosito: t.tervAzonosito });
    assert.ok(a.ok && a.fazis === 'alkalmazva', JSON.stringify(a));
    const en = await olvas(k.store, kulcs(CSAK_HU, 'en'));
    const hu = await olvas(k.store, kulcs(CSAK_HU, 'hu'));
    assert.ok(en, 'nincs en változat');
    assert.equal(en.publishAt, null, 'a változat nem rejtett');
    assert.deepEqual(en.blocks, hu?.blocks, 'a szöveg nem a hu-é');
    const ujra = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek: ['en'], tervAzonosito: t.tervAzonosito });
    assert.ok(!ujra.ok);
  } finally {
    k.takarit();
  }
});

test('NYV-FOGLALT egy létező változat az EGÉSZ kérést viszi: a szabad sem íródik', { skip: TEST_STORE_SKIP || CSAK_KETNYELVU_BERLON.skip }, async () => {
  const k = await kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await nyelviValtozat(k.f, { utak: [CSAK_HU, KETNYELVU], nyelvek: ['en'] });
    assert.ok(!e.ok);
    assert.equal(!e.ok && e.kod, 'foglalt-valtozat');
    assert.match(!e.ok ? e.hiba : '', new RegExp(`/${KETNYELVU} \\(en\\)`));
    assert.equal((await k.store.head()).oid, fej);
    assert.equal(nyelviValtozatKiut('foglalt-valtozat').length > 0, true);
  } finally {
    k.takarit();
  }
});

test('NYV-ELAVULT a forrás a terv után változott: elavult-terv ÚJ azonosítóval, semmi nem íródik', { skip: TEST_STORE_SKIP || CSAK_KETNYELVU_BERLON.skip }, async () => {
  const k = await kornyezet();
  try {
    const t = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek: ['en'] });
    assert.ok(t.ok && t.fazis === 'terv');
    if (!t.ok || t.fazis !== 'terv') return;
    const hu = (await olvas(k.store, kulcs(CSAK_HU, 'hu')))!;
    await k.store.commit([{ op: 'put', path: kulcs(CSAK_HU, 'hu'), bytes: new TextEncoder().encode(JSON.stringify({ ...hu, templateLabel: 'más' })) }], { message: 'közben' });
    const a = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek: ['en'], tervAzonosito: t.tervAzonosito });
    assert.ok(!a.ok);
    assert.equal(!a.ok && a.kod, 'elavult-terv');
    assert.ok(!a.ok && a.tervAzonosito && a.tervAzonosito !== t.tervAzonosito);
    assert.equal(await olvas(k.store, kulcs(CSAK_HU, 'en')), null);
  } finally {
    k.takarit();
  }
});

test('NYV-KERES jog, üres/alap/ismeretlen nyelv, nem létező lap — nevesítve, írás nélkül', { skip: TEST_STORE_SKIP || CSAK_KETNYELVU_BERLON.skip }, async () => {
  const sz = await kornyezet(alany('human', 'szerkeszto'));
  try {
    const e = await nyelviValtozat(sz.f, { utak: [CSAK_HU], nyelvek: ['en'] });
    assert.equal(!e.ok && e.kod, 'nincs-jog');
  } finally {
    sz.takarit();
  }
  const k = await kornyezet();
  try {
    for (const nyelvek of [[], ['hu'], ['de']]) {
      const e = await nyelviValtozat(k.f, { utak: [CSAK_HU], nyelvek });
      assert.equal(!e.ok && e.kod, 'ervenytelen-keres', JSON.stringify(nyelvek));
    }
    const nincs = await nyelviValtozat(k.f, { utak: ['nincs/ilyen'], nyelvek: ['en'] });
    assert.equal(!nincs.ok && nincs.kod, 'nincs-lap');
  } finally {
    k.takarit();
  }
});

test('NV-EN the language-version texts resolve in both AI-surface languages; Hungarian is the old sentence', async () => {
  const { mcpNext } = await import('./mcp-copy.ts');
  const hu = mcpNext('languageVersion.created', { count: 2, base: 'hu' }, 'hu');
  assert.equal(hu, 'Létrejött 2 nyelvi változat, REJTETTEN, a(z) hu szövegével. Fordítsd le, majd Publikálás… és Élesítés.');
  const en = mcpNext('languageVersion.created', { count: 2, base: 'hu' }, 'en');
  assert.equal(en, 'Created 2 language version(s), HIDDEN, with the hu text. Translate them, then Publish… and Go live.');
  for (const k of ['planWarning', 'planNext', 'createdNext', 'exists', 'noPermissionNext']) {
    const t = mcpNext(`languageVersion.${k}`, { count: 1, base: 'hu', versions: '/a (en)' }, 'en');
    assert.doesNotMatch(t, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]|languageVersion/, t);
  }
});

test('NYV-EGYNYELVŰ on each line the one-language refusal names the content tool before the code step, and no file', () => {
  const lines = [
    { env: { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt' }, step: /Claude Code/ },
    { env: {}, step: { hu: /üzemeltetőjének/, en: /site's operator/ } },
  ];
  for (const lang of ['hu', 'en'] as const) {
    for (const { env, step } of lines) {
      const sentence = singleLocaleRefusal('hu', env, lang);
      const tool = sentence.indexOf('studio_prepare_site_language');
      const code = sentence.search(step instanceof RegExp ? step : step[lang]);
      assert.ok(tool >= 0 && code > tool, `${lang}: ${sentence}`);
      assert.doesNotMatch(sentence, /nyelvek\.ts|berlo\.json/, lang);
    }
  }
});
