import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { Subject } from '../studio/types.ts';
import { ellenorzoKodBeallit, ellenorzoKodBol, readKereso } from './beallitas.ts';
import { kotesErtek } from './kotes.ts';
import { setSearchConsoleVerificationValasz } from './mcp.ts';
import { googleTokenek } from './tokenek.ts';

// SELFTEST — `kereso-konzol` D3, D5, D6: the binding value, the verification token setting, the merged tokens. `KK-1x`.

const KOD = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';

const alany = (role: Subject['editor']['role']): Subject => ({
  origin: 'machine',
  editor: { id: 'claude-1', kind: 'machine', email: 'c@pelda.hu', displayName: 'Claude', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const csendben = async <T>(f: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

function kornyezet(oldal: 'epul' | 'elo', role: Subject['editor']['role'] = 'szerkeszto') {
  const gyoker = mkdtempSync(join(tmpdir(), 'kereso-beallit-'));
  writeFileSync(join(gyoker, 'oldal.json'), JSON.stringify({ v: 1, allapot: oldal }));
  const f = { store: createFileStore(gyoker), subject: alany(role) };
  const fajl = () => (existsSync(join(gyoker, 'kereso.json')) ? JSON.parse(readFileSync(join(gyoker, 'kereso.json'), 'utf8')) : null);
  return { f, gyoker, fajl, done: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('KK-10 the binding value: HMAC of the canonical host with the label; no secret → null', () => {
  const v = kotesErtek('titok-123', 'https://www.pelda-ceg.hu');
  assert.equal(v, createHmac('sha256', 'titok-123').update('aiplus-kereso-konzol-kotes:v1:www.pelda-ceg.hu').digest('hex'));
  assert.match(v!, /^[0-9a-f]{64}$/);
  assert.equal(kotesErtek(undefined, 'https://www.pelda-ceg.hu'), null);
  assert.equal(kotesErtek('  ', 'https://www.pelda-ceg.hu'), null);
  assert.notEqual(kotesErtek('titok-123', 'https://masik.hu'), v, 'the host is part of the value');
});

test('KK-11 the token: bare, or the pasted meta tag in either attribute order; anything else refused; null deletes', () => {
  assert.deepEqual(ellenorzoKodBol(KOD), { ok: true, kod: KOD });
  assert.deepEqual(ellenorzoKodBol(`  <meta name="google-site-verification" content="${KOD}" />  `), { ok: true, kod: KOD });
  assert.deepEqual(ellenorzoKodBol(`<meta content='${KOD}' name='google-site-verification'>`), { ok: true, kod: KOD });
  assert.deepEqual(ellenorzoKodBol(null), { ok: true, kod: null });
  for (const rossz of ['hello world', 'rovid', `${KOD} ${KOD}`, `<meta name="msvalidate.01" content="${KOD}" />`, 42, `${KOD}<script>`]) {
    assert.deepEqual(ellenorzoKodBol(rossz), { ok: false }, String(rossz));
  }
});

test('KK-12 written directly on a LIVE site too, idempotent, deletable; a bad token writes nothing and is not echoed', async () => {
  const k = kornyezet('elo');
  try {
    const e1 = await csendben(() => ellenorzoKodBeallit(k.f, `<meta name="google-site-verification" content="${KOD}" />`));
    assert.deepEqual(e1, { ok: true, irva: true, ellenorzoKod: KOD });
    assert.deepEqual(k.fajl(), { v: 1, googleEllenorzoKod: KOD });
    assert.deepEqual(await csendben(() => ellenorzoKodBeallit(k.f, KOD)), { ok: true, irva: false, ellenorzoKod: KOD });

    const rossz = await csendben(() => ellenorzoKodBeallit(k.f, 'titkos-de-rossz kod'));
    assert.equal(rossz.ok, false);
    assert.ok(!rossz.ok && !rossz.uzenet.includes('titkos-de-rossz'));
    assert.match(String(setSearchConsoleVerificationValasz(rossz).nextStep), /HTML-címke/);
    assert.deepEqual(k.fajl(), { v: 1, googleEllenorzoKod: KOD }, 'a refused call wrote');

    assert.deepEqual(await csendben(() => ellenorzoKodBeallit(k.f, null)), { ok: true, irva: true, ellenorzoKod: null });
    assert.deepEqual(k.fajl(), { v: 1 });
  } finally {
    k.done();
  }
});

test('KK-13 a reader cannot write; the file read fails open on bad JSON or a foreign field', async () => {
  const k = kornyezet('epul', 'olvaso');
  try {
    await assert.rejects(csendben(() => ellenorzoKodBeallit(k.f, KOD)));
    writeFileSync(join(k.gyoker, 'kereso.json'), '{nem json');
    assert.equal(await csendben(() => readKereso(k.f.store)), null);
    writeFileSync(join(k.gyoker, 'kereso.json'), JSON.stringify({ v: 1, googleEllenorzoKod: KOD, bing: 'x' }));
    assert.equal(await csendben(() => readKereso(k.f.store)), null);
    writeFileSync(join(k.gyoker, 'kereso.json'), JSON.stringify({ v: 1, googleEllenorzoKod: KOD }));
    assert.deepEqual(await readKereso(k.f.store), { v: 1, googleEllenorzoKod: KOD });
  } finally {
    k.done();
  }
});

test('KK-14 the page emits committed, env and runtime tokens, deduplicated, empty ones dropped', () => {
  assert.deepEqual(googleTokenek(['rogzitett'], undefined, null), ['rogzitett']);
  assert.deepEqual(googleTokenek(['rogzitett'], 'env-kod', KOD), ['rogzitett', 'env-kod', KOD]);
  assert.deepEqual(googleTokenek([KOD], ` ${KOD} `, KOD), [KOD]);
  assert.deepEqual(googleTokenek([], '', ''), []);
});
