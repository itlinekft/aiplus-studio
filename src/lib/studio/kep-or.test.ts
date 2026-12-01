import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { saveAsset } from './assets.ts';
import { irKepAtLapba, kepMezok, kepSlotok } from './lap-kep.ts';
import { kepekOre } from './kep-or.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { mentLapot, type MentesFuggosegek } from './lap-mentes.ts';
import type { Subject } from './types.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `studio-images` 3.3. A valódi tár-lap egy eldobható tárban, valódi PNG-vel.

const UT = 'megoldasok/tartalom-agentekkel';
const PNG = new Uint8Array(readFileSync(new URL('./__fixtures__/kepek/13x7.png', import.meta.url)));
const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

function kornyezet(kepTarral = true) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-kepor-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  for (const l of ['hu', 'en']) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(gyoker, `nav.${l}.json`));
  mkdirSync(join(gyoker, 'pages-draft'));
  const store = createFileStore(gyoker);
  const assets = createDiskAssetStore(join(gyoker, '.assets'));
  const f: MentesFuggosegek = { store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() }, ...(kepTarral ? { assets } : {}) };
  return { store, assets, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const olvas = async (k: ReturnType<typeof kornyezet>, kulcs: string) => {
  const d = await k.store.read(kulcs);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};

async function kepesLap(k: ReturnType<typeof kornyezet>, kep: TartalomKep): Promise<PageDocument> {
  const lap = (await olvas(k, `pages/${UT.replaceAll('/', '__')}.hu.json`))!;
  const slot = kepSlotok(lap).find((s) => s.blokkTipus === 'solution-prose');
  assert.ok(slot, 'a próbalapon nincs solution-prose slot');
  const v = irKepAtLapba(lap, slot.ut, kep);
  assert.ok(v.ok);
  return v.ok ? v.lap : lap;
}

test('KEPOR-MENT a létező, mért, alt-os kép a draftba kerül', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const a = await saveAsset(k.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const lap = await kepesLap(k, { url: a.asset.url, szelesseg: 13, magassag: 7, alt: 'Piros téglalap', forras: 'feltoltes' });
    const v = await mentLapot(k.f, { lap, locale: 'hu', expectedVersion: await k.store.head() });
    assert.ok(v.ok, JSON.stringify(v));
    const draft = await olvas(k, `pages-draft/${UT.replaceAll('/', '__')}.hu.json`);
    assert.ok(JSON.stringify(draft).includes(a.asset.url), 'a kép nem került a draftba');
  } finally {
    k.takarit();
  }
});

test('KEPOR-ELUTASIT kitalált út, nem létező asset, üres alt — mentes_sikertelen a mező útjával, és NINCS írás', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = await k.store.head();
    const esetek: [TartalomKep, RegExp][] = [
      [{ url: '/article-images/kitalalt.png', szelesseg: 13, magassag: 7, alt: 'x', forras: 'f' }, /kép-mező érvénytelen/],
      [{ url: `/api/assets/${'c'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'x', forras: 'f' }, /nincs a tárban/],
      [{ url: `/api/assets/${'c'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: ' ', forras: 'f' }, /kép-mező érvénytelen/],
    ];
    for (const [kep, minta] of esetek) {
      const lap = await kepesLap(k, kep);
      const v = await mentLapot(k.f, { lap, locale: 'hu', expectedVersion: fej });
      assert.equal(!v.ok && v.hiba, 'mentes_sikertelen', JSON.stringify(v));
      assert.match(!v.ok ? v.uzenet : '', minta);
      assert.match(!v.ok ? v.uzenet : '', /\.kep/, 'az üzenet nem nevezi meg a mezőt');
    }
    assert.equal((await k.store.head()).oid, fej.oid, 'írás történt');
  } finally {
    k.takarit();
  }
});

test('KEPOR-ZART kép-tár nélkül a képes lap NEM menthető; a kép nélküli igen (a régi hívók nem törnek)', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet(false);
  try {
    const lap = await kepesLap(k, { url: `/api/assets/${'d'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'x', forras: 'f' });
    const v = await mentLapot(k.f, { lap, locale: 'hu', expectedVersion: await k.store.head() });
    assert.match(!v.ok ? v.uzenet : '', /nem kapott kép-tárat/);
    const sima = (await olvas(k, `pages/${UT.replaceAll('/', '__')}.hu.json`))!;
    assert.ok((await mentLapot(k.f, { lap: sima, locale: 'hu', expectedVersion: await k.store.head() })).ok);
  } finally {
    k.takarit();
  }
});

test('IMAGE-GUARD-EN: the refusal sentences are English, and the Hungarian is pinned byte for byte', async () => {
  const kepes = { blocks: [{ id: 'b1', type: 'x', props: { kep: { url: 'nem-asset' } } }] } as unknown as PageDocument;
  const mezok = kepMezok(kepes);
  assert.ok(mezok.length > 0, 'the probe page carries an image field');
  const hu = await kepekOre(kepes, undefined, 'hu');
  const en = await kepekOre(kepes, undefined, 'en');
  assert.match(String(hu), /^A\(z\) b1\.kep kép-mező érvénytelen: \/api\/assets\/<név> cím, pozitív egész méret, nem üres alt és forrás kell\.$/);
  assert.match(String(en), /^The b1\.kep image field is invalid: a \/api\/assets\/<name> URL/);
  assert.doesNotMatch(String(en), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.equal(resolveCopy('mcp.imageGuard.noStore', {}, 'hu'), 'A lap képet visz, de a mentés nem kapott kép-tárat — ellenőrizetlen képet nem mentünk.');
  assert.doesNotMatch(resolveCopy('mcp.imageGuard.noStore', {}, 'en'), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.equal(resolveCopy('mcp.imageGuard.notInStore', { ut: 'p', nev: 'a.png' }, 'hu'), 'A(z) p képe nincs a tárban (a.png) — előbb töltsd fel (create_image_upload).');
  assert.match(resolveCopy('mcp.imageGuard.notInStore', { ut: 'p', nev: 'a.png' }, 'en'), /^The image in p is not in the store \(a\.png\)/);
});
