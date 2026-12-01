/**
 * `design-upload` 3.4: a mag `analyze_design`-je egy hamis dobozzal. `DE-xx`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { artifactZip, mintaZip } from './__fixtures__/design/zip-keszit.ts';
import { designTarol } from './design-feltoltes.ts';
import { designElemez, designPlaceholders, elemzesBeallitas, elemzesKanonikus, ELEMZES_UZENETEK } from './design-elemzes.ts';
import { resolveCopy } from '../copy-resolver.ts';

const TITOK = 'w'.repeat(48);
const B = { url: 'https://design.example', secret: TITOK, repo: 'minta-szervezet/proba-tartalom', branch: 'main' };
const tarVerzioval = async () => {
  const store = createFileStore(mkdtempSync(join(tmpdir(), 'design-elemzes-')));
  assert.ok((await designTarol(store, { archivum: mintaZip(), jegy: { jti: 'j', exp: Date.now() + 60_000, szerkeszto: 'e' } })).ok);
  return store;
};

test('DE-01 the canonical form equals the shared box vectors', () => {
  const v = JSON.parse(readFileSync(new URL('../content-store/token-szolgaltatas.vektorok.json', import.meta.url), 'utf8')) as {
    boxVectors: { keres: { repo: string; ts: number; nonce: string; bodySha256: string }; kanonikus: string }[];
  };
  for (const x of v.boxVectors) assert.equal(elemzesKanonikus(x.keres, x.keres.bodySha256), x.kanonikus);
});

test('DE-02 a signed request for the newest version; the box report comes back with a nextStep', async () => {
  const store = await tarVerzioval();
  const kapott: { url: string; torzs: string; sig: string }[] = [];
  const fetchFn = (async (u: string | URL, init?: RequestInit) => {
    const torzs = String(init?.body);
    const sig = (init?.headers as Record<string, string>)['x-aiplus-signature']!;
    kapott.push({ url: String(u), torzs, sig });
    const k = JSON.parse(torzs);
    const vart = createHmac('sha256', TITOK).update(elemzesKanonikus(k, createHash('sha256').update(torzs).digest('hex'))).digest('hex');
    return sig === vart ? Response.json({ ok: true, verzio: k.version, itelet: 'epitheto', ujBlokkok: [] }) : Response.json({ error: 'elutasitva' }, { status: 401 });
  }) as typeof fetch;
  const r = await designElemez(store, B, {}, fetchFn, () => 1_792_800_000_000);
  assert.deepEqual([r.ok, r.verzio, r.itelet], [true, 1, 'epitheto']);
  assert.match(String(r.nextStep), /ujBlokkok/);
  assert.equal(kapott[0]!.url, 'https://design.example/v1/analyze');
  assert.deepEqual(Object.keys(JSON.parse(kapott[0]!.torzs)), ['repo', 'branch', 'version', 'ts', 'nonce']);
  assert.ok(!JSON.stringify(r).includes(TITOK) && !JSON.stringify(r).includes(kapott[0]!.sig), 'no secret, no signature in the answer');
});

test('DE-03 named refusals: no box, no version, box down, box refuses, box 500', async () => {
  const store = await tarVerzioval();
  const valasz = (status: number) => (async () => Response.json({}, { status })) as unknown as typeof fetch;
  const eset = async (b: typeof B, be: { version?: number }, f: typeof fetch) => ((await designElemez(store, b, be, f)) as { error?: string }).error;
  assert.equal(await eset({ ...B, url: '' }, {}, valasz(200)), 'not_configured');
  assert.equal(await eset({ ...B, url: 'http://design.example' }, {}, valasz(200)), 'not_configured', 'plain http only on loopback');
  assert.equal(await eset(B, { version: 7 }, valasz(200)), 'no_such_version');
  assert.equal(await eset(B, {}, (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch), 'analysis_unavailable');
  assert.equal(await eset(B, {}, valasz(401)), 'analysis_refused');
  assert.equal(await eset(B, {}, valasz(500)), 'analysis_unavailable');
  assert.equal(await eset(B, {}, valasz(404)), 'no_such_version');
  for (const k of Object.keys(ELEMZES_UZENETEK)) assert.ok(ELEMZES_UZENETEK[k as keyof typeof ELEMZES_UZENETEK].nextStep.length > 0);
  const empty = createFileStore(mkdtempSync(join(tmpdir(), 'design-elemzes-')));
  assert.equal(((await designElemez(empty, B, {}, valasz(200))) as { error: string }).error, 'no_such_version', 'nothing stored yet');
  assert.deepEqual(elemzesBeallitas({ STUDIO_DESIGN_SERVICE_URL: ' https://x ', STUDIO_CONTENT_TOKEN_SECRET: 's', STUDIO_CONTENT_REPO: 'a/b', STUDIO_CONTENT_BRANCH: 'main' }), { url: 'https://x', secret: 's', repo: 'a/b', branch: 'main' });
});

test('DE-04 design-utod: the answer carries the stored shape from the manifest, and names the post boards in its nextStep', async () => {
  const store = createFileStore(mkdtempSync(join(tmpdir(), 'design-elemzes-')));
  const jegy = (jti: string) => ({ jti, exp: Date.now() + 60_000, szerkeszto: 'e' });
  assert.ok((await designTarol(store, { archivum: artifactZip(), jegy: jegy('j1') })).ok);
  const doboz = (posztKepek: unknown[]) =>
    (async (_u: string | URL, init?: RequestInit) =>
      Response.json({ ok: true, verzio: JSON.parse(String(init?.body)).version, itelet: 'epitheto', posztKepek, lapForras: 'vaszon' })) as typeof fetch;
  const r = await designElemez(store, B, {}, doboz([{ fajl: 'Poszt-nyitas.dc.html', cim: 'Nyitási poszt', szelesseg: 1080, magassag: 1350 }]));
  assert.deepEqual([r.forma, r.lapForras], ['artifact', 'vaszon']);
  assert.match(String(r.nextStep), /posztKepek 1 fix méretű táblája/);
  const nincs = await designElemez(store, B, {}, doboz([]));
  assert.ok(!String(nincs.nextStep).includes('posztKepek'), 'no post sentence without post boards');
});

test('DE-05 the fill-in placeholders of a stored version are listed per board, script and markup aside', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-elemzes-'));
  const p = join(dir, 'design', 'v3', 'archivum', 'project');
  mkdirSync(p, { recursive: true });
  writeFileSync(join(p, 'Kapcsolat.dc.html'), '<p>Megbeszéljük. <span>[KITÖLTENDŐ: mikor válaszoltok]</span></p><p>[[KITÖLTENDŐ]]</p><script>x("[KITÖLTENDŐ: kód]")</script>');
  writeFileSync(join(p, 'Main.dc.html'), '<h1>Kert</h1><p>Kitöltendő mezők: név</p>');
  assert.deepEqual(await designPlaceholders(createFileStore(dir), 3), [{ file: 'Kapcsolat.dc.html', texts: ['[KITÖLTENDŐ: mikor válaszoltok]', '[[KITÖLTENDŐ]]'] }]);
});

test('DESIGN-ANALYSIS-EN: English error messages differ from Hungarian and are non-empty', () => {
  const keys: [string, string][] = [
    ['mcp.designAnalysis.notConfigured', 'A design elemzése ezen a telepítésen nem érhető el.'],
    ['mcp.designAnalysis.noSuchVersion', 'Ilyen design-verzió nincs tárolva.'],
    ['mcp.designAnalysis.unavailable', 'Az elemző szolgáltatás most nem válaszolt.'],
    ['mcp.designAnalysis.refused', 'Az elemző szolgáltatás nem fogadta el a kérést.'],
  ];
  for (const [key, hu] of keys) {
    assert.equal(resolveCopy(key, {}, 'hu'), hu, `hu: ${key}`);
    const en = resolveCopy(key, {}, 'en');
    assert.ok(en.length > 0 && en !== hu, `en differs from hu: ${key}`);
  }
});
