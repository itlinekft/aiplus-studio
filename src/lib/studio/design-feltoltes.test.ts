/**
 * `design-upload` 1.1–1.4 és 2.1: a design-jegy, a zip-ellenőrzés és a verzió tárolása, valódi fájl-tárral. `DF-xx`.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { ARTIFACT_BLOB_ID, artifactZip, mappaFajlok, mintaZip, zipKeszit } from './__fixtures__/design/zip-keszit.ts';
import {
  biztonsagosUt,
  manifestForma,
  type DesignManifest,
  designJegyKiad,
  designJegyOlvas,
  designManifest,
  designTarol,
  createDesignUploadValasz,
  designFeltoltes,
  designVerziok,
  DESIGN_UZENETEK,
  MAX_ARCHIVUM_BAJT,
  MAX_FAJL_BAJT,
  zipEllenoriz,
} from './design-feltoltes.ts';
import { DESIGN_SZOVEG_KERET, designOlvas } from './design-olvasas.ts';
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

const TITOK = 's'.repeat(48);
const szoveg = (s: string) => new TextEncoder().encode(s);
const dc = (ut = 'project/Main.dc.html') => ({ ut, adat: szoveg('<!doctype html><x-dc></x-dc>'), deflate: true });
const tar = () => createFileStore(makeTmpDir('design-tar-'));
const jegy = (jti = 'jti-1') => ({ jti, exp: Date.now() + 60_000, szerkeszto: 'e-1' });

test('DF-01 the sample Claude Design export passes, with its paths and bytes intact', () => {
  const z = zipEllenoriz(mintaZip());
  assert.ok(z.ok, JSON.stringify(z));
  assert.deepEqual(z.fajlok.map((f) => f.ut).sort(), ['project/Kapcsolat.dc.html', 'project/Main.dc.html', 'project/SzolgaltatasKartya.dc.html', 'project/canvas.json']);
  assert.match(new TextDecoder().decode(z.fajlok.find((f) => f.ut === 'project/Main.dc.html')!.bajtok), /^<!doctype html>/);
});

test('DF-02 every bad archive is refused by name, with the fixed sentence', () => {
  const esetek: [string, Uint8Array, string][] = [
    ['not a zip', szoveg('ez egy szöveg, nem zip'), 'not_a_zip'],
    ['parent path', zipKeszit([dc(), { ut: 'project/../../etc/x', adat: szoveg('x') }]), 'unsafe_path'],
    ['absolute path', zipKeszit([dc(), { ut: '/etc/passwd', adat: szoveg('x') }]), 'unsafe_path'],
    ['backslash path', zipKeszit([dc(), { ut: 'project\\..\\x', adat: szoveg('x') }]), 'unsafe_path'],
    ['symlink', zipKeszit([dc(), { ut: 'project/link', adat: szoveg('/etc/passwd'), kulsoAttr: (0o120777 << 16) >>> 0 }]), 'unsafe_path'],
    ['no design page', zipKeszit([{ ut: 'project/index.html', adat: szoveg('<html>') }]), 'no_design_page'],
    ['declared too big', zipKeszit([dc(), { ut: 'project/nagy.bin', adat: szoveg('x'), kibontottHazug: MAX_FAJL_BAJT + 1 }]), 'too_many_files'],
    ['bomb: lies small, inflates big', zipKeszit([dc(), { ut: 'project/bomba.txt', adat: new Uint8Array(MAX_FAJL_BAJT + 10), deflate: true, kibontottHazug: 100 }]), 'not_a_zip'],
    ['encrypted entry', zipKeszit([dc(), { ut: 'project/titkos.txt', adat: szoveg('x'), flag: 1 }]), 'not_a_zip'],
    ['too many files', zipKeszit([dc(), ...Array.from({ length: 401 }, (_, i) => ({ ut: `project/f${i}.txt`, adat: szoveg('x') }))]), 'too_many_files'],
  ];
  for (const [nev, buf, kod] of esetek) {
    const z = zipEllenoriz(buf);
    assert.ok(!z.ok, nev);
    if (z.ok) continue;
    assert.equal(z.error, kod, nev);
    assert.equal(z.message, DESIGN_UZENETEK[z.error].message, nev);
  }
  assert.ok(zipEllenoriz(zipKeszit([dc(), { ut: '__MACOSX/project/._Main.dc.html', adat: szoveg('x') }, { ut: 'project/.DS_Store', adat: szoveg('x') }])).ok, 'Mac litter is skipped, not refused');
  for (const u of ['a/b.html', 'project/Main.dc.html']) assert.ok(biztonsagosUt(u), u);
  for (const u of ['', '../x', 'a/../b', './a', 'a//b', 'C:x', 'a\u0000b']) assert.ok(!biztonsagosUt(u), JSON.stringify(u));
});

test('DF-03 the design ticket: names its editor, expires, and is not interchangeable with the image ticket', async () => {
  const j = await designJegyKiad(TITOK, 'https://studio.example/', 'e-7', 1_000);
  assert.ok(j);
  assert.equal(j.uploadUrl, 'https://studio.example/api/studio/design-upload/');
  const a = await designJegyOlvas(j.ticket, TITOK, 2_000);
  assert.deepEqual([a?.szerkeszto, typeof a?.jti], ['e-7', 'string']);
  assert.equal(await designJegyOlvas(j.ticket, TITOK, 1_000 + 16 * 60_000), null, 'expired');
  assert.equal(await designJegyOlvas(j.ticket, 'm'.repeat(48), 2_000), null, 'another secret');
  const kep = await createUploadTicket(TITOK, 'https://studio.example', 1_000);
  assert.equal(await designJegyOlvas(kep!.ticket, TITOK, 2_000), null, 'an image ticket is not a design ticket');
  assert.equal(await designJegyKiad(undefined, 'https://x', 'e'), null);
});

test('DF-04 a version is one commit with its manifest; the second upload is v2 and v1 stays byte-equal', async () => {
  const store = tar();
  const zip = mintaZip();
  const e1 = await designTarol(store, { archivum: zip, designMd: szoveg('# DESIGN\n'), atadas: szoveg('Hiányzó elem: galéria\n'), jegy: jegy('j1') }, new Date('2026-10-26T01:00:00Z'));
  assert.ok(e1.ok, JSON.stringify(e1));
  assert.equal(e1.verzio, 1);
  const m1 = await designManifest(store, 1);
  assert.equal(m1?.archivum.sha256, createHash('sha256').update(zip).digest('hex'));
  assert.deepEqual([m1?.szerkeszto, m1?.jegy, m1?.kiserok, m1?.fajlok.length], ['e-1', 'j1', ['DESIGN.md', 'ATADAS.md'], 4]);
  const elotte = (await store.read('design/v1/archivum/project/Main.dc.html'))!.bytes;

  const e2 = await designTarol(store, { archivum: zipKeszit([dc()]), jegy: jegy('j2') });
  assert.ok(e2.ok && e2.verzio === 2);
  assert.deepEqual(await designVerziok(store), [1, 2]);
  assert.deepEqual((await store.read('design/v1/archivum/project/Main.dc.html'))!.bytes, elotte);
  assert.equal(await store.read('design/v2/DESIGN.md'), null, 'no side file when none was sent');
});

test('DF-05 a ticket already named by a stored version is refused; a failed check writes nothing', async () => {
  const store = tar();
  assert.ok((await designTarol(store, { archivum: mintaZip(), jegy: jegy('egyszer') })).ok);
  const ujra = await designTarol(store, { archivum: mintaZip(), jegy: jegy('egyszer') });
  assert.equal(!ujra.ok && ujra.error, 'ticket_used');
  const rossz = await designTarol(store, { archivum: zipKeszit([{ ut: 'x.txt', adat: szoveg('x') }]), jegy: jegy('j3') });
  assert.equal(!rossz.ok && rossz.error, 'no_design_page');
  const nagy = await designTarol(store, { archivum: new Uint8Array(MAX_ARCHIVUM_BAJT + 1), jegy: jegy('j4') });
  assert.equal(!nagy.ok && nagy.error, 'too_large');
  assert.deepEqual(await designVerziok(store), [1], 'only the first version exists');
});

test('DF-06 the route: ticket → stored version; the same ticket again → 409; a session uploads too; no gate and no ticket → the gate answers', async () => {
  const store = tar();
  const j = (await designJegyKiad(TITOK, 'https://studio.example', 'e-9'))!;
  const kapuHivas: string[] = [];
  const f = {
    store,
    titok: TITOK,
    kapu: async (r: Request) => {
      kapuHivas.push(r.headers.get('authorization') ?? 'session');
      if (r.headers.get('cookie') === 'session=jo') return { editor: { id: 'e-session' } };
      throw new Error('nincs alany');
    },
    kapuHiba: () => Response.json({ error: 'unauthorized' }, { status: 401 }),
  };
  const keres = (fej: Record<string, string>, extra: [string, string][] = []) => {
    const fd = new FormData();
    fd.set('file', new Blob([mintaZip() as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'projekt.zip');
    for (const [k, v] of extra) fd.set(k, new Blob([v]), k);
    return new Request('https://studio.example/api/studio/design-upload/', { method: 'POST', headers: fej, body: fd });
  };
  const r1 = await designFeltoltes(keres({ authorization: `Bearer ${j.ticket}` }, [['design_md', '# D'], ['atadas', 'Hiányzó elem: galéria']]), f);
  const b1 = (await r1.json()) as Record<string, unknown>;
  assert.deepEqual([r1.status, b1.verzio, b1.kiserok], [200, 1, ['DESIGN.md', 'ATADAS.md']]);
  assert.equal((await designManifest(store, 1))?.szerkeszto, 'e-9');
  assert.deepEqual(kapuHivas, [], 'a valid ticket needs no gate');

  const r2 = await designFeltoltes(keres({ authorization: `Bearer ${j.ticket}` }), f);
  assert.deepEqual([r2.status, ((await r2.json()) as { error: string }).error], [409, 'ticket_used']);

  const r3 = await designFeltoltes(keres({ cookie: 'session=jo' }), f);
  assert.equal(r3.status, 200);
  assert.equal((await designManifest(store, 2))?.szerkeszto, 'e-session');

  const r4 = await designFeltoltes(keres({ authorization: 'Bearer nem-jegy' }), f);
  assert.deepEqual([r4.status, ((await r4.json()) as { error: string }).error], [401, 'bad_ticket'], 'a bearer that is neither a ticket nor a token');
  const r5 = await designFeltoltes(keres({}), f);
  assert.equal(r5.status, 401, 'no ticket, no session: the gate answers');

  const ures = new FormData();
  const r6 = await designFeltoltes(new Request('https://studio.example/x/', { method: 'POST', headers: { cookie: 'session=jo' }, body: ures }), f);
  assert.deepEqual([r6.status, ((await r6.json()) as { error: string }).error], [400, 'bad_request']);
  assert.deepEqual(await designVerziok(store), [1, 2]);
});

test('DF-07 create_design_upload: data only, no shell command; next names the three fields; no secret → not_configured', async () => {
  const v = createDesignUploadValasz(await designJegyKiad(TITOK, 'https://studio.example', 'e-1'));
  assert.equal(v.ok, true);
  assert.equal(v.uploadUrl, 'https://studio.example/api/studio/design-upload/');
  assert.equal(typeof v.ticket, 'string');
  const next = String(v.next);
  assert.doesNotMatch(next, /curl|-F |https?:\/\//, 'the answer carries no command and no URL in its text');
  for (const mezo of ['`file`', '`design_md`', '`atadas`']) assert.ok(next.includes(mezo), mezo);
  assert.ok(!JSON.stringify(v).includes('curl'), 'no curl anywhere in the answer');
  assert.equal(createDesignUploadValasz(null).error, 'not_configured');
});

test('DF-08 get_design: the list, then one version byte for byte; images listed, never inline; the budget and `files`', async () => {
  const store = tar();
  assert.deepEqual(((await designOlvas(store)) as { verziok: unknown[] }).verziok, [], 'nothing stored yet');
  const kep = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const nagyLap = szoveg(`<!doctype html>${'x'.repeat(DESIGN_SZOVEG_KERET)}`);
  const zip = zipKeszit([dc(), { ut: 'project/kepek/hero.png', adat: kep }, { ut: 'project/Nagy.dc.html', adat: nagyLap, deflate: true }]);
  const designMd = szoveg('# DESIGN\nszínek: diófa, krém\n');
  assert.ok((await designTarol(store, { archivum: zip, designMd, jegy: jegy('j1') }, new Date('2026-10-26T01:00:00Z'))).ok);

  const l = (await designOlvas(store)) as { verziok: { verzio: number; fajlok: number; kiserok: string[] }[] };
  assert.deepEqual(l.verziok, [{ verzio: 1, feltoltve: '2026-10-26T01:00:00.000Z', forma: 'archivum', fajlok: 3, kiserok: ['DESIGN.md'] }]);

  const v = await designOlvas(store, { version: 1 });
  assert.ok(v.ok && 'tartalom' in v, JSON.stringify(v));
  assert.deepEqual(v.tartalom.map((t) => t.ut), ['DESIGN.md', 'archivum/project/Main.dc.html'], 'side file first, then pages within the budget');
  assert.equal(v.tartalom[0]!.szoveg, new TextDecoder().decode(designMd), 'byte for byte');
  assert.deepEqual(v.kimaradt, ['archivum/project/Nagy.dc.html']);
  assert.equal(v.fajlok.find((f) => f.ut === 'archivum/project/kepek/hero.png')?.fajta, 'kep');
  assert.ok(!JSON.stringify(v).includes('"szoveg":"\\u0089PNG'), 'no image inline');

  const nagy = await designOlvas(store, { version: 1, files: ['archivum/project/Nagy.dc.html'] });
  assert.ok(nagy.ok && 'tartalom' in nagy && nagy.tartalom.length === 0 && nagy.kimaradt.length === 1, 'one file over the budget is still not cut');
  const egy = await designOlvas(store, { version: 1, files: ['archivum/project/Main.dc.html'] });
  assert.ok(egy.ok && 'tartalom' in egy);
  assert.equal(egy.tartalom[0]!.sha256, createHash('sha256').update(szoveg('<!doctype html><x-dc></x-dc>')).digest('hex'));

  for (const [be, kod] of [
    [{ version: 9 }, 'no_such_version'],
    [{ version: 1, files: ['archivum/project/kepek/hero.png'] }, 'not_text'],
    [{ version: 1, files: ['../manifest.json'] }, 'no_such_file'],
  ] as const) {
    const e = await designOlvas(store, be);
    assert.equal(!e.ok && e.error, kod, JSON.stringify(be));
  }
});

test('DF-09 the real export shape (2026-10-26): flat zip, DESIGN.md and ATADAS.md inside; get_design returns them first', async () => {
  const store = tar();
  const zip = zipKeszit([
    { ut: '.thumbnail', adat: new Uint8Array([1, 2, 3]), deflate: true },
    { ut: 'ATADAS.md', adat: szoveg('# Hiányzó elem\n'), deflate: true },
    { ut: 'DESIGN.md', adat: szoveg('# DESIGN\n'), deflate: true },
    dc('Fooldal.dc.html'),
    { ut: 'support.js', adat: szoveg('/* runtime */'), deflate: true },
  ]);
  assert.ok((await designTarol(store, { archivum: zip, jegy: jegy('j1') })).ok);
  const v = await designOlvas(store, { version: 1 });
  assert.ok(v.ok && 'tartalom' in v);
  assert.deepEqual(v.tartalom.map((t) => t.ut), ['archivum/ATADAS.md', 'archivum/DESIGN.md', 'archivum/Fooldal.dc.html']);
  assert.equal(v.fajlok.find((f) => f.ut === 'archivum/.thumbnail')?.fajta, 'egyeb');
  assert.equal(v.forma, 'archivum', 'design-utod: the standalone archive keeps its shape name');
  assert.equal((await designManifest(store, 1))?.forma, 'archivum');
});

// ── `design-utod`: a design made as a „Design" artifact in Claude ───────────────────────────────────────────────

const dekod = (b: Uint8Array) => new TextDecoder().decode(b);
const artifactFajl = (ut: string) => artifactFajlok.get(ut)!;
const artifactFajlok = mappaFajlok('artifact');
/** The artifact fixture with some files replaced (`null` drops one), zipped. */
const artifactValtozat = (csere: Record<string, string | null>) => {
  const be = new Map(artifactFajlok);
  for (const [ut, adat] of Object.entries(csere)) {
    if (adat === null) be.delete(ut);
    else be.set(ut, szoveg(adat));
  }
  return zipKeszit([...be].map(([ut, adat]) => ({ ut, adat, deflate: true })));
};

test('DU-01 the artifact package passes: shape `artifact`, `/_blob/<id>` rewritten to the relative file, canvas.json verbatim', () => {
  const z = zipEllenoriz(artifactZip());
  assert.ok(z.ok, JSON.stringify(z));
  assert.equal(z.forma, 'artifact');
  assert.deepEqual(z.blobok, { [ARTIFACT_BLOB_ID]: 'blobs/mazas-talak.svg' });
  assert.equal(z.atirasok, 2, 'the home page and the post each reference the image once');
  const fajl = (ut: string) => dekod(z.fajlok.find((f) => f.ut === ut)!.bajtok);
  assert.match(fajl('project/Main.dc.html'), /<img src="blobs\/mazas-talak\.svg"/);
  assert.ok(z.fajlok.every((f) => !f.ut.endsWith('.dc.html') || !dekod(f.bajtok).includes('/_blob/')), 'no reference left in a board');
  assert.equal(fajl('project/canvas.json'), dekod(artifactFajl('project/canvas.json')), 'the canvas is stored as the artifact wrote it');
  assert.equal(fajl('project/Szolgaltatasok.dc.html'), dekod(artifactFajl('project/Szolgaltatasok.dc.html')), 'a board with no reference is untouched');
});

test('DU-02 a reference from a nested file resolves relative to it; an unknown id in a note stays as written', () => {
  const z = zipEllenoriz(
    artifactValtozat({
      'project/ds/agyagkert/fonts.css': `@font-face { font-family: X; src: url(https://claude.ai/_blob/${ARTIFACT_BLOB_ID}); }`,
      'project/DESIGN.md': '# DESIGN\nA régi logó: /_blob/ismeretlen01\n',
    }),
  );
  assert.ok(z.ok, JSON.stringify(z));
  const fajl = (ut: string) => dekod(z.fajlok.find((f) => f.ut === ut)!.bajtok);
  assert.equal(fajl('project/ds/agyagkert/fonts.css'), '@font-face { font-family: X; src: url(../../blobs/mazas-talak.svg); }', 'the origin is dropped with it');
  assert.match(fajl('project/DESIGN.md'), /\/_blob\/ismeretlen01/);
});

test('DU-03 every bad artifact package is refused by name, with the fixed sentence, and nothing is stored', async () => {
  const canvas = JSON.parse(dekod(artifactFajl('project/canvas.json'))) as { boards: Record<string, Record<string, unknown>> };
  const canvasMas = (f: (c: typeof canvas) => void) => {
    const c = structuredClone(canvas);
    f(c);
    return JSON.stringify(c);
  };
  const esetek: [string, Uint8Array, string, string?][] = [
    ['canvas at the root', zipKeszit([{ ut: 'canvas.json', adat: artifactFajl('project/canvas.json') }, dc('Main.dc.html')]), 'artifact_layout', 'canvas.json'],
    ['a file outside project/', zipKeszit([...[...artifactFajlok].map(([ut, adat]) => ({ ut, adat })), { ut: 'egyeb/x.txt', adat: szoveg('x') }]), 'artifact_layout', 'egyeb/x.txt'],
    ['a script in the design system', artifactValtozat({ 'project/ds/agyagkert/x.js': 'alert(1)' }), 'not_in_whitelist', 'project/ds/agyagkert/x.js'],
    ['a board in a subfolder', artifactValtozat({ 'project/al/Lap.dc.html': '<x-dc></x-dc>' }), 'not_in_whitelist'],
    ['an executable blob', artifactValtozat({ 'project/blobs/x.exe': 'MZ' }), 'not_in_whitelist'],
    ['canvas not JSON', artifactValtozat({ 'project/canvas.json': '{nem json' }), 'bad_canvas'],
    ['canvas without boards', artifactValtozat({ 'project/canvas.json': '{"boards":{}}' }), 'bad_canvas'],
    ['a board without a size', artifactValtozat({ 'project/canvas.json': canvasMas((c) => delete c.boards['Main.dc.html']!.w) }), 'bad_canvas'],
    ['a board file missing', artifactValtozat({ 'project/Szolgaltatasok.dc.html': null }), 'missing_board', 'project/Szolgaltatasok.dc.html'],
    ['a blob not in the map', artifactValtozat({ 'project/blobs/masik.svg': '<svg/>' }), 'bad_blob_manifest', 'project/blobs/masik.svg'],
    ['the map is missing', artifactValtozat({ 'project/blobs.json': null }), 'bad_blob_manifest', 'project/blobs/mazas-talak.svg'],
    ['the map has another key', artifactValtozat({ 'project/blobs.json': `{"blobs":{"${ARTIFACT_BLOB_ID}":"blobs/mazas-talak.svg"},"extra":1}` }), 'bad_blob_manifest'],
    ['the map points nowhere', artifactValtozat({ 'project/blobs.json': `{"blobs":{"${ARTIFACT_BLOB_ID}":"blobs/mazas-talak.svg","b2":"blobs/nincs.png"}}` }), 'bad_blob_manifest'],
    ['the map holds a path', artifactValtozat({ 'project/blobs.json': `{"blobs":{"${ARTIFACT_BLOB_ID}":"../blobs/mazas-talak.svg"}}` }), 'bad_blob_manifest'],
    ['a board references a blob not packed', artifactValtozat({ 'project/Szolgaltatasok.dc.html': '<x-dc><img src="/_blob/hianyzo99"></x-dc>' }), 'missing_blob', '/_blob/hianyzo99'],
  ];
  const store = tar();
  for (const [nev, buf, kod, fajl] of esetek) {
    const z = zipEllenoriz(buf);
    assert.ok(!z.ok, nev);
    if (z.ok) continue;
    assert.equal(z.error, kod, nev);
    assert.deepEqual([z.message, z.nextStep], [DESIGN_UZENETEK[z.error].message, DESIGN_UZENETEK[z.error].nextStep], `${nev}: the fixed sentence`);
    if (fajl) assert.equal(z.fajl, fajl, nev);
    const t = await designTarol(store, { archivum: buf, jegy: jegy(`j-${nev}`) });
    assert.equal(!t.ok && t.error, kod, nev);
  }
  assert.deepEqual(await designVerziok(store), [], 'nothing stored');
});

test('DU-04 a stored artifact version remembers its shape; get_design names it and returns canvas.json before the boards', async () => {
  const store = tar();
  const e = await designTarol(store, { archivum: artifactZip(), jegy: jegy('j1') }, new Date('2026-11-06T10:00:00Z'));
  assert.ok(e.ok, JSON.stringify(e));
  const m = await designManifest(store, 1);
  assert.deepEqual([m?.forma, m?.blobok, m?.atirasok, m?.fajlok.length], ['artifact', { [ARTIFACT_BLOB_ID]: 'blobs/mazas-talak.svg' }, 2, 7]);
  assert.match(dekod((await store.read('design/v1/archivum/project/Main.dc.html'))!.bytes), /src="blobs\/mazas-talak\.svg"/, 'stored rewritten');
  assert.deepEqual(
    ((await designOlvas(store)) as { verziok: { forma: string }[] }).verziok.map((v) => v.forma),
    ['artifact'],
  );
  const v = await designOlvas(store, { version: 1 });
  assert.ok(v.ok && 'tartalom' in v, JSON.stringify(v));
  assert.equal(v.forma, 'artifact');
  assert.deepEqual(v.tartalom.map((t) => t.ut), [
    'archivum/project/canvas.json',
    'archivum/project/Main.dc.html',
    'archivum/project/Poszt-nyitas.dc.html',
    'archivum/project/Szolgaltatasok.dc.html',
  ]);
  assert.equal(v.fajlok.find((f) => f.ut === 'archivum/project/blobs/mazas-talak.svg')?.fajta, 'kep', 'the image is listed, never inline');
});

test('DU-05 the route answers with the shape; a manifest from before design-utod reads as `archivum`', async () => {
  const store = tar();
  const j = (await designJegyKiad(TITOK, 'https://studio.example', 'e-9'))!;
  const fd = new FormData();
  fd.set('file', new Blob([artifactZip() as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'design.zip');
  const r = await designFeltoltes(new Request('https://studio.example/api/studio/design-upload/', { method: 'POST', headers: { authorization: `Bearer ${j.ticket}` }, body: fd }), {
    store,
    titok: TITOK,
    kapu: async () => {
      throw new Error('no gate needed');
    },
    kapuHiba: () => Response.json({}, { status: 401 }),
  });
  const b = (await r.json()) as Record<string, unknown>;
  assert.deepEqual([r.status, b.verzio, b.forma], [200, 1, 'artifact']);
  assert.match(String(b.nextStep), /Claude Design artifact/);

  const regi: DesignManifest = { schema: 1, verzio: 2, feltoltve: '2026-10-26T01:00:00.000Z', szerkeszto: 'e', jegy: 'j-regi', archivum: { sha256: 'x', bajt: 1 }, kiserok: [], fajlok: [] };
  await store.commit([{ op: 'put', path: 'design/v2/manifest.json', bytes: szoveg(JSON.stringify(regi)) }], { message: 'régi manifest' });
  const l = (await designOlvas(store)) as { verziok: { verzio: number; forma: string }[] };
  assert.deepEqual(l.verziok.map((v) => [v.verzio, v.forma]), [[1, 'artifact'], [2, 'archivum']]);
  assert.equal(manifestForma(regi), 'archivum');
});

test('DF-EN design-upload error messages speak EN when AI surface language is "en" (studio-i18n-en 5.1)', async () => {
  const { resolveCopy } = await import('../copy-resolver.ts');
  const keys = [
    'mcp.designUpload.notConfigured', 'mcp.designUpload.badTicket', 'mcp.designUpload.ticketUsed',
    'mcp.designUpload.badRequest', 'mcp.designUpload.tooLarge', 'mcp.designUpload.notAZip',
    'mcp.designUpload.unsafePath', 'mcp.designUpload.tooManyFiles', 'mcp.designUpload.noDesignPage',
    'mcp.designUpload.conflict',
  ] as const;
  for (const key of keys) {
    const msg = resolveCopy(key, {}, 'en');
    assert.doesNotMatch(msg, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `${key} not EN: ${msg}`);
  }
});
