import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { TartalomKep } from '../blocks/kep.ts';
import { createDiskAssetStore } from '../content-store/store-disk-assets.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';
import { saveAsset } from './assets.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { irKepAtLapba, kepSlotok } from './lap-kep.ts';
import { imageName, listSiteImages, mediaKey, readImageAlt, setImageAlt, type MediaDeps } from './media-list.ts';
import type { Subject } from './types.ts';

// `media-list` 2.1 / 3.1 — the walk over the page documents and the image's own alt, on a throwaway copy of the
// fixture store with a real PNG (invented data).

const UT = 'megoldasok/tartalom-agentekkel';
const PUB = (l: string) => `pages/${UT.replaceAll('/', '__')}.${l}.json`;
const DRAFT = (l: string) => `pages-draft/${UT.replaceAll('/', '__')}.${l}.json`;
const PNG = new Uint8Array(readFileSync(new URL('./__fixtures__/kepek/13x7.png', import.meta.url)));
const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const enc = (d: unknown) => new TextEncoder().encode(typeof d === 'string' ? d : JSON.stringify(d));

function env() {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-media-'));
  cpSync('tests/fixtures/tar/pages', join(root, 'pages'), { recursive: true });
  for (const l of ['hu', 'en']) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(root, `nav.${l}.json`));
  mkdirSync(join(root, 'pages-draft'));
  const store = createFileStore(root);
  const assets = createDiskAssetStore(join(root, '.assets'));
  const audit = createMemoryAuditBackend();
  const f: MediaDeps = { store, assets, subject: ADMIN, audit: { backend: audit } };
  const read = async (key: string) => {
    const d = await store.read(key);
    return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
  };
  return { store, assets, f, audit, read, done: () => rmSync(root, { recursive: true, force: true }) };
}

/** Places the image into the page's first prose slot and writes the document under `key`. */
async function place(e: ReturnType<typeof env>, key: string, kep: TartalomKep) {
  const lap = (await e.read(PUB('hu')))!;
  const slot = kepSlotok(lap).find((s) => s.blokkTipus === 'solution-prose');
  assert.ok(slot, 'the fixture page has no solution-prose slot');
  const v = irKepAtLapba(lap, slot.ut, kep);
  assert.ok(v.ok);
  if (v.ok) await e.store.commit([{ op: 'put', path: key, bytes: enc(v.lap) }], { message: 'teszt' });
  return slot.ut;
}

test('2.1 an image placed on a page is listed with its size, alt and use; a draft-only use says so', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const a = await saveAsset(e.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const kep = { url: a.asset.url, szelesseg: 13, magassag: 7, alt: 'Piros téglalap', forras: 'feltoltes' };
    await place(e, DRAFT('hu'), kep);
    const r = await listSiteImages(e.store);
    assert.ok(r.ok);
    if (!r.ok) return;
    const img = r.images.find((i) => i.name === a.asset.name);
    assert.ok(img, 'the placed image is listed');
    assert.equal(img.width, 13);
    assert.equal(img.alt, null, 'no record yet');
    assert.deepEqual(img.alts, ['Piros téglalap']);
    assert.equal(img.uses.length, 1);
    assert.equal(img.uses[0].path, UT);
    assert.deepEqual(img.uses[0].in, ['draft']);
    assert.match(r.scope, /archivált/);
    const other = await listSiteImages(e.store, { path: 'kapcsolat' });
    assert.ok(other.ok && !other.images.some((i) => i.name === a.asset.name), 'the path filter narrows the walk');
  } finally {
    e.done();
  }
});

test('2.1 the walk fails open: a bad page document is skipped, a bad record reads as none', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    await e.store.commit([{ op: 'put', path: 'pages-draft/tores.hu.json', bytes: enc('{ nem json') }], { message: 'teszt' });
    const r = await listSiteImages(e.store);
    assert.ok(r.ok && r.skipped === 1);
    const name = `${'a'.repeat(64)}.png`;
    await e.store.commit([{ op: 'put', path: mediaKey(name), bytes: enc('nem json') }], { message: 'teszt' });
    assert.equal(await readImageAlt(e.store, name), null);
    const lang = await listSiteImages(e.store, { locale: 'xx' });
    assert.equal(!lang.ok && lang.error, 'ismeretlen_nyelv');
  } finally {
    e.done();
  }
});

test('3.1 the image keeps its own alt: one record, no page changes, the differing uses named; the same alt writes nothing', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const a = await saveAsset(e.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    await place(e, PUB('hu'), { url: a.asset.url, szelesseg: 13, magassag: 7, alt: 'Régi alt', forras: 'feltoltes' });
    const pageBefore = await e.read(PUB('hu'));
    const r = await setImageAlt(e.f, { image: `https://pelda.hu${a.asset.url}`, alt: '  Két kolléga a szerelőcsarnokban ' });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.alt, 'Két kolléga a szerelőcsarnokban');
    assert.equal(r.changed, true);
    assert.equal(r.differingUses.length, 1);
    assert.equal(await readImageAlt(e.store, a.asset.name), 'Két kolléga a szerelőcsarnokban');
    assert.deepEqual(await e.read(PUB('hu')), pageBefore, 'no placement changed');
    assert.ok(e.audit.entries.some((x) => x.action === 'media.alt'));
    const auditBefore = e.audit.entries.length;
    const headBefore = (await e.store.head()).oid;
    const again = await setImageAlt(e.f, { image: a.asset.name, alt: 'Két kolléga a szerelőcsarnokban' });
    assert.ok(again.ok && again.changed === false);
    assert.equal(e.audit.entries.length, auditBefore, 'the same alt audited nothing');
    assert.equal((await e.store.head()).oid, headBefore, 'the same alt wrote nothing');
  } finally {
    e.done();
  }
});

test('3.1 refusals: an unknown image, an empty or too long alt, and the file name as alt', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const a = await saveAsset(e.assets, PNG);
    assert.ok(a.ok);
    if (!a.ok) return;
    const missing = await setImageAlt(e.f, { image: `${'b'.repeat(64)}.png`, alt: 'Valami' });
    assert.equal(!missing.ok && missing.error, 'not_found');
    const empty = await setImageAlt(e.f, { image: a.asset.name, alt: '   ' });
    assert.equal(!empty.ok && empty.error, 'kep_alt_ervenytelen');
    const long = await setImageAlt(e.f, { image: a.asset.name, alt: 'x'.repeat(301) });
    assert.equal(!long.ok && long.error, 'kep_alt_ervenytelen');
    const file = await setImageAlt(e.f, { image: a.asset.name, alt: 'IMG00023.JPG' });
    assert.equal(!file.ok && file.error, 'kep_alt_ervenytelen');
    assert.equal(await readImageAlt(e.store, a.asset.name), null, 'nothing was written');
  } finally {
    e.done();
  }
});

test('3.1 imageName takes a bare name, a relative or an absolute asset URL, and nothing else', () => {
  const n = `${'c'.repeat(64)}.webp`;
  assert.equal(imageName(n), n);
  assert.equal(imageName(`/api/assets/${n}`), n);
  assert.equal(imageName(`https://pelda.hu/api/assets/${n}`), n);
  assert.equal(imageName('https://mas.hu/kep.png'), null);
  assert.equal(imageName('../editors.json'), null);
});

test('2.2 / 3.1 the MCP answers carry a nextStep; a saved alt says no page changed', async () => {
  const { listImagesAnswer, setImageAltAnswer } = await import('./media-list-mcp.ts');
  const none = listImagesAnswer({ ok: true, images: [], pages: 0, skipped: 0, truncated: false, scope: 's' });
  assert.equal(typeof none.nextStep, 'string');
  const saved = setImageAltAnswer({ ok: true, name: 'n', alt: 'a', changed: true, differingUses: [], message: 'm' });
  assert.equal(saved.pagesChanged, false);
  assert.equal(saved.savedTo, 'image');
  const refused = setImageAltAnswer({ ok: false, error: 'not_found', message: 'x' });
  assert.notEqual(refused.nextStep, saved.nextStep);
});
