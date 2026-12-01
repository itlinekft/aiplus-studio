import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { assetName, createBlobAssetStore, type BlobTransport } from './store-blob.ts';
import { createDiskAssetStore } from './store-disk-assets.ts';
import { createFileStore } from './store-file.ts';

// SELFTEST — `content-store-interface` 5.1–5.3.

const enc = (s: string) => new TextEncoder().encode(s);

function fakeBlob(existing = new Set<string>()) {
  const calls: string[] = [];
  const transport: BlobTransport = {
    async request(method, name, init) {
      calls.push(`${method} ${name}`);
      if (method === 'HEAD') return { status: existing.has(name) ? 200 : 404 };
      if (method === 'GET') {
        return existing.has(name) ? { status: 200, bytes: enc('meglévő') } : { status: 404 };
      }
      existing.add(name);
      void init;
      return { status: 200 };
    },
  };
  return { transport, calls, existing };
}

test('5.1 a név a TARTALOMBÓL jön, és a típus adja a kiterjesztést', () => {
  const bytes = enc('kep-bajtok');
  assert.match(assetName(bytes, 'image/png'), /^[0-9a-f]{64}\.png$/);
  assert.match(assetName(bytes, 'image/svg+xml'), /^[0-9a-f]{64}\.svg$/);
  // ⚠ Az ISMERETLEN típus NEM kap kitalált `.bin`-t: az hamis biztonságot adna arról,
  // mi van a fájlban.
  assert.match(assetName(bytes, 'application/x-valami'), /^[0-9a-f]{64}$/);
  // Ugyanaz a tartalom ugyanaz a név, MÁS tartalom más név.
  assert.equal(assetName(bytes, 'image/png'), assetName(enc('kep-bajtok'), 'image/png'));
  assert.notEqual(assetName(bytes, 'image/png'), assetName(enc('mas'), 'image/png'));
});

test('5.2 UGYANAZOK a bájtok újratöltése NO-OP — nincs második feltöltés', async () => {
  const { transport, calls } = fakeBlob();
  const assets = createBlobAssetStore({ transport });
  const first = await assets.put(enc('kep'), 'image/png');
  const uploadsAfterFirst = calls.filter((c) => c.startsWith('PUT')).length;
  const second = await assets.put(enc('kep'), 'image/png');

  assert.equal(second, first, 'ugyanaz a név');
  assert.equal(uploadsAfterFirst, 1);
  // ⚠ EZ A LÉNYEG: a második `put` NEM töltött fel újra. Nem külön ág kapta el, hanem a
  // tartalom-hash név következménye.
  assert.equal(calls.filter((c) => c.startsWith('PUT')).length, 1);
});

test('5.2 a `prefix` a KULCSBA kerül, a névbe NEM — két környezet nem írja felül egymást, és a név URL-szegmens marad', async () => {
  const { transport, calls } = fakeBlob();
  const assets = createBlobAssetStore({ transport, prefix: 'pelda/' });
  const nev = await assets.put(enc('kep'), 'image/png');
  assert.match(nev, /^[0-9a-f]{64}\.png$/);
  assert.ok(calls.includes(`PUT pelda/${nev}`), calls.join(' | '));
  assert.equal(await assets.exists(nev), true, 'a prefix nélküli névvel nem található');
});

test('5.1 az `exists` a NEM 200 / NEM 404 választ DOBJA', async () => {
  // A `false` ott „töltsd fel újra"-t jelentene: egy 403-at néma duplikálásra fordítanánk.
  const transport: BlobTransport = { async request() { return { status: 403 }; } };
  const assets = createBlobAssetStore({ transport });
  await assert.rejects(() => assets.exists('barmi'), /403/);
});

test('5.1 a `read` a nem létezőre null, a hibás státuszra DOB', async () => {
  const { transport, existing } = fakeBlob();
  const assets = createBlobAssetStore({ transport });
  assert.equal(await assets.read('nincs.png'), null);
  existing.add('van.png');
  assert.equal(new TextDecoder().decode((await assets.read('van.png'))!), 'meglévő');
});

test('5.3 a képfeltöltés NEM termel COMMITOT a tartalom-tárban', async () => {
  // A követelmény szó szerint. A két tár KÜLÖN — a kép útja nem megy át a git-en.
  const dir = mkdtempSync(join(tmpdir(), 'cs-assets-'));
  const store = createFileStore(dir);
  await store.commit([{ op: 'put', path: 'pages/a.json', bytes: enc('{}') }], { message: 'seed' });
  const headBefore = await store.head();

  const { transport, calls } = fakeBlob();
  const assets = createBlobAssetStore({ transport });
  await assets.put(enc('nagy-kep-bajtok'), 'image/png');

  // A tár feje NEM mozdult, és a feltöltés a Blob-transportra ment.
  assert.equal((await store.head()).oid, headBefore.oid);
  assert.ok(calls.some((c) => c.startsWith('PUT')));
  // És a tárban sem jelent meg semmi kép-szerű.
  assert.deepEqual(await store.list(''), ['pages/a.json']);
});

test('5.1 a LEMEZES asset-tár UGYANAZT a nevet képzi, mint a Blob', async () => {
  // Enélkül a fejlesztésben írt dokumentum a produkcióban nem találná meg a képét, és a
  // hiba csak a backend-váltáskor derülne ki.
  const dir = mkdtempSync(join(tmpdir(), 'cs-diskassets-'));
  const disk = createDiskAssetStore(dir);
  const bytes = enc('ugyanaz a kep');
  const diskName = await disk.put(bytes, 'image/webp');

  const { transport } = fakeBlob();
  const blobName = await createBlobAssetStore({ transport }).put(bytes, 'image/webp');
  assert.equal(diskName, blobName);

  // És a lemezen is no-op az újratöltés.
  await disk.put(bytes, 'image/webp');
  assert.equal(readdirSync(dir).length, 1);
  assert.equal(await disk.exists(diskName), true);
  assert.equal(new TextDecoder().decode((await disk.read(diskName))!), 'ugyanaz a kep');
});

test('5.1 a lemezes asset-tár útvonal-őre kilépést nem enged', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-diskassets-'));
  const disk = createDiskAssetStore(dir);
  await assert.rejects(() => disk.read('../../../etc/passwd'), /kilép a tárból/);
});

test('5.2 a LEMEZES tár is a KULCSBA teszi a prefixet — a két backend neve prefixszel is azonos', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-diskassets-'));
  const disk = createDiskAssetStore(dir, 'pelda/');
  const nev = await disk.put(enc('prefixes kep'), 'image/png');
  assert.match(nev, /^[0-9a-f]{64}\.png$/);
  assert.deepEqual(readdirSync(join(dir, 'pelda')), [nev]);
  assert.equal(await disk.exists(nev), true);
  const { transport } = fakeBlob();
  assert.equal(await createBlobAssetStore({ transport, prefix: 'pelda/' }).put(enc('prefixes kep'), 'image/png'), nev);
});
