import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { saveAsset } from './assets.ts';
import { kepElhelyez } from './kep-elhelyezes.ts';
import { setImageAlt } from './media-list.ts';
import { kepSlotok } from './lap-kep.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import { ruleListKey, type RuleListKind } from './rule-lists.ts';
import type { Subject } from './types.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `studio-images` 3.4. Valódi tár-lap (solution-prose-szal), valódi PNG.

const UT = 'megoldasok/tartalom-agentekkel';
const PNG = new Uint8Array(readFileSync(new URL('./__fixtures__/kepek/13x7.png', import.meta.url)));
const GEP: Subject = {
  origin: 'machine',
  editor: { id: 'g-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'szerkeszto', status: 'active', tokenVersion: 1, secrets: [] },
};

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-elhelyez-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  for (const l of ['hu', 'en']) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(gyoker, `nav.${l}.json`));
  mkdirSync(join(gyoker, 'pages-draft'));
  const store = createFileStore(gyoker);
  const kepDir = join(gyoker, '.assets');
  const assets = createDiskAssetStore(kepDir);
  const f = { store, assets, subject: GEP, audit: { backend: createMemoryAuditBackend() } };
  const kepek = () => (existsSync(kepDir) ? readdirSync(kepDir) : []);
  return { store, assets, f, kepek, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}
const kulcs = (dir: string, l: string) => `${dir}/${UT.replaceAll('/', '__')}.${l}.json`;
const olvas = async (k: ReturnType<typeof kornyezet>, key: string) => {
  const d = await k.store.read(key);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};
async function slot(k: ReturnType<typeof kornyezet>): Promise<string> {
  const s = kepSlotok((await olvas(k, kulcs('pages', 'hu')))!).find((x) => x.blokkTipus === 'solution-prose');
  assert.ok(s);
  return s.ut;
}

test('ELH-OK a feltöltött kép a slotba kerül, MÉRT mérettel, a DRAFTBA; a publikált lap nem változik', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const field = await slot(k);
    const publikaltElotte = JSON.stringify(await olvas(k, kulcs('pages', 'hu')));
    const v = await kepElhelyez(k.f, { path: UT, field, imageUrl: a.asset.url, alt: 'Piros téglalap' });
    assert.ok(v.ok, JSON.stringify(v));
    if (!v.ok) return;
    assert.deepEqual([v.width, v.height, v.replaced], [13, 7, false]);
    const draft = JSON.stringify(await olvas(k, kulcs('pages-draft', 'hu')));
    assert.ok(draft.includes(`"url":"${a.asset.url}"`) && draft.includes('"szelesseg":13') && draft.includes('"alt":"Piros téglalap"'));
    assert.equal(JSON.stringify(await olvas(k, kulcs('pages', 'hu'))), publikaltElotte, 'a publikált lap változott');
    const ujra = await kepElhelyez(k.f, { path: UT, field, imageUrl: a.asset.url, alt: 'Csere' });
    assert.ok(ujra.ok && ujra.replaced, 'a második elhelyezés nem cserének látszik');
  } finally {
    k.takarit();
  }
});

test('ELH-SLOT rossz mezőre no_such_slot a slot-listával, és a base64 bájt sem kerül a tárba (nincs árva kép)', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const v = await kepElhelyez(k.f, { path: UT, field: 'nincs.kep', imageBase64: Buffer.from(PNG).toString('base64'), alt: 'x' });
    assert.equal(!v.ok && v.error, 'no_such_slot');
    assert.ok(!v.ok && (v.slots ?? []).length > 0);
    assert.deepEqual(k.kepek(), [], 'árva kép keletkezett');
  } finally {
    k.takarit();
  }
});

test('ELH-URL kitalált saját út, nem létező asset és külső cím — bad_url, írás nélkül', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const field = await slot(k);
    for (const imageUrl of ['/article-images/kitalalt.png', `/api/assets/${'e'.repeat(64)}.png`, 'https://pelda.hu/kep.png']) {
      const v = await kepElhelyez(k.f, { path: UT, field, imageUrl, alt: 'x' });
      assert.equal(!v.ok && v.error, 'bad_url', imageUrl);
    }
    assert.equal(await olvas(k, kulcs('pages-draft', 'hu')), null, 'draft keletkezett');
  } finally {
    k.takarit();
  }
});

test('ELH-B64 a soron belüli PNG tárolódik és elhelyeződik; a mérhetetlen kép meret_ismeretlen, a lap nem változik', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const field = await slot(k);
    const v = await kepElhelyez(k.f, { path: UT, field, imageBase64: Buffer.from(PNG).toString('base64'), alt: 'Soron belül', temporary: true });
    assert.ok(v.ok, JSON.stringify(v));
    assert.equal(k.kepek().length, 1);
    assert.ok(JSON.stringify(await olvas(k, kulcs('pages-draft', 'hu'))).includes('"ideiglenes":true'));
    const csonka = new Uint8Array(PNG.slice(0, 24));
    csonka.set([0, 0, 0, 0], 12); // az IHDR helye elrontva: a szimat PNG-t lát, a méret nem mérhető
    const m = await kepElhelyez(k.f, { path: UT, field, imageBase64: Buffer.from(csonka).toString('base64'), alt: 'x' });
    assert.equal(!m.ok && m.error, 'meret_ismeretlen');
    assert.match(!m.ok ? (m.assetUrl ?? '') : '', /^\/api\/assets\//);
  } finally {
    k.takarit();
  }
});

test('ELH-FORRAS két forrás, forrás nélkül, üres alt, ismeretlen nyelv — bad_request', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const field = await slot(k);
    const b64 = Buffer.from(PNG).toString('base64');
    for (const keres of [
      { path: UT, field, imageUrl: '/api/assets/x', imageBase64: b64, alt: 'x' },
      { path: UT, field, alt: 'x' },
      { path: UT, field, imageBase64: b64, alt: '   ' },
      { path: UT, field, imageBase64: b64, alt: 'x', locale: 'de' },
    ]) {
      const v = await kepElhelyez(k.f, keres);
      assert.equal(!v.ok && v.error, 'bad_request', JSON.stringify(keres).slice(0, 80));
    }
    assert.deepEqual(k.kepek(), []);
  } finally {
    k.takarit();
  }
});

test('ELH-ALT media-list 3.2: without alt the stored alt is used, a given alt wins, neither is refused unwritten', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const field = await slot(k);
    const b64 = Buffer.from(PNG).toString('base64');
    for (const keres of [{ path: UT, field, imageUrl: a.asset.url }, { path: UT, field, imageBase64: b64 }]) {
      const v = await kepElhelyez(k.f, keres);
      assert.equal(!v.ok && v.error, 'bad_request', JSON.stringify(keres).slice(0, 80));
      assert.match(!v.ok ? v.message : '', /studio_set_image_alt/, 'the refusal names the second way out');
    }
    assert.equal(await olvas(k, kulcs('pages-draft', 'hu')), null, 'a refused placement wrote a draft');
    assert.equal(k.kepek().length, 1, 'a refused inline upload stored its bytes');
    const s = await setImageAlt({ ...k.f, lang: 'hu' }, { image: a.asset.url, alt: 'Tárolt leírás' });
    assert.ok(s.ok, JSON.stringify(s));
    const v = await kepElhelyez(k.f, { path: UT, field, imageUrl: a.asset.url });
    assert.ok(v.ok, JSON.stringify(v));
    assert.ok(JSON.stringify(await olvas(k, kulcs('pages-draft', 'hu'))).includes('"alt":"Tárolt leírás"'));
    const w = await kepElhelyez(k.f, { path: UT, field, imageUrl: a.asset.url, alt: 'Saját szöveg' });
    assert.ok(w.ok, JSON.stringify(w));
    const draft = JSON.stringify(await olvas(k, kulcs('pages-draft', 'hu')));
    assert.ok(draft.includes('"alt":"Saját szöveg"') && !draft.includes('Tárolt leírás'), 'the given alt did not win');
  } finally {
    k.takarit();
  }
});

test('KE-EN image-place error messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const { resolveCopy } = await import('../copy-resolver.ts');
  const keys = [
    'mcp.imagePlace.oneSourceRequired', 'mcp.imagePlace.altRequired', 'mcp.imagePlace.altMissing', 'mcp.imagePlace.badLocale',
    'mcp.imagePlace.noPage', 'mcp.imagePlace.noSlot', 'mcp.imagePlace.badUrl',
    'mcp.imagePlace.badBase64', 'mcp.imagePlace.tooLarge', 'mcp.imagePlace.unsupportedType',
    'mcp.imagePlace.unknownSize', 'mcp.imagePlace.draftConflict',
  ] as const;
  const vars: Record<string, Record<string, string>> = {
    'mcp.imagePlace.badLocale': { locale: 'xx', locales: 'hu, en' },
    'mcp.imagePlace.noPage': { path: '/test', locale: 'en' },
    'mcp.imagePlace.noSlot': { field: 'img' },
  };
  for (const key of keys) {
    const msg = resolveCopy(key, vars[key] ?? {}, 'en');
    assert.doesNotMatch(msg, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `${key} not EN: ${msg}`);
  }
});

test('ELH-NEV per-tenant: a named client in the alt is placed with a warning, never the name', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const nev = 'Éjféli Bagoly Kft.';
    const lista = (kind: RuleListKind, bejegyzesek: string[]) => ({
      op: 'put' as const,
      path: ruleListKey(kind),
      bytes: new TextEncoder().encode(JSON.stringify({ lista: kind, bejegyzesek: bejegyzesek.map((szoveg) => ({ szoveg, hozzaadta: 'Admin', mikor: '2026-01-01' })) })),
    });
    await k.store.commit(
      [
        lista('nevesitett-ugyfelek', [nev]),
        lista('jovahagyott-referenciak', []),
        lista('tiltott-fordulatok', []),
        { op: 'put', path: PLUGIN_VERZIO_UT, bytes: new TextEncoder().encode(JSON.stringify({ verzio: '0.1.0', path: 'per-tenant' })) },
      ],
      { message: 'lists', expectedVersion: await k.store.head() },
    );
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const v = await kepElhelyez({ ...k.f, selfHosted: false }, { path: UT, field: await slot(k), imageUrl: a.asset.url, alt: `Az ${nev} irodája` });
    assert.ok(v.ok, JSON.stringify(v));
    if (!v.ok) return;
    assert.deepEqual(v.warnings?.map((w) => [w.code, w.field, w.count]), [['named_client', 'alt', 1]]);
    assert.ok(!JSON.stringify(v.warnings).includes('Éjféli'), 'the warning echoes the name');
  } finally {
    k.takarit();
  }
});
