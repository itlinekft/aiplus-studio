import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import {
  ASSET_NAME_RE,
  MAX_ASSET_BYTES,
  PLATFORM_PAYLOAD_LIMIT_BYTES,
  assetNevUrlbol,
  decodeBase64Image,
  readAsset,
  saveAsset,
  sniffImageExt,
} from './assets.ts';

// SELFTEST — `studio-images` 1.1.

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const bajt = (s: string) => new TextEncoder().encode(s);
const tar = () => createDiskAssetStore(mkdtempSync(join(tmpdir(), 'itstudio-assets-')), 'elotag/');

test('ASSET-PLAFON a plafon a platform-korlát ALATT van', () => {
  assert.ok(MAX_ASSET_BYTES < PLATFORM_PAYLOAD_LIMIT_BYTES);
});

test('ASSET-SZIMAT az öt raszter felismerve; az SVG, a HTML és a csonka fejléc nem', () => {
  assert.equal(sniffImageExt(PNG), 'png');
  assert.equal(sniffImageExt(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(sniffImageExt(bajt('GIF89a')), 'gif');
  assert.equal(sniffImageExt(bajt('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(sniffImageExt(bajt('\0\0\0\x1cftypavif')), 'avif');
  assert.equal(sniffImageExt(bajt('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')), null);
  assert.equal(sniffImageExt(bajt('<!doctype html>')), null);
  assert.equal(sniffImageExt(PNG.slice(0, 4)), null);
});

test('ASSET-MENT a típus a SZIMATÉ: a név a bájtokból, prefix nélkül, visszaolvasható; a nagy és a nem-kép nem jut be', async () => {
  const t = tar();
  const v = await saveAsset(t, PNG);
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) return;
  assert.match(v.asset.name, ASSET_NAME_RE);
  assert.equal(v.asset.url, `/api/assets/${v.asset.name}`);
  assert.equal(v.asset.mimeType, 'image/png');
  assert.deepEqual((await readAsset(t, v.asset.name))?.data, PNG);
  assert.deepEqual(await saveAsset(t, bajt('<svg/>')), { ok: false, error: 'unsupported_type' });
  const nagy = new Uint8Array(MAX_ASSET_BYTES + 1);
  nagy.set(PNG);
  assert.deepEqual(await saveAsset(t, nagy), { ok: false, error: 'too_large' });
});

test('ASSET-NEV a cím csak a saját, formailag érvényes név; a tár a rossz névre nem is kérdeződik', async () => {
  const nev = `${'a'.repeat(64)}.png`;
  assert.equal(assetNevUrlbol(`/api/assets/${nev}`), nev);
  for (const rossz of ['/article-images/x.png', `/api/assets/${'a'.repeat(20)}.png`, `/api/assets/${'a'.repeat(64)}.svg`, `https://pelda.hu/api/assets/${nev}`, `/api/assets/../${nev}`]) {
    assert.equal(assetNevUrlbol(rossz), null, rossz);
  }
  let kerdezett = false;
  const figyelo = { read: async () => ((kerdezett = true), null), put: async () => '', exists: async () => false };
  assert.equal(await readAsset(figyelo, '../../etc/passwd'), null);
  assert.equal(kerdezett, false, 'a rossz névvel a tár kérdezve lett');
});

test('ASSET-B64 nyers és data-URL base64 dekódol; üres és nem-base64 bad_base64', () => {
  const b64 = Buffer.from(PNG).toString('base64');
  assert.deepEqual(decodeBase64Image(b64), { ok: true, data: new Uint8Array(PNG) });
  assert.deepEqual(decodeBase64Image(`data:image/png;base64,${b64.slice(0, 8)}\n${b64.slice(8)}`), { ok: true, data: new Uint8Array(PNG) });
  assert.deepEqual(decodeBase64Image(''), { ok: false, error: 'bad_base64' });
  assert.deepEqual(decodeBase64Image('nem base64!'), { ok: false, error: 'bad_base64' });
});
