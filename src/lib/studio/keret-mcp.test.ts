import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { keretErtek } from '../oldal-keret/keret.ts';
import { keretOlvas } from '../oldal-keret/read.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { getSiteFrame, setSiteFrameField } from './keret-mcp.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';
import type { Subject } from './types.ts';

// SELFTEST — `design-import-complete` 2.4: the site frame on MCP. The agent writes the draft; nothing publishes it.

const EREDET = 'https://pelda-studio.example';
const NYELVEK = ['hu', 'en'] as const;

const gep = (role: Subject['editor']['role'] = 'publikalo'): Subject => ({
  origin: 'machine',
  editor: { id: 'claude-1', kind: 'machine', email: 'c@pelda.hu', displayName: 'Claude', role, status: 'active', tokenVersion: 1, secrets: [] },
});

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'keret-mcp-'));
  const store = createFileStore(gyoker);
  const f = { store, subject: gep(), audit: { backend: createMemoryAuditBackend() } };
  const fajl = (nev: string) => (existsSync(join(gyoker, nev)) ? JSON.parse(readFileSync(join(gyoker, nev), 'utf8')) : null);
  return { f, store, gyoker, fajl, done: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const csendben = async <T>(fn: () => Promise<T>) => {
  const [i, w, e] = [console.info, console.warn, console.error];
  console.info = console.warn = console.error = () => {};
  try {
    return await fn();
  } finally {
    [console.info, console.warn, console.error] = [i, w, e];
  }
};

test('KMCP-01 a field write goes to the default locale\'s draft and names the publish', async () => {
  const k = kornyezet();
  try {
    const v = await csendben(() => setSiteFrameField(k.f, { field: 'savbar.szoveg', value: 'Független oldal.' }, NYELVEK, EREDET));
    assert.equal(v.ok, true);
    assert.equal(v.irva, true);
    assert.equal(v.studioUrl, 'https://pelda-studio.example/studio?tab=keret&mod=agent');
    assert.match(String(v.nextStep), /Keret fülén/);
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json'), { v: 1, savbar: { szoveg: 'Független oldal.' } });
    const ujra = await csendben(() => setSiteFrameField(k.f, { field: 'savbar.szoveg', value: 'Független oldal.' }, NYELVEK, EREDET));
    assert.equal(ujra.irva, false, 'the same call writes nothing');
  } finally {
    k.done();
  }
});

test('KMCP-02 an unknown field and a foreign locale are refused; nothing is written', async () => {
  const k = kornyezet();
  try {
    const v = await csendben(() => setSiteFrameField(k.f, { field: 'kapcsolat.telefon', value: '+36 1 234 5678' }, NYELVEK, EREDET));
    assert.equal(v.ok, false);
    assert.equal(v.hiba, 'rossz_argumentum');
    assert.ok(!JSON.stringify(v).includes('+36 1 234 5678'), 'the refusal does not echo the value');
    const n = await csendben(() => setSiteFrameField(k.f, { field: 'savbar.szoveg', value: 'x', locale: 'de' }, NYELVEK, EREDET));
    assert.equal(n.hiba, 'rossz_argumentum');
    const r = await csendben(() => setSiteFrameField(k.f, { field: 'savbar.link', value: { cimke: 'x', href: 'javascript:alert(1)' } }, NYELVEK, EREDET));
    assert.equal(r.hiba, 'rossz_argumentum');
    for (const nev of ['oldal-keret-draft.hu.json', 'oldal-keret-draft.de.json', 'oldal-keret.hu.json']) assert.equal(k.fajl(nev), null, nev);
  } finally {
    k.done();
  }
});

test('KMCP-03 a draft leaves the live site unchanged: the published layer stays empty', async () => {
  const k = kornyezet();
  try {
    await csendben(() => setSiteFrameField(k.f, { field: 'kapcsolat.bevezeto', value: 'Hívjon, visszajelzünk.', locale: 'en' }, NYELVEK, EREDET));
    const g = await getSiteFrame(k.store, {}, NYELVEK, EREDET);
    const nyelvek = g.nyelvek as Record<string, { piszkozat: unknown; publikalt: unknown }>;
    const retegek = (n: { piszkozat: unknown; publikalt: unknown }) => ({ piszkozat: n.piszkozat, publikalt: n.publikalt });
    assert.deepEqual(retegek(nyelvek.en!), { piszkozat: { v: 1, kapcsolat: { bevezeto: 'Hívjon, visszajelzünk.' } }, publikalt: null });
    assert.deepEqual(retegek(nyelvek.hu!), { piszkozat: null, publikalt: null });
    assert.match(String(g.nextStep), /publikálatlan piszkozat/);
    // what the layout reads (the published layer) has nothing
    assert.equal(keretErtek(await keretOlvas(k.store, 'en', 'publikalt'), 'kapcsolat.bevezeto'), null);
  } finally {
    k.done();
  }
});

test('KMCP-04 footer links: a missing key comes from the label, unique in the list', async () => {
  const k = kornyezet();
  try {
    const v = await csendben(() =>
      setSiteFrameField(
        k.f,
        { field: 'lablec.linkek', value: [{ cimke: 'Mennyi jár?', href: '/#kalkulator' }, { cimke: 'Mennyi jár?', href: 'https://masik.example/' }, { key: 'sajat', cimke: 'Saját', href: '/' }] },
        NYELVEK,
        EREDET,
      ),
    );
    assert.equal(v.ok, true);
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json').lablec.linkek.map((l: { key: string }) => l.key), ['mennyi-jar', 'mennyi-jar-2', 'sajat']);
  } finally {
    k.done();
  }
});

test('KMCP-05 the catalogue has no tool that publishes the frame; the reader is read-only, the writer is not', () => {
  const keret = STUDIO_TOOLS.filter((t) => /site_frame/.test(t.name)).map((t) => [t.name, t.readOnly]);
  assert.deepEqual(keret, [
    ['get_site_frame', true],
    ['set_site_frame_field', false],
  ]);
});

test('KMCP-R1 page-redirects: a row list is written; a row from a live page is refused with its next step; the read names a shadowed row', async () => {
  const k = kornyezet();
  try {
    mkdirSync(join(k.gyoker, 'pages'), { recursive: true });
    writeFileSync(join(k.gyoker, 'pages', 'arak.hu.json'), JSON.stringify({ path: 'arak' }));
    const ok = await csendben(() => setSiteFrameField(k.f, { field: 'redirects.list', value: [{ from: '/Regi-Arak/', to: '/arak' }] }, NYELVEK, EREDET));
    assert.equal(ok.ok, true);
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json'), { v: 1, redirects: { list: [{ from: '/regi-arak', to: '/arak' }] } }, 'stored normalised');
    const no = await csendben(() => setSiteFrameField(k.f, { field: 'redirects.list', value: [{ from: '/arak', to: '/regi-arak' }] }, NYELVEK, EREDET));
    assert.equal(no.hiba, 'redirect_from_unservable');
    assert.match(String(no.nextStep), /elrejtse vagy archiválja/);
    // the page goes live later over a saved row: the read reports it
    writeFileSync(join(k.gyoker, 'pages', 'regi-arak.hu.json'), JSON.stringify({ path: 'regi-arak' }));
    const r = (await csendben(() => getSiteFrame(k.store, { locale: 'hu' }, NYELVEK, EREDET))) as { nyelvek: Record<string, { redirectsShadowed?: unknown }> };
    assert.deepEqual(r.nyelvek.hu!.redirectsShadowed, [{ from: '/regi-arak', to: '/arak' }]);
  } finally {
    k.done();
  }
});

test('KMCP-NF1 editable-404: get_site_frame names the default 404 words and the home button per language', async () => {
  const k = kornyezet();
  try {
    const g = await getSiteFrame(k.store, {}, NYELVEK, EREDET);
    const n = g.nyelvek as Record<string, { notFoundDefault?: { title: string; text: string; homeButton: string } }>;
    assert.deepEqual(n.hu!.notFoundDefault, {
      title: 'Az oldal nem található',
      text: 'A keresett oldal nem létezik, vagy áthelyezték.',
      homeButton: 'Vissza a főoldalra',
    });
    assert.ok(n.en!.notFoundDefault && !/[áéíóöőúüű]/.test(n.en!.notFoundDefault.title), 'the en default is English');
  } finally {
    k.done();
  }
});
