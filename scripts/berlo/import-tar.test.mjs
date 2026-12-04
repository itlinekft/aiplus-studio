// THE EXISTING-SITE IMPORT's tests — tasks 4.1 and 4.2 of the tenant-import change (spec `existing-site-import`). `check:tenant` runs them.
//
// The fixture is a small synthetic store built here (no real tenant's data): a home page on core blocks, a home page
// in the second locale carrying a type the map renames, a page on a template the map renames (published and draft),
// an editors file with a hash, and files that must travel byte-identical.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { after, test } from 'node:test';

import { ROOT } from './leiro.mjs';
import { EDITORS, importTar, terkepHibai } from './import-tar.mjs';
import { L1_LANDING_ALLOW, allowFor } from '../../src/lib/blocks/templates.ts';
import { KNOWN_TYPES } from '../../src/lib/blocks/registry.ts';
import { validatePage } from '../../src/lib/blocks/block-model.ts';
import { allowBovitve } from '../../src/lib/blocks/berlo-tipusok.ts';
import { allowIgazitas, readPublishedDocument } from '../../src/lib/blocks/read.ts';
import { resetContentStoreForTests } from '../../src/lib/content-store/server.ts';
import { createFileStore } from '../../src/lib/content-store/store-file.ts';
import { readOldal } from '../../src/lib/oldal/read.ts';
import { kapuAktiv } from '../../src/lib/oldal/kapu.ts';

const LEIRO = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const KOZONSEGES = {}; // the public host: STUDIO_ENABLED unset (src/lib/oldal/kapu.ts)

const doc = (o) => `${JSON.stringify(o, null, 2)}\n`;
const FORRAS = {
  'README.md': 'Content store\n',
  'content/editors.json': '{"schema":1,"editors":[{"id":"a","passwordHash":"scrypt$16384$8$1$x"}]}\n',
  'content/nav.hu.json': '{"v":1,"header":[{"href":"/termek","label":"Termék"}]}',
  'content/articles/egy.json': '{ "title":"Nem kanonikus formázás" }',
  'content/pages/landing.hu.json': doc({
    path: 'landing',
    template: 'l1-landing',
    allow: [...L1_LANDING_ALLOW],
    seo: { title: 'Főoldal', description: 'A főoldal leírása' },
    blocks: [{ id: 'hero', type: 'landing-hero', props: { title: 'Üdv az importált lapon' } }],
  }),
  'content/pages/landing.en.json': doc({
    path: 'landing',
    template: 'l1-landing',
    allow: [...L1_LANDING_ALLOW, 'csalad-sav'],
    seo: { title: 'Home', description: 'The home page' },
    blocks: [
      { id: 'hero', type: 'landing-hero', props: { title: 'Welcome' } },
      { id: 'sav', type: 'csalad-sav', props: { items: [] } },
    ],
  }),
  'content/pages/termek.hu.json': doc({
    path: 'termek',
    template: 'l6-csalad',
    allow: ['csalad-bemutato', 'solution-faq'],
    seo: { title: 'Termék', description: 'Termék' },
    blocks: [
      { id: 'csalad-bemutato', type: 'csalad-bemutato', props: {} },
      { id: 'masik', type: 'csalad-bemutato', props: {} },
      { id: 'gyik', type: 'solution-faq', props: { items: [] } },
    ],
  }),
  'content/pages-draft/termek.hu.json': doc({
    path: 'termek',
    template: 'l6-csalad',
    allow: ['csalad-bemutato', 'solution-faq'],
    blocks: [{ id: 'csalad-bemutato', type: 'csalad-bemutato', props: {} }],
  }),
};
const KEP = new Uint8Array([0, 255, 1, 2, 137, 80]);

const TERKEP = {
  v: 1,
  blokkTipusok: { 'csalad-sav': 'tenant-csalad-sav', 'csalad-bemutato': 'tenant-csalad-bemutato' },
  sablonok: { 'l6-csalad': 'tenant-l6-csalad' },
  // 2 pages (published + draft) on the renamed template; 1 + 2 + 1 block instances; 3 allow entries
  vart: { lapok: 2, blokkok: 4, allow: 3 },
};

const ideiglenes = [];
after(() => {
  for (const d of ideiglenes) rmSync(d, { recursive: true, force: true });
});

function forras(felul = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'import-tar-forras-'));
  ideiglenes.push(dir);
  for (const [f, s] of Object.entries({ ...FORRAS, ...felul })) {
    if (s === null) continue;
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  }
  writeFileSync(join(dir, 'content', 'kep.bin'), KEP);
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  return dir;
}

const ujCel = () => {
  const d = mkdtempSync(join(tmpdir(), 'import-tar-cel-'));
  ideiglenes.push(d);
  return join(d, 'ki');
};

function csendes() {
  const sorok = [];
  const fel = (...a) => void sorok.push(a.join(' '));
  return { naplo: { log: fel, warn: fel, error: fel }, sorok };
}

function futtat(opts = {}) {
  const n = csendes();
  const f = opts.forras ?? forras();
  const cel = opts.cel ?? ujCel();
  const r = importTar({ forras: f, cel, terkep: opts.terkep ?? TERKEP, leiro: opts.leiro ?? LEIRO, allapot: opts.allapot ?? 'elo', elesitve: opts.elesitve, naplo: n.naplo });
  return { ...r, forras: f, cel, sorok: n.sorok };
}

/** Every file under `dir` → its bytes (relative, `/`-separated). */
function fa(dir) {
  const ki = {};
  const lep = (d) => {
    for (const n of readdirSync(d)) {
      const ut = join(d, n);
      if (statSync(ut).isDirectory()) lep(ut);
      else ki[relative(dir, ut).split(sep).join('/')] = readFileSync(ut);
    }
  };
  lep(dir);
  return ki;
}

const json = (cel, f) => JSON.parse(readFileSync(join(cel, f), 'utf8'));

test('the map renames types and templates, editors.json is stripped, everything else is byte-identical', () => {
  const r = futtat();
  assert.equal(r.irt, true, r.sorok.join('\n'));
  assert.deepEqual(r.hibak, []);
  assert.deepEqual({ lapok: r.szamok.lapok, blokkok: r.szamok.blokkok, allow: r.szamok.allow, ismeretlen: r.szamok.ismeretlen }, { lapok: 2, blokkok: 4, allow: 3, ismeretlen: 0 });

  const ki = fa(r.cel);
  assert.ok(!(EDITORS in ki), 'editors.json must not travel');
  assert.ok(!('.git/HEAD' in ki), '.git is not content');
  for (const f of ['README.md', 'content/nav.hu.json', 'content/articles/egy.json', 'content/pages/landing.hu.json']) {
    assert.deepEqual(ki[f], readFileSync(join(r.forras, f)), `${f} must be byte-identical`);
  }
  assert.deepEqual(new Uint8Array(ki['content/kep.bin']), KEP);

  const termek = json(r.cel, 'content/pages/termek.hu.json');
  assert.equal(termek.template, 'tenant-l6-csalad');
  assert.deepEqual(termek.allow, ['tenant-csalad-bemutato', 'solution-faq']);
  assert.deepEqual(termek.blocks.map((b) => [b.id, b.type]), [['csalad-bemutato', 'tenant-csalad-bemutato'], ['masik', 'tenant-csalad-bemutato'], ['gyik', 'solution-faq']], 'ids are the instances\', never renamed');
  assert.equal(json(r.cel, 'content/pages-draft/termek.hu.json').template, 'tenant-l6-csalad', 'drafts are renamed too');
  assert.deepEqual(r.deklaraciok, { 'tenant-csalad-sav': ['l1-landing'], 'tenant-csalad-bemutato': ['tenant-l6-csalad'] });

  assert.equal(readFileSync(join(r.cel, 'content/oldal.json'), 'utf8'), '{"v":1,"allapot":"elo"}\n');
  assert.deepEqual(json(r.cel, 'content/ceg.json'), { v: 1, email: LEIRO.org.contactEmail, terulet: LEIRO.org.serviceArea });
});

test('a count that does not match stops the run before writing, and names the difference', () => {
  const r = futtat({ terkep: { ...TERKEP, vart: { ...TERKEP.vart, blokkok: 5 } } });
  assert.equal(r.irt, false);
  assert.ok(
    r.hibak.some((h) => /^ERROR I1 blokkok: várt 5, talált 4 \(−1\)/.test(h)),
    `the I1 line names the counter and the difference: ${r.hibak.join(' | ')}`,
  );
  assert.equal(existsSync(r.cel), false, 'nothing is written');
  assert.ok(!readdirSync(dirname(r.cel)).length, 'not even a temp directory');
});

test('a second run on the same input produces the same output', () => {
  const f = forras();
  const a = futtat({ forras: f });
  const b = futtat({ forras: f });
  assert.equal(a.irt && b.irt, true);
  const [fa1, fa2] = [fa(a.cel), fa(b.cel)];
  assert.deepEqual(Object.keys(fa1).sort(), Object.keys(fa2).sort());
  for (const k of Object.keys(fa1)) assert.deepEqual(fa1[k], fa2[k], `${k} differs between two runs`);
});

test('a type the map does not cover is unknown: the run stops and reports it', () => {
  const r = futtat({ terkep: { ...TERKEP, blokkTipusok: { 'csalad-sav': 'tenant-csalad-sav' }, vart: { lapok: 2, blokkok: 1, allow: 1 } } });
  assert.equal(r.irt, false);
  assert.ok(r.hibak.some((h) => /^ERROR I2 content\/pages\/termek\.hu\.json: ismeretlen blokktípus "csalad-bemutato"/.test(h)), r.hibak.join(' | '));
  assert.ok(r.szamok.ismeretlen > 0);
  assert.equal(existsSync(r.cel), false);
});

test('the core validation refuses a page the map leaves broken (a block not on its allow list)', () => {
  const rossz = JSON.parse(FORRAS['content/pages/termek.hu.json']);
  rossz.allow = ['csalad-bemutato'];
  const r = futtat({ forras: forras({ 'content/pages/termek.hu.json': doc(rossz) }), terkep: { ...TERKEP, vart: { lapok: 2, blokkok: 4, allow: 3 } } });
  assert.equal(r.irt, false);
  assert.ok(r.hibak.some((h) => /^ERROR I3 content\/pages\/termek\.hu\.json: .*NINCS ENGEDÉLYEZVE.*"solution-faq"/.test(h)), r.hibak.join(' | '));
});

test('never in place, never over a non-empty target', () => {
  const f = forras();
  const bent = futtat({ forras: f, cel: join(f, 'content', 'ki') });
  assert.equal(bent.irt, false);
  assert.ok(bent.hibak.some((h) => /^ERROR I6 cél: .* a forráson belül/.test(h)));
  assert.equal(existsSync(join(f, 'content', 'ki')), false);

  const cel = ujCel();
  mkdirSync(cel);
  writeFileSync(join(cel, 'regi.txt'), 'előző előnézet');
  const tele = futtat({ forras: f, cel });
  assert.equal(tele.irt, false);
  assert.ok(tele.hibak.some((h) => /^ERROR I6 cél: .* nem üres/.test(h)));
  assert.deepEqual(readdirSync(cel), ['regi.txt'], 'the existing target is untouched');

  const ures = ujCel();
  mkdirSync(ures);
  assert.equal(futtat({ forras: f, cel: ures }).irt, true, 'an empty directory is a fresh target');
});

test('the map is checked: no core name is renamed, every target carries the tenant- prefix', () => {
  assert.deepEqual(terkepHibai(TERKEP), []);
  const h = terkepHibai({ ...TERKEP, blokkTipusok: { 'solution-faq': 'tenant-gyik', 'csalad-sav': 'csalad-sav-2' }, sablonok: { 'l2-solution': 'tenant-l2' } });
  assert.ok(h.some((x) => /„solution-faq" mag-név/.test(x)), h.join(' | '));
  assert.ok(h.some((x) => /csalad-sav-2.*tenant-előtagú/.test(x)), h.join(' | '));
  assert.ok(h.some((x) => /„l2-solution" mag-név/.test(x)), h.join(' | '));
  assert.ok(terkepHibai({ ...TERKEP, vart: { lapok: 2 } }).some((x) => /vart\.blokkok/.test(x)));
  const r = futtat({ terkep: { ...TERKEP, sablonok: { 'l6-csalad': 'l6-csalad-uj' } } });
  assert.equal(r.irt, false);
  assert.ok(r.hibak.some((h) => /^ERROR I4 térkép:/.test(h)));
});

test('ceg.json: the source\'s own valid file wins field by field; an invalid one stops the run', () => {
  const sajat = futtat({ forras: forras({ 'content/ceg.json': '{"v":1,"email":"iroda@pelda.hu","telefon":"+36 1 234 5678"}\n' }) });
  assert.equal(sajat.irt, true, sajat.hibak.join(' | '));
  assert.deepEqual(json(sajat.cel, 'content/ceg.json'), { v: 1, telefon: '+36 1 234 5678', email: 'iroda@pelda.hu', terulet: LEIRO.org.serviceArea });

  const rossz = futtat({ forras: forras({ 'content/ceg.json': '{"v":1,"email":"nem cím"}' }) });
  assert.equal(rossz.irt, false);
  assert.ok(rossz.hibak.some((h) => /^ERROR I5 ceg: .*\(email\)/.test(h)), rossz.hibak.join(' | '));
});

test('oldal.json: the operator\'s state; the go-live time is kept only when the source was live too', () => {
  const elo = futtat({ forras: forras({ 'content/oldal.json': '{"v":1,"allapot":"elo","elesitve":"2026-10-28T17:06:18+01:00","elsoKapcsolat":"2026-10-20T10:00:00Z"}\n' }) });
  assert.equal(readFileSync(join(elo.cel, 'content/oldal.json'), 'utf8'), '{"v":1,"allapot":"elo","elesitve":"2026-10-28T17:06:18+01:00"}\n', 'the first MCP contact is the old Studio\'s, not carried');
  const epul = futtat({ forras: elo.forras, allapot: 'epul' });
  assert.equal(readFileSync(join(epul.cel, 'content/oldal.json'), 'utf8'), '{"v":1,"allapot":"epul"}\n');
  const rossz = futtat({ allapot: 'kesz' });
  assert.equal(rossz.irt, false);
  assert.ok(rossz.hibak.some((h) => /^ERROR I5 oldal:/.test(h)));
});

// ── 4.2: an imported site is live, not under construction ─────────────────────────────────────────────────────────

test('4.2 the imported store reads as live, and its home page renders the imported content, not EpulLap', async () => {
  const r = futtat();
  assert.equal(r.irt, true);
  const elotte = createFileStore(join(r.forras, 'content'));
  const utana = createFileStore(join(r.cel, 'content'));
  const csend = console.warn;
  console.warn = () => {};
  try {
    // Without the import's oldal.json the core fails closed: the public host would show the construction page.
    const regi = await readOldal(elotte);
    assert.deepEqual([regi.allapot, regi.hiba, kapuAktiv(regi.allapot, KOZONSEGES)], ['epul', 'hianyzik', true]);
    const uj = await readOldal(utana);
    assert.deepEqual([uj.allapot, uj.hiba, kapuAktiv(uj.allapot, KOZONSEGES)], ['elo', null, false], 'the home page takes the document branch, not EpulLap');
  } finally {
    console.warn = csend;
  }

  // The home page's document, through the core's public read (file backend, the same code the route runs).
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = join(r.cel, 'content');
  resetContentStoreForTests();
  try {
    const lap = await readPublishedDocument('landing', 'hu');
    assert.ok(lap, 'the published home page is read');
    assert.equal(lap.template, 'l1-landing');
    assert.deepEqual(lap.blocks.map((b) => [b.type, b.props.title]), [['landing-hero', 'Üdv az importált lapon']]);
  } finally {
    delete process.env.STUDIO_CONTENT_BACKEND;
    delete process.env.STUDIO_CONTENT_DIR;
    resetContentStoreForTests();
  }

  // The operator's choice is respected: imported as `epul`, the public host shows the construction page.
  const epul = futtat({ forras: r.forras, allapot: 'epul' });
  assert.equal(kapuAktiv((await readOldal(createFileStore(join(epul.cel, 'content')))).allapot, KOZONSEGES), true);
});

test('4.2 a renamed tenant block on a core template passes the core\'s read check once the tenant declares what the run reported', () => {
  const r = futtat();
  const lap = json(r.cel, 'content/pages/landing.en.json');
  // The composition of `validateStoredDocument` (read.ts) with a tenant declaration instead of the reference tenant's.
  const olvas = (dekl) =>
    validatePage(allowIgazitas(structuredClone(lap), 'landing', 'en', allowBovitve(allowFor(lap.template), lap.template, dekl)), [...KNOWN_TYPES, ...dekl.map((d) => d.type)]);
  const dekl = Object.entries(r.deklaraciok).map(([type, templates]) => ({ type, label: type, templates }));
  assert.deepEqual(olvas(dekl).blocks.map((b) => b.type), ['landing-hero', 'tenant-csalad-sav']);
  assert.throws(() => olvas([]), /Ismeretlen blokktípus: "tenant-csalad-sav"/, 'undeclared, the core refuses it by name');
});

test('SS-08 cegLeirobol (studio-self-host-setup D5): a null phone or tax number is skipped, a missing one too, a value is kept', async () => {
  const { cegLeirobol } = await import('./import-tar.mjs');
  const alap = { contactEmail: 'info@pelda.hu' };
  assert.deepEqual(cegLeirobol({ org: { ...alap, phone: null, taxNumber: null } }), { v: 1, email: 'info@pelda.hu' });
  assert.deepEqual(cegLeirobol({ org: { ...alap } }), { v: 1, email: 'info@pelda.hu' });
  assert.deepEqual(cegLeirobol({ org: { ...alap, phone: '+36 1 234 5678', taxNumber: '12345678-1-23' } }), {
    v: 1,
    telefon: '+36 1 234 5678',
    email: 'info@pelda.hu',
    adoszam: '12345678-1-23',
  });
});
