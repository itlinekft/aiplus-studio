import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import { MAX_ASSET_BYTES } from './assets.ts';
import { feltoltes, type FeltoltesFuggosegek } from './feltoltes.ts';
import type { Subject } from './types.ts';
import { createUploadTicket } from './upload-ticket.ts';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs: string[] = [];
const makeTmpDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

// SELFTEST — `studio-images` 2.2. Valódi `Request` + multipart, eldobható lemezes tár.

const TITOK = 'feltoltes-teszt-titok-0123456789abcdef';
const PNG = new Uint8Array(readFileSync(new URL('./__fixtures__/kepek/13x7.png', import.meta.url)));
const EMBER: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'szerkeszto', status: 'active', tokenVersion: 1, secrets: [] },
};

function kornyezet(alany: Subject | null = null) {
  const dir = makeTmpDir('itstudio-feltolt-');
  let kapuHivas = 0;
  const f: FeltoltesFuggosegek = {
    assets: createDiskAssetStore(dir),
    titok: TITOK,
    kapu: async () => {
      kapuHivas += 1;
      if (alany === null) throw new Error('nincs alany');
      return alany;
    },
    kapuHiba: () => new Response('401', { status: 401 }),
  };
  return { f, fajlok: () => readdirSync(dir), kapuHivas: () => kapuHivas };
}

function keres(opciok: { bearer?: string; fajl?: Blob; mezok?: Record<string, string> }): Request {
  const urlap = new FormData();
  if (opciok.fajl) urlap.set('file', opciok.fajl, 'kep.png');
  for (const [k, v] of Object.entries(opciok.mezok ?? {})) urlap.set(k, v);
  return new Request('http://localhost/api/studio/assets', {
    method: 'POST',
    body: urlap,
    headers: opciok.bearer ? { authorization: `Bearer ${opciok.bearer}` } : {},
  });
}

const jegy = async () => (await createUploadTicket(TITOK, 'http://localhost'))!.ticket;

test('FELT-JEGY jeggyel a kép tárolódik, a válasz a saját címet adja; a jegy UTÁNA elég', async () => {
  const k = kornyezet();
  const t = await jegy();
  const v = await feltoltes(keres({ bearer: t, fajl: new Blob([PNG], { type: 'image/png' }) }), k.f);
  assert.equal(v.status, 200);
  const torzs = (await v.json()) as { ok: boolean; asset: { name: string; url: string; mimeType: string; bytes: number } };
  assert.equal(torzs.asset.url, `/api/assets/${torzs.asset.name}`);
  assert.equal(torzs.asset.bytes, PNG.byteLength);
  assert.deepEqual(k.fajlok(), [torzs.asset.name]);
  assert.equal(k.kapuHivas(), 0, 'jegy mellett a munkamenet-kapu is futott');
  const ujra = await feltoltes(keres({ bearer: t, fajl: new Blob([PNG]) }), k.f);
  assert.equal(ujra.status, 401, 'az elköltött jegy újra átment');
});

test('FELT-MIME a PNG-nek hazudott SVG 415, a tárba semmi; a jegy NEM ég el', async () => {
  const k = kornyezet();
  const t = await jegy();
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/png' });
  const v = await feltoltes(keres({ bearer: t, fajl: svg }), k.f);
  assert.equal(v.status, 415);
  assert.deepEqual(k.fajlok(), []);
  assert.equal((await feltoltes(keres({ bearer: t, fajl: new Blob([PNG]) }), k.f)).status, 200, 'a MIME-hiba elégette a jegyet');
});

test('FELT-MERET a plafon fölötti fájl 413, tárolás nélkül', async () => {
  const k = kornyezet();
  const nagy = new Uint8Array(MAX_ASSET_BYTES + 1);
  nagy.set(PNG);
  const v = await feltoltes(keres({ bearer: await jegy(), fajl: new Blob([nagy]) }), k.f);
  assert.equal(v.status, 413);
  assert.deepEqual(k.fajlok(), []);
});

test('FELT-KAPU jegy nélkül a munkamenet-kapu dönt: alany nélkül a kapu válasza, alannyal tárolás', async () => {
  const nincs = kornyezet(null);
  assert.equal((await feltoltes(keres({ fajl: new Blob([PNG]) }), nincs.f)).status, 401);
  assert.equal(nincs.kapuHivas(), 1);
  assert.deepEqual(nincs.fajlok(), []);
  // Hamis bearer sem jegy: a kapuhoz kerül (és ott bukik).
  assert.equal((await feltoltes(keres({ bearer: 'hamis.jegy', fajl: new Blob([PNG]) }), nincs.f)).status, 401);
  const van = kornyezet(EMBER);
  assert.equal((await feltoltes(keres({ fajl: new Blob([PNG]) }), van.f)).status, 200);
});

test('FELT-CSAK-BAJT a `slug` mező elutasítva (a feltöltés nem helyez el); üres és hiányzó fájl 400', async () => {
  const k = kornyezet(EMBER);
  const slug = await feltoltes(keres({ fajl: new Blob([PNG]), mezok: { slug: 'valami-cikk' } }), k.f);
  assert.equal(slug.status, 400);
  assert.match(((await slug.json()) as { message: string }).message, /CSAK bájtot/);
  assert.equal((await feltoltes(keres({ fajl: new Blob([]) }), k.f)).status, 400);
  assert.equal((await feltoltes(keres({}), k.f)).status, 400);
  assert.deepEqual(k.fajlok(), []);
});

test('FELT-EN upload error messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const k = kornyezet(EMBER);
  const f = { ...k.f, lang: 'en' as const };
  const slug = await feltoltes(keres({ fajl: new Blob([PNG]), mezok: { slug: 'x' } }), f);
  const slugMsg = ((await slug.json()) as { message: string }).message;
  assert.doesNotMatch(slugMsg, HU_ACCENT, 'slugRejected not EN');
  const ures = await feltoltes(keres({}), f);
  const uresMsg = ((await ures.json()) as { message: string }).message;
  assert.doesNotMatch(uresMsg, HU_ACCENT, 'emptyFile not EN');
});
