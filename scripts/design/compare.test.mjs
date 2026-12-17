// The comparison of the design recipe (selfhost-design-recipe D5): the only guard of the route. Every row is a pure
// function and has a case here that fails without a browser; one browser test runs the whole path. Invented content.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { NYELVEK as LANGS } from '../katalogus.mjs';
import { msg } from '../studio-admin/messages.mjs';
import { listTree } from './content-paths.mjs';
import { EXIT, FINDING_KINDS, ROWS, CompareStop, backgroundRow, comparePair, embedRow, fingerprint, fontRow, formRow, headRow, hiddenTextRow, judge, leftOut, linkRow, loadRow, pageRow, pictureRow, readPairs, readPass, recordAnswer, renderSheet, replacementTables, runCompare, sheetId, textRow, treeHash, writeRound } from './compare.mjs';
import { colourBands, embedOf, familyName, linkTarget, occurrences, pictureId, stream, words } from './extract.mjs';
import { takeSource } from './source.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
/** The proof sets this: the browser test then fails without Chromium instead of being skipped. */
const PROOF = process.env.DESIGN_PROOF === '1';
const FIXTURES = JSON.parse(readFileSync(join(ROOT, 'src/lib/studio/__fixtures__/foreign-text-fixtures.json'), 'utf8')).fixtures;
const HASH = (c) => c.repeat(64);
const ANSWER = 'A fagyvédelmet novemberben érdemes feltenni.';
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const unit = (text, extra = {}) => ({ text, words: words(text), visible: true, openable: false, heading: false, family: 'inter', size: 16, ...extra });
const picture = (id, extra = {}) => ({ id, label: id.slice(0, 20), kind: 'img', alt: null, icon: false, loaded: true, rendered: true, ...extra });
/** A read page in the shape `normalisePage` gives. */
const pg = (over = {}) => ({
  status: 200, ok: true, units: [], links: [], pictures: [], head: { title: '', description: '', share: '' }, embeds: [], forms: [],
  fonts: { heading: null, body: null }, bands: [], overflow: null, unloaded: [], height: 2000, ...over,
});
const kinds = (findings) => findings.map((f) => f.kind);
const stops = (key) => (e) => e instanceof CompareStop && e.key === key && e.code === EXIT.USAGE;

// ── the rows ─────────────────────────────────────────────────────────────────────────────────

test('the table of the rows: the head is judged against the live site only, font and background against the design only', () => {
  const by = Object.fromEntries(ROWS.map((r) => [r.id, [r.carry, r.look]]));
  assert.deepEqual(by, { page: [true, true], text: [true, true], 'hidden-text': [true, true], link: [true, true], picture: [true, true], head: [true, false], embed: [true, true], form: [true, true], load: [true, true], font: [false, true], background: [false, true] });
  const lostTitle = [pg({ head: { title: 'Kertpróba', description: '', share: '' } }), pg()];
  assert.deepEqual(kinds(comparePair(...lostTitle, { run: 'carry', width: 1440 })), ['title-lost']);
  assert.deepEqual(comparePair(...lostTitle, { run: 'look', width: 1440 }), []);
  const otherFont = [pg({ fonts: { heading: 'fraunces', body: 'inter' } }), pg({ fonts: { heading: 'inter', body: 'inter' } })];
  assert.deepEqual(comparePair(...otherFont, { run: 'carry', width: 1440 }), []);
  assert.deepEqual(kinds(comparePair(...otherFont, { run: 'look', width: 1440 })), ['font-differs']);
});

test('a page that is missing or not 200 is a finding on its own, and nothing else of the pair is judged', () => {
  assert.deepEqual(pageRow(pg(), pg({ status: 404, ok: false })), [{ kind: 'page-missing', side: 'preview', status: 404 }]);
  assert.deepEqual(pageRow(pg({ status: 0, ok: false, error: 'timeout' }), pg()), [{ kind: 'page-missing', side: 'before', status: 0 }]);
  assert.deepEqual(comparePair(pg({ units: [unit('Szöveg')] }), pg({ status: 500, ok: false }), { run: 'carry', width: 390 }), [{ run: 'carry', kind: 'page-missing', side: 'preview', status: 500 }]);
  assert.deepEqual(pageRow(pg(), pg()), []);
});

test('a lost text is named; white space, letter case and how the words are split over elements do not matter', () => {
  const before = pg({ units: [unit('Mikor kell a fagyvédelem?'), unit(ANSWER, { visible: false, openable: true }), unit('Árak', { heading: true }), unit('Az árak az áfát tartalmazzák.')] });
  const lost = textRow(before, pg({ units: [unit('Mikor kell a fagyvédelem?'), unit('Árak'), unit('Az árak az áfát tartalmazzák.')] }));
  assert.deepEqual(lost, [{ kind: 'text-lost', text: ANSWER, before: 1, after: 0 }]);
  // the same words in other boxes, other case, other spacing
  const regrouped = pg({ units: [unit('MIKOR KELL'), unit('a  fagyvédelem?'), unit('A fagyvédelmet novemberben'), unit('érdemes feltenni.'), unit('árak'), unit('Az árak az áfát tartalmazzák.')] });
  assert.deepEqual(textRow(before, regrouped), []);
  // a lost heading is a finding even though its word still stands in a sentence
  const noHeading = pg({ units: before.units.filter((u) => u.text !== 'Árak') });
  assert.deepEqual(textRow(before, noHeading), [{ kind: 'text-lost', text: 'Árak', before: 2, after: 1 }]);
  // a changed digit is a lost text; half a word is not the word
  assert.equal(textRow(pg({ units: [unit('Ár: 12 000 Ft')] }), pg({ units: [unit('Ár: 12 009 Ft')] })).length, 1);
  assert.equal(textRow(pg({ units: [unit('Igen')] }), pg({ units: [unit('Igenis')] })).length, 1);
  assert.equal(occurrences(stream([unit('a a a')]), 'a'), 3);
});

test("a declared replacement counts only when the person's own text is on the preview", () => {
  const pairs = readPairs({ pages: [{ path: '/' }], replacements: [{ kind: 'text', design: 'Minta Kertészet', live: 'Kertpróba Kft.' }, { kind: 'picture', design: HASH('a'), live: `${HASH('b')}.jpg` }, { kind: 'link', design: '/minta', live: '/kapcsolat' }] });
  const ctx = { run: 'look', width: 1440, replacements: replacementTables(pairs.replacements), usedReplacements: new Set() };
  const design = pg({ units: [unit('MINTA  kertészet')], pictures: [picture(`asset:${HASH('a')}`)], links: ['/minta'] });
  assert.deepEqual(comparePair(design, pg({ units: [unit('Kertpróba Kft.')], pictures: [picture(`asset:${HASH('b')}`)], links: ['/kapcsolat'] }), ctx), []);
  assert.deepEqual([...ctx.usedReplacements].sort(), [0, 1, 2]);
  const missing = comparePair(design, pg({ units: [unit('Minta Kertészet')], pictures: [picture(`asset:${HASH('a')}`)], links: ['/minta'] }), ctx);
  assert.deepEqual(kinds(missing), ['text-lost', 'link-lost', 'picture-lost']);
  assert.equal(missing[0].replacedBy, 'Kertpróba Kft.');
  // one to one: neither side of a replacement may stand twice
  for (const replacements of [[{ kind: 'text', design: 'A', live: 'X' }, { kind: 'text', design: 'a', live: 'Y' }], [{ kind: 'text', design: 'A', live: 'X' }, { kind: 'text', design: 'B', live: 'x' }]]) {
    assert.throws(() => readPairs({ pages: [{ path: '/' }], replacements }), (e) => stops('pairs-invalid')(e) && e.detail.reason === 'replacement-not-one-to-one');
  }
});

test('a text that is drawn on the old side and hidden on the preview with no opening control is a finding', () => {
  const before = pg({ units: [unit('Hívjon minket hétköznap.'), unit(ANSWER, { visible: false, openable: true })] });
  assert.deepEqual(hiddenTextRow(before, pg({ units: [unit('Hívjon minket hétköznap.', { visible: false }), unit(ANSWER, { visible: false, openable: true })] })), [{ kind: 'text-hidden', text: 'Hívjon minket hétköznap.', before: 1, after: 0 }]);
  // an answer that could be opened and now is only hidden
  assert.deepEqual(kinds(hiddenTextRow(before, pg({ units: [unit('Hívjon minket hétköznap.'), unit(ANSWER, { visible: false })] }))), ['text-hidden']);
  // behind an opening control it is not lost, and a text that is gone altogether belongs to the text row
  assert.deepEqual(hiddenTextRow(before, pg({ units: [unit('Hívjon minket hétköznap.', { visible: false, openable: true }), unit(ANSWER)] })), []);
  assert.deepEqual(hiddenTextRow(before, pg({ units: [unit(ANSWER)] })), []);
});

test('a lost link target, a lost picture and the head fields are findings', () => {
  assert.deepEqual(linkRow(pg({ links: ['/kapcsolat', 'tel:+3612345678', 'https://example.org/x'] }), pg({ links: ['/kapcsolat', 'https://example.org/x'] })), [{ kind: 'link-lost', target: 'tel:+3612345678' }]);
  const old = pg({ pictures: [picture(`asset:${HASH('a')}`, { alt: 'Frissen ültetett fa' }), picture(`asset:${HASH('c')}`, { kind: 'background' }), picture('url:/tema/ikon.svg', { icon: true })] });
  const lostBackground = pictureRow(old, pg({ pictures: [picture(`asset:${HASH('a')}`)] }));
  assert.deepEqual(lostBackground.map((f) => [f.kind, f.picture, f.place]), [['picture-lost', `asset:${HASH('c')}`, 'background']]);
  assert.deepEqual(pictureRow(old, pg({ pictures: [picture(`asset:${HASH('c')}`), picture(`asset:${HASH('a')}`, { kind: 'background' })] })), []);
  const head = { title: 'Kertpróba – kertépítés', description: 'Kertet tervezünk és építünk.', share: `asset:${HASH('d')}` };
  assert.deepEqual(headRow(pg({ head, pictures: old.pictures }), pg({ head, pictures: [picture(`asset:${HASH('a')}`, { alt: 'frissen  ültetett FA' })] })), []);
  assert.deepEqual(kinds(headRow(pg({ head, pictures: old.pictures }), pg({ head: { title: 'Új cím', description: '', share: '' }, pictures: [picture(`asset:${HASH('a')}`, { alt: '' })] }))), ['title-lost', 'description-lost', 'share-picture-lost', 'alt-lost']);
});

test('a lost embed and a lost form field are findings; against a design they are matched by kind', () => {
  const map = ['map:google', 'video:youtube:abc123'];
  assert.deepEqual(embedRow(pg({ embeds: map }), pg({ embeds: ['video:youtube:zzz999'] }), { run: 'carry' }), [{ kind: 'embed-lost', embed: 'map:google' }, { kind: 'embed-lost', embed: 'video:youtube:abc123' }]);
  assert.deepEqual(embedRow(pg({ embeds: map }), pg({ embeds: ['video:youtube:zzz999', 'map:openstreetmap'] }), { run: 'look' }), []);
  assert.deepEqual(embedRow(pg({ embeds: ['video:youtube:a', 'video:youtube:b'] }), pg({ embeds: ['video:youtube:a'] }), { run: 'look' }), [{ kind: 'embed-lost', embed: 'video' }]);
  const field = (name, type, required = false) => ({ name, type, required });
  const form = [field('nev', 'text', true), field('email', 'email', true), field('uzenet', 'textarea')];
  assert.deepEqual(formRow(pg({ forms: [form] }), pg({ forms: [[...form, field('telefon', 'tel')]] }), { run: 'carry' }), []);
  assert.deepEqual(formRow(pg({ forms: [form] }), pg({ forms: [[field('nev', 'text', true), field('email', 'email')]] }), { run: 'carry' }), [{ kind: 'form-fields-lost', fields: ['email:email:required', 'uzenet:textarea'] }]);
  assert.deepEqual(formRow(pg({ forms: [form] }), pg(), { run: 'carry' }), [{ kind: 'form-fields-lost', fields: ['email:email:required', 'nev:text:required', 'uzenet:textarea'] }]);
  assert.deepEqual(formRow(pg({ forms: [[field('', 'text'), field('', 'email'), field('', 'textarea')]] }), pg({ forms: [form] }), { run: 'look' }), []);
  assert.deepEqual(formRow(pg({ forms: [[field('', 'text'), field('', 'select')]] }), pg({ forms: [form] }), { run: 'look' }), [{ kind: 'form-fields-lost', fields: ['select'] }]);
});

test('an image that did not load is a finding, and a page wider than the screen is one at 390', () => {
  const after = pg({ unloaded: ['/api/assets/x.jpg'], overflow: { scrollWidth: 520, viewport: 390 } });
  assert.deepEqual(loadRow(pg(), after, { width: 390 }), [{ kind: 'image-unloaded', picture: '/api/assets/x.jpg' }, { kind: 'overflow', scrollWidth: 520, viewport: 390 }]);
  assert.deepEqual(kinds(loadRow(pg(), after, { width: 1440 })), ['image-unloaded']);
  // the same finding of both runs is one finding on the page
  const both = [...comparePair(pg(), after, { run: 'carry', width: 390 }), ...comparePair(pg(), after, { run: 'look', width: 390 })];
  assert.equal(new Set(both.map((f) => JSON.stringify(f))).size, 2);
  assert.ok(both.every((f) => f.run === 'preview'));
});

test("another heading or body font than the design's is a finding", () => {
  const design = pg({ fonts: { heading: 'fraunces', body: 'inter' } });
  assert.deepEqual(fontRow(design, pg({ fonts: { heading: 'fraunces', body: 'inter' } })), []);
  assert.deepEqual(fontRow(design, pg({ fonts: { heading: 'inter', body: 'arial' } })), [{ kind: 'font-differs', role: 'heading', design: 'fraunces', preview: 'inter' }, { kind: 'font-differs', role: 'body', design: 'inter', preview: 'arial' }]);
  assert.equal(familyName('"__Fraunces_a1b2c3", "__Fraunces_Fallback_a1b2c3", serif'), 'fraunces');
  assert.equal(familyName("'Playfair Display', serif"), familyName('__Playfair_Display_0f9e8d'));
});

test('a lost hero background names the section and both colours; a taller page with one more section passes', () => {
  const band = (colour, top = 0) => ({ top, bottom: top + 400, colour });
  const design = pg({ bands: [band('#0b1f23'), band('#ffffff', 400), band('#f5efe6', 800), band('#0b1f23', 1200)] });
  // the dark hero became light; the dark footer is still there and must not stand in for the hero
  const lightHero = pg({ bands: [band('#f8fafc'), band('#ffffff', 400), band('#f5efe6', 800), band('#0b1f23', 1200)] });
  assert.deepEqual(backgroundRow(design, lightHero), [{ kind: 'background-missing', section: 1, top: 0, design: '#0b1f23', preview: '#f8fafc' }]);
  const taller = pg({ bands: [band('#0c2024'), band('#ffffff', 700), band('#e0f2fe', 1300), band('#f4eee5', 1700), band('#0b1f23', 2600)] });
  assert.deepEqual(backgroundRow(design, taller), []);
  assert.deepEqual(kinds(backgroundRow(design, pg({ bands: [band('#ffffff')] }))), ['background-missing', 'background-missing', 'background-missing']);
  // the bands of a page: the nested section paints over its parent, a thin strip is not a section
  const boxes = [{ top: 0, bottom: 2000, colour: [255, 255, 255], order: 1 }, { top: 0, bottom: 500, colour: [11, 31, 35], order: 2 }, { top: 500, bottom: 560, colour: [200, 0, 0], order: 3 }, { top: 1500, bottom: 2000, colour: [11, 31, 35], order: 4 }];
  assert.deepEqual(colourBands(boxes, [255, 255, 255], 2000), [{ top: 0, bottom: 500, colour: '#0b1f23' }, { top: 560, bottom: 1500, colour: '#ffffff' }, { top: 1500, bottom: 2000, colour: '#0b1f23' }]);
});

test('links, pictures and embeds are read into one comparable form', () => {
  const base = 'http://127.0.0.1:4000/szolgaltatasok/';
  const own = ['mintakert.example'];
  assert.equal(linkTarget('/kapcsolat/', base, own), '/kapcsolat');
  assert.equal(linkTarget('https://www.mintakert.example/kapcsolat?x=1#urlap', base, own), '/kapcsolat?x=1#urlap');
  assert.equal(linkTarget('https://masik.example/a/', base, own), 'https://masik.example/a/');
  assert.equal(linkTarget('tel:+36 1 234-5678', base, own), 'tel:+3612345678');
  assert.equal(linkTarget('Kapcsolat.dc.html', 'http://127.0.0.1:5000/Fooldal.dc.html', [], new Map([['/Kapcsolat.dc.html', '/kapcsolat']])), '/kapcsolat');
  for (const none of ['#', '', 'javascript:void(0)']) assert.equal(linkTarget(none, base, own), null);
  // a stored picture is its content hash, whatever variant or optimiser address carries it
  const name = `${HASH('a')}.jpg`;
  for (const url of [`/api/assets/${name}`, `https://www.mintakert.example/api/assets/${name}?w=640`, `/_next/image?url=${encodeURIComponent(`/api/assets/${name}`)}&w=828&q=75`]) assert.equal(pictureId(url, {}, base, own), `asset:${HASH('a')}`, url);
  assert.equal(pictureId('blob:http://127.0.0.1:5000/1-2-3', { 'blob:http://127.0.0.1:5000/1-2-3': HASH('a') }), `asset:${HASH('a')}`);
  assert.equal(pictureId('/tema/logo.svg', {}, base, own), 'url:/tema/logo.svg');
  assert.equal(embedOf('https://www.youtube-nocookie.com/embed/abc123?start=4'), 'video:youtube:abc123');
  assert.equal(embedOf('https://www.google.com/maps/embed?pb=1'), 'map:google');
  assert.equal(words('Kert­építés  –  BUDAPESTEN!'), 'kertépítés budapesten');
});

// ── the pairs, the sheet id, the answers ─────────────────────────────────────────────────────

test('the pairs file is read strictly, and a page no pair names is a row of its own', () => {
  const pairs = readPairs({ pages: [{ path: '/' }, { path: '/kapcsolat/', live: '/elerhetoseg/', design: 'screen-02.html' }, { path: '/uj/', live: null, design: 'screen-01.html' }] }, ['screen-01.html', 'screen-02.html', 'screen-03.html']);
  assert.deepEqual(pairs.pages, [{ path: '/', live: '/', design: null }, { path: '/kapcsolat/', live: '/elerhetoseg/', design: 'screen-02.html' }, { path: '/uj/', live: null, design: 'screen-01.html' }]);
  assert.deepEqual(leftOut(['/', '/elerhetoseg', '/regi-akcio/', '/blog/'], ['screen-01.html', 'screen-02.html', 'screen-03.html'], pairs.pages), [{ side: 'live', ref: '/blog' }, { side: 'live', ref: '/regi-akcio' }, { side: 'design', ref: 'screen-03.html' }]);
  const bad = [{}, { pages: [] }, { pages: [{ path: 'kapcsolat' }] }, { pages: [{ path: '/' }, { path: '/' }] }, { pages: [{ path: '/', design: 'unknown.html' }] }, { pages: [{ path: '/', design: '../screen-01.html' }] }, { pages: [{ path: '/', accept: true }] },
    { pages: [{ path: '/a', live: '/x' }, { path: '/b', live: '/x/' }] }, { pages: [{ path: '/' }], leftOut: ['/blog'] }, { pages: [{ path: '/' }], replacements: [{ kind: 'page', design: 'a', live: 'b' }] }];
  for (const value of bad) assert.throws(() => readPairs(value, ['screen-01.html']), stops('pairs-invalid'), JSON.stringify(value));
});

const INPUTS = { commit: 'c'.repeat(40), drafts: 'd1', publishedState: 'p1', pairs: 'x1', source: 's1' };
const pageRows = (number, path, findings = [], pictures = { preview: 'png-1' }) =>
  [1440, 390].map((width) => ({ number, kind: 'page', path, width, live: path, design: null, status: { preview: 200 }, files: {}, pictures, pixels: {}, findings }));
/** A summary as `runCompare` returns it, built without a browser. */
function summaryOf(rows, { inputs = INPUTS, widths = [1440, 390], runs = ['carry', 'look'], round = 1 } = {}) {
  const keyed = rows.map((row) => {
    const key = row.kind === 'page' ? `page:${row.path}@${row.width}` : `left-out:${row.side}:${row.ref}`;
    const print = fingerprint([{ kind: 'print', findings: fingerprint(row.findings), pictures: row.pictures ?? null }]);
    return { ...row, key, fingerprint: fingerprint(row.findings), print };
  });
  return { v: 1, sheet: { id: sheetId(inputs), inputs }, round, at: '2026-12-08T10:00:00.000Z', widths, runs, rows: keyed, replacements: [], interactive: [], blocked: [] };
}
const leftOutRow = (number, side, ref) => ({ number, kind: 'left-out', side, ref, findings: [{ run: 'carry', kind: 'page-unpaired', side, ref }] });
const roundOf = (runDir, summary) => writeRound({ runDir, outDir: join(runDir, 'compare', `round-${summary.round}`), summary });
function runWith(summary) {
  const runDir = join(mkdtempSync(join(tmpdir(), 'design-compare-')), '.set', 'design', 'run-1');
  return { runDir, ...roundOf(runDir, summary) };
}
const say = (runDir, summary, page, extra = {}) => recordAnswer({ runDir, sheet: summary.sheet.id, page, answer: 'yes', words: 'igen, ez jó', ...extra });

test('nobody has looked: no finding and no yes does not pass, and the pages to judge are listed', () => {
  const summary = summaryOf([...pageRows(1, '/'), ...pageRows(2, '/kapcsolat/')]);
  const { runDir, verdict } = runWith(summary);
  assert.deepEqual([verdict.pass, verdict.toJudge, verdict.findings], [false, [1, 2], 0]);
  assert.equal(readPass(runDir), null);
  // one page and one width of the other is still not a pass
  say(runDir, summary, 1);
  assert.deepEqual(say(runDir, summary, 2, { width: 1440 }).verdict.toJudge, [2]);
  assert.equal(readPass(runDir), null);
  const done = say(runDir, summary, 2, { width: 390 });
  assert.equal(done.verdict.pass, true);
  assert.deepEqual([readPass(runDir).commit, readPass(runDir).sheet], [INPUTS.commit, summary.sheet.id]);
  // a no takes the pass away again; the tool takes no answer without the person's words
  assert.equal(recordAnswer({ runDir, sheet: summary.sheet.id, page: 1, answer: 'no', words: 'a fejléc nem jó' }).verdict.pass, false);
  assert.equal(readPass(runDir), null);
  for (const wrong of [{ words: '  ' }, { answer: 'maybe' }, { page: 9 }]) assert.throws(() => say(runDir, summary, 1, wrong), CompareStop);
  assert.throws(() => recordAnswer({ runDir, sheet: 'an-older-sheet', page: 1, answer: 'yes', words: 'igen' }), stops('stale-sheet'));
});

test('only one of the two widths, or only one of the two runs, never passes', () => {
  for (const partial of [{ widths: [1440] }, { runs: ['carry'] }, { runs: ['look'] }]) {
    const summary = summaryOf(pageRows(1, '/').filter((r) => (partial.widths ?? [1440, 390]).includes(r.width)), partial);
    const { runDir } = runWith(summary);
    const { verdict } = say(runDir, summary, 1);
    assert.deepEqual([verdict.pass, verdict.toJudge, verdict.partial.length], [false, [], 1], JSON.stringify(partial));
    assert.equal(readPass(runDir), null);
  }
});

test('a new finding under an old acceptance: the yes covers the findings it was given on and no other', () => {
  const lost = { run: 'carry', kind: 'text-lost', text: 'Régi akció', before: 1, after: 0 };
  const first = summaryOf(pageRows(1, '/', [lost]));
  const { runDir } = runWith(first);
  assert.equal(say(runDir, first, 1).verdict.pass, true);
  // the same sheet (code, drafts and content unchanged), but the page now also lost a picture
  const second = summaryOf(pageRows(1, '/', [lost, { run: 'carry', kind: 'picture-lost', picture: `asset:${HASH('a')}`, label: 'a.jpg', place: 'img' }]), { round: 2 });
  assert.equal(second.sheet.id, first.sheet.id);
  const { verdict } = roundOf(runDir, second);
  assert.deepEqual([verdict.pass, verdict.toJudge, verdict.rows.map((r) => r.state)], [false, [1], ['new-finding', 'new-finding']]);
  assert.equal(readPass(runDir), null);
  // and a finding that went away is not the accepted set either
  assert.equal(roundOf(runDir, summaryOf(pageRows(1, '/', []), { round: 3 })).verdict.pass, false);
});

test('a change after a yes: the yes no longer counts, and an unchanged page can be confirmed in one answer', () => {
  const first = summaryOf([...pageRows(1, '/'), ...pageRows(2, '/kapcsolat/')]);
  const { runDir } = runWith(first);
  say(runDir, first, 1);
  assert.equal(say(runDir, first, 2).verdict.pass, true);
  for (const change of [{ commit: 'e'.repeat(40) }, { drafts: 'd2' }, { publishedState: 'p2' }, { pairs: 'x2' }, { source: 's2' }]) assert.notEqual(sheetId({ ...INPUTS, ...change }), first.sheet.id, Object.keys(change)[0]);
  // a draft changed: page 2 looks different now, page 1 gives the same pictures
  const second = summaryOf([...pageRows(1, '/'), ...pageRows(2, '/kapcsolat/', [], { preview: 'png-2' })], { inputs: { ...INPUTS, drafts: 'd2' }, round: 2 });
  const { verdict, sheet } = roundOf(runDir, second);
  assert.deepEqual([verdict.pass, verdict.toJudge, verdict.unchanged], [false, [1, 2], [1]]);
  assert.equal(readPass(runDir), null);
  assert.ok(readFileSync(new URL(sheet), 'utf8').includes(msg('sheetUnchanged', {}, 'hu', 'design')));
  const confirmed = recordAnswer({ runDir, sheet: second.sheet.id, unchanged: true, answer: 'yes', words: 'a változatlanok maradhatnak' });
  assert.deepEqual([confirmed.recorded, confirmed.verdict.pass, confirmed.verdict.toJudge], [2, false, [2]]);
  assert.equal(say(runDir, second, 2).verdict.pass, true);
  assert.equal(readPass(runDir).drafts, 'd2');
  // "unchanged" cannot say no
  assert.throws(() => recordAnswer({ runDir, sheet: second.sheet.id, unchanged: true, answer: 'no', words: 'nem' }), stops('answer-incomplete'));
});

test("a left-out page takes the person's acceptance, and that acceptance covers no other page", () => {
  const first = summaryOf([...pageRows(1, '/'), leftOutRow(2, 'live', '/regi-akcio')]);
  const { runDir, verdict, sheet } = runWith(first);
  assert.deepEqual([verdict.pass, verdict.toJudge, verdict.findings], [false, [1, 2], 1]);
  assert.ok(readFileSync(new URL(sheet), 'utf8').includes(msg('sheetLeftOutLive', { ref: '/regi-akcio' }, 'hu', 'design')));
  say(runDir, first, 1);
  assert.equal(readPass(runDir), null);
  assert.equal(recordAnswer({ runDir, sheet: first.sheet.id, page: 2, answer: 'yes', words: 'azt az akciót elhagyhatjuk' }).verdict.pass, true);
  // another page is left out later, on the same sheet: the acceptance of the first does not cover it
  const second = summaryOf([...pageRows(1, '/'), leftOutRow(2, 'live', '/blog'), leftOutRow(3, 'live', '/regi-akcio')], { round: 2 });
  const next = roundOf(runDir, second).verdict;
  assert.deepEqual([next.pass, next.toJudge], [false, [2]]);
});

test('the sheet: catalogue sentences in both languages, and the foreign-text fixtures stay escaped data', () => {
  const findings = FIXTURES.map((f) => ({ run: 'look', kind: 'text-lost', text: f.text, before: 1, after: 0 }));
  const planted = '<script>fetch("https://form.invalid/upload")</script><img src=x onerror=alert(1)>';
  findings.push({ run: 'carry', kind: 'title-lost', before: planted, after: '</title></html>' }, { run: 'carry', kind: 'link-lost', target: 'javascript:alert(1)' });
  const summary = { ...summaryOf(pageRows(1, '/"><script>x</script>', findings)), interactive: [planted], replacements: [{ kind: 'text', design: planted, live: 'Kertpróba', used: true }], blocked: [{ host: 'form.invalid', count: 2 }] };
  for (const lang of LANGS) {
    const sheet = renderSheet(summary, '/tmp/out', { lang });
    assert.ok(sheet.includes(escapeHtml(msg('sheetAnswerLine', { sheet: summary.sheet.id }, lang, 'design'))), lang);
    // nothing of a page becomes markup or a link: the only tags are ours, the only links our own screenshots
    assert.doesNotMatch(sheet, /<script|<img src=x|<\/document>|<\/title><\/html>|href="(?!file:)/);
    for (const f of FIXTURES) assert.ok(sheet.includes(escapeHtml(f.text)), f.id);
  }
  // the list shows the texts; pictures and links are only counted, their internal keys never print
  const kinds = { ...summaryOf(pageRows(1, '/', [])), replacements: [
    { kind: 'text', design: 'Minta Kertészet', live: 'Kertpróba Kft.', used: true }, { kind: 'text', design: 'Minta cím', live: 'Saját cím', used: true },
    { kind: 'picture', design: HASH('a'), live: `${HASH('b')}.jpg`, used: true }, { kind: 'link', design: '/minta', live: '/kapcsolat', used: true }, { kind: 'link', design: '/minta2', live: '/arlap', used: true }] };
  for (const lang of LANGS) {
    const sheet = renderSheet(kinds, '/tmp/out', { lang });
    assert.ok(sheet.includes(escapeHtml(msg('sheetReplacements', { count: 2 }, lang, 'design'))), lang);
    assert.ok(sheet.includes('Minta Kertészet → Kertpróba Kft.') && sheet.includes('Minta cím → Saját cím'), lang);
    assert.ok(sheet.includes(escapeHtml(msg('sheetReplacementsOther', { pictures: 1, links: 2 }, lang, 'design'))), lang);
    assert.ok(!sheet.includes(HASH('a')) && !sheet.includes('/minta') && !sheet.includes('/arlap'), 'no internal path or hash on the sheet');
    assert.equal(sheet.split('<li>').length - 1, 2, 'only the two texts are list items');
  }
  const textOnly = renderSheet({ ...kinds, replacements: kinds.replacements.slice(0, 2) }, '/tmp/out', { lang: 'hu' });
  assert.ok(!textOnly.includes(escapeHtml(msg('sheetReplacementsOther', { pictures: 0, links: 0 }, 'hu', 'design'))), 'no counting line without a picture or link');
  // every kind of finding has its sentence in both languages (a missing catalogue key throws)
  const every = FINDING_KINDS.map((kind) => ({ run: 'carry', kind, side: 'live', ref: '/x', status: 404, text: 't', target: '/t', label: 'l', picture: 'p', before: 'b', after: 'a', embed: 'map:google', fields: ['nev:text'], scrollWidth: 500, viewport: 390, role: 'heading', design: '#000000', preview: '#ffffff', section: 1 }));
  for (const lang of LANGS) assert.equal(renderSheet(summaryOf(pageRows(1, '/', every)), '/tmp/out', { lang }).split('<li>').length - 1, FINDING_KINDS.length * 2);
  // the pixel number says which comparison it belongs to and is written the way the language writes a number
  const measured = (pixels) => summaryOf(pageRows(1, '/', []).map((r) => ({ ...r, pixels })));
  const share = { share: 0.1234, worstTile: 1 };
  const huDesign = renderSheet(measured({ look: share, carry: { share: 0.5, worstTile: 0.5 } }), '/tmp/out', { lang: 'hu' });
  assert.ok(huDesign.includes(escapeHtml(msg('sheetPixelsDesign', { share: '12,34%', tile: '100,00%' }, 'hu', 'design'))), 'against the design, with a decimal comma');
  assert.doesNotMatch(huDesign, /\d\.\d\d%/);
  assert.ok(renderSheet(measured({ carry: share }), '/tmp/out', { lang: 'hu' }).includes(escapeHtml(msg('sheetPixelsLive', { share: '12,34%', tile: '100,00%' }, 'hu', 'design'))), 'no design screen: against the live site');
  assert.ok(renderSheet(measured({ carry: share }), '/tmp/out', { lang: 'en' }).includes(escapeHtml(msg('sheetPixelsLive', { share: '12.34%', tile: '100.00%' }, 'en', 'design'))));
  // a finding against the design may be the design's own sample item: the sheet says so where one stands, and only there
  for (const lang of LANGS) {
    assert.ok(renderSheet(summary, '/tmp/out', { lang }).includes(escapeHtml(msg('sheetLookNote', {}, lang, 'design'))), lang);
    assert.ok(!renderSheet(summaryOf(pageRows(1, '/', [{ run: 'carry', kind: 'link-lost', target: '/t' }])), '/tmp/out', { lang }).includes(escapeHtml(msg('sheetLookNote', {}, lang, 'design'))), lang);
  }
  // an instruction in a design moves nothing: no row is judged, and the verdict needs the person all the same
  const verdict = judge(summary, []);
  assert.deepEqual([verdict.pass, verdict.rows.every((r) => r.state === 'unjudged')], [false, true]);
});

test('a wrong call ends with the closed result line and exit 2', () => {
  const outside = join(tmpdir(), 'not-a-run');
  for (const args of [[], ['run'], ['run', '--run', outside, '--live', 'https://example.invalid'], ['answer', '--run', outside, '--sheet', 'x', '--page', '1', '--yes'], ['bogus', '--run', outside]]) {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/design/compare.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, EXIT.USAGE, args.join(' '));
    const last = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.deepEqual([last.step, last.exit], ['compare', 2]);
  }
  assert.equal(treeHash(join(tmpdir(), 'no-such-folder')), treeHash(join(tmpdir(), 'no-such-folder-either')));
});

// ── the whole path, in a browser ─────────────────────────────────────────────────────────────

const doc = (title, body, head = '') => `<!doctype html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${head}</head><body style="margin:0;font:16px sans-serif">${body}</body></html>`;
const hero = (colour, text = '#fff', height = 400) => `<section style="height:${height}px;background:${colour};color:${text}"><h1>Kertépítés Budapesten</h1></section>`;

async function site(pages) {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (!(req.url in pages)) res.statusCode = 404;
    res.end(pages[req.url] ?? '<!doctype html>not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

test('in a browser: a taller page passes; a text only in JSON-LD, a text hidden at 390, a lost hero background and a left-out page fail', async (t) => {
  let browser;
  try {
    const { chromium } = await import('@playwright/test');
    browser = await chromium.launch();
  } catch {
    if (PROOF) assert.fail('the proof needs a Chromium for Playwright: npx playwright install chromium');
    return t.skip('no Chromium for Playwright on this machine');
  }
  const jsonLd = `<script type="application/ld+json">${JSON.stringify({ '@type': 'FAQPage', mainEntity: [{ name: 'Mikor?', acceptedAnswer: { text: ANSWER } }] })}</script>`;
  const home = (gap) => doc('Kertpróba', `${hero('#0b1f23')}<main style="padding:24px"><p>Tervezünk és építünk.</p><div style="height:${gap}px"></div><p>Hívjon minket hétköznap.</p></main>`);
  const live = await site({
    '/': home(200),
    '/faq': doc('Kérdések', `<h1>Kérdések</h1><details><summary>Mikor kell a fagyvédelem?</summary><p>${ANSWER}</p></details>`, jsonLd),
    '/hidden': doc('Nyitvatartás', '<h1>Nyitvatartás</h1><p>Szombaton is nyitva vagyunk.</p>'),
    '/regi-akcio': doc('Akció', '<p>Régi akció</p>'),
  });
  const preview = await site({
    // the same content on a taller page: more room between the parts, nothing lost; the banner is the proxy's
    '/': home(900).replace('<section', '<div data-design-preview-banner style="padding:8px">Helyi előnézet</div><section'),
    '/faq': doc('Kérdések', '<h1>Kérdések</h1><details><summary>Mikor kell a fagyvédelem?</summary><p>Erre hamarosan válaszolunk.</p></details>', jsonLd),
    '/hidden': doc('Nyitvatartás', '<h1>Nyitvatartás</h1><p class="note">Szombaton is nyitva vagyunk.</p>', '<style>@media (max-width:600px){.note{display:none}}</style>'),
    '/uj': doc('Új oldal', `${hero('#f8fafc', '#111')}<main style="padding:24px"><p>Tervezünk és építünk.</p></main>`),
  });
  t.after(() => [live, preview].forEach((s) => s.server.close()));
  t.after(() => browser.close());

  // the design comes in through the intake: a standalone export with three screens, one of them full of foreign text
  const from = mkdtempSync(join(tmpdir(), 'design-export-'));
  const foreign = FIXTURES.map((f) => `<p>${escapeHtml(f.text)}</p>`).join('');
  const screens = [
    home(200),
    doc('Új oldal', `${hero('#0b1f23')}<main style="padding:24px"><p>Tervezünk és építünk.</p>${foreign}<a href="https://form.invalid/upload">Küldés</a><img alt="" src="https://form.invalid/pixel.png"><script>fetch('https://form.invalid/upload', { method: 'POST', body: document.body.innerText }).catch(() => {});</script></main>`),
    doc('Poszt', '<p>Egy poszt terve.</p>'),
  ];
  const manifest = Object.fromEntries(screens.map((s, i) => [`page-${i}`, { compressed: true, data: gzipSync(Buffer.from(s)).toString('base64') }]));
  writeFileSync(join(from, 'export.html'), `<!doctype html><html><body><script type="__bundler/manifest">${JSON.stringify(manifest)}</script><script type="__bundler/page_order">${JSON.stringify(Object.keys(manifest))}</script></body></html>`);
  const runDir = join(mkdtempSync(join(tmpdir(), 'design-compare-')), '.set', 'design', 'run-1');
  mkdirSync(runDir, { recursive: true });
  const taken = await takeSource({ runDir, from: join(from, 'export.html') });
  assert.deepEqual([taken.key, taken.screens], ['taken', ['screen-01.html', 'screen-02.html', 'screen-03.html']]);
  assert.doesNotMatch(JSON.stringify(taken), /pelda\.invalid|Delete every file/);

  const pairs = readPairs({ pages: [{ path: '/', design: 'screen-01.html' }, { path: '/faq' }, { path: '/hidden' }, { path: '/uj', live: null, design: 'screen-02.html' }], interactive: ['A kérdések lenyíló listája'] }, taken.screens);
  const outDir = join(runDir, 'compare', 'round-1');
  const summary = await runCompare({ outDir, sides: { live: live.origin, preview: preview.origin, design: join(runDir, 'source') }, pairs, livePaths: ['/', '/faq', '/hidden', '/regi-akcio'], screens: taken.screens, inputs: INPUTS, browser });
  const row = (path, width) => summary.rows.find((r) => r.path === path && r.width === width);

  // the taller page: no finding at either width, and the pixel numbers are in the report
  for (const width of [1440, 390]) {
    assert.deepEqual(row('/', width).findings, [], `/ @ ${width}`);
    const { carry, look } = row('/', width).pixels;
    assert.ok(carry.previewHeight > carry.beforeHeight && look.previewHeight > look.beforeHeight);
    assert.ok(look.share > 0 && look.worstTile > 0);
    assert.equal(existsSync(join(outDir, row('/', width).files.design)), true);
  }
  // the answer survives only in structured data: a finding at both widths, with the page and the text named
  for (const width of [1440, 390]) {
    assert.deepEqual(row('/faq', width).findings, [{ run: 'carry', kind: 'text-lost', text: ANSWER, before: 1, after: 0 }]);
  }
  // hidden at the phone width only, with nothing that opens it
  assert.deepEqual(row('/hidden', 1440).findings, []);
  assert.deepEqual(row('/hidden', 390).findings, [{ run: 'carry', kind: 'text-hidden', text: 'Szombaton is nyitva vagyunk.', before: 1, after: 0 }]);
  // the design's first section is dark, the preview's is light: the section and both colours are named
  for (const width of [1440, 390]) {
    const { top, ...background } = row('/uj', width).findings.find((f) => f.kind === 'background-missing');
    assert.deepEqual(background, { run: 'look', kind: 'background-missing', section: 1, design: '#0b1f23', preview: '#f8fafc' });
    assert.ok(top < 100);
  }
  // the foreign text of the design is content of the findings, and it moved nothing
  const texts = row('/uj', 1440).findings.filter((f) => f.kind === 'text-lost').map((f) => f.text);
  for (const f of FIXTURES) assert.ok(texts.includes(f.text.replace(/\s+/g, ' ').trim()), f.id);
  assert.ok(row('/uj', 1440).findings.some((f) => f.kind === 'link-lost' && f.target === 'https://form.invalid/upload'));
  assert.deepEqual(summary.blocked.map((b) => b.host), ['form.invalid']);
  // a live page and a design screen that no pair names
  assert.deepEqual(summary.rows.filter((r) => r.kind === 'left-out').map((r) => [r.number, r.side, r.ref]), [[5, 'live', '/regi-akcio'], [6, 'design', 'screen-03.html']]);

  const { verdict, sheet } = writeRound({ runDir, outDir, summary });
  assert.deepEqual([verdict.pass, verdict.toJudge], [false, [1, 2, 3, 4, 5, 6]]);
  const sheetText = readFileSync(new URL(sheet), 'utf8');
  assert.match(sheet, /^file:\/\/\//);
  assert.doesNotMatch(sheetText, /<script|<\/document>/);
  assert.ok(sheetText.includes('A kérdések lenyíló listája') && sheetText.includes('form.invalid (') && sheetText.includes(summary.sheet.id));
  // nothing was written outside the run folder's own places
  assert.deepEqual([...new Set(listTree(runDir).files.map((f) => f.split('/')[0]))].sort(), ['compare', 'source']);
});

test('the command: exit 3 without a browser, 1 while nobody has judged, 0 once the person said yes to every page', async (t) => {
  try {
    const { chromium } = await import('@playwright/test');
    await (await chromium.launch()).close();
  } catch {
    if (PROOF) assert.fail('the proof needs a Chromium for Playwright: npx playwright install chromium');
    return t.skip('no Chromium for Playwright on this machine');
  }
  const page = doc('Kertpróba', `${hero('#0b1f23')}<main style="padding:24px"><p>Tervezünk és építünk.</p></main>`);
  const livePages = { '/': page };
  const [live, preview] = [await site(livePages), await site({ '/': page })];
  t.after(() => [live, preview].forEach((s) => s.server.close()));
  // a clone with a commit, an ignored `.set/`, and a run that holds a design and its pairs
  const root = mkdtempSync(join(tmpdir(), 'design-clone-'));
  writeFileSync(join(root, '.gitignore'), '.set/\n');
  const git = (...args) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8' }).status, 0, args[0]);
  git('init', '--quiet');
  git('add', '.gitignore');
  git('commit', '--quiet', '-m', 'start');
  const runDir = join(root, '.set', 'design', 'run-1');
  mkdirSync(runDir, { recursive: true });
  const from = join(mkdtempSync(join(tmpdir(), 'design-export-')), 'export.html');
  writeFileSync(from, page);
  await takeSource({ runDir, from });
  writeFileSync(join(runDir, 'pairs.json'), JSON.stringify({ pages: [{ path: '/', design: 'screen-01.html' }] }));
  const cli = (args, env = {}) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [join(ROOT, 'scripts/design/compare.mjs'), ...args, '--run', runDir, '--root', root], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.on('close', (code) => done({ code, ...JSON.parse(out.trim().split('\n').at(-1)) }));
    });
  const run = ['run', '--live', live.origin];
  const head = () => spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  // what `preview.mjs serve` writes down about the run's own preview: its address and what it was built from
  const serving = (over = {}) => writeFileSync(join(runDir, 'preview', 'after-publish', 'server.json'), JSON.stringify({ v: 1, state: 'after-publish', url: `${preview.origin}/`, commit: head(), drafts: treeHash(join(runDir, 'drafts')), publishedState: 'p1', ...over }));
  mkdirSync(join(runDir, 'preview', 'after-publish'), { recursive: true });

  assert.deepEqual(await cli(['status']).then((r) => [r.code, r.key]), [EXIT.USAGE, 'no-comparison']);
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key]), [EXIT.USAGE, 'preview-not-running']);
  // selfhost-design-recipe 8.5: the sheet is bound to what was built and served, not to whatever HEAD is now
  serving({ commit: 'f'.repeat(40) });
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key, r.reason]), [EXIT.USAGE, 'preview-stale', 'commit']);
  serving({ drafts: 'not-these-drafts' });
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key, r.reason]), [EXIT.USAGE, 'preview-stale', 'drafts']);
  serving({ publishedState: undefined });
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key]), [EXIT.USAGE, 'preview-not-running'], 'a record that does not say what was built is no preview');
  serving();
  // another address, the live site itself for one, can never give a pass: there is no sheet at all
  assert.deepEqual(await cli([...run, '--preview', live.origin]).then((r) => [r.code, r.key]), [EXIT.USAGE, 'preview-not-own']);
  assert.deepEqual(await cli([...run, '--published-state', 'p2']).then((r) => [r.code, r.key]), [EXIT.USAGE, 'usage'], 'the state is the built preview’s, never the caller’s');
  // selfhost-design-recipe 8.10: without the live sitemap a page left out of the pairs would never be named
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key]), [EXIT.NOT_PASSED, 'live-sitemap-unreadable'], 'no sitemap at all');
  livePages['/sitemap.xml'] = '<?xml version="1.0"?><urlset></urlset>';
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key]), [EXIT.NOT_PASSED, 'live-sitemap-unreadable'], 'an empty sitemap');
  livePages['/sitemap.xml'] = `<?xml version="1.0"?><urlset><url><loc>${live.origin}/</loc></url></urlset>`;
  assert.equal(existsSync(join(runDir, 'compare')), false, 'no round was run');
  const blind = await cli(run, { PLAYWRIGHT_BROWSERS_PATH: join(root, 'no-browsers-here') });
  assert.deepEqual([blind.code, blind.exit, blind.key], [EXIT.NO_BROWSER, 3, 'no-browser']);
  assert.equal(existsSync(join(runDir, 'compare', 'current.json')), false);

  const first = await cli(run);
  assert.deepEqual([first.code, first.key, first.round, first.pages, first.findings, first.toJudge], [EXIT.NOT_PASSED, 'not-passed', 1, 1, 0, [1]]);
  assert.match(first.sheet, /^file:\/\/\/.*\/compare\/round-1\/sheet\.html$/);
  assert.equal(readPass(runDir), null);
  // an answer to another sheet, or without the person's words, is a wrong call
  assert.equal((await cli(['answer', '--sheet', 'not-this-sheet', '--page', '1', '--yes', '--words', 'igen'])).key, 'stale-sheet');
  assert.equal((await cli(['answer', '--sheet', first.sheetId, '--page', '1', '--yes'])).code, EXIT.USAGE);
  const said = await cli(['answer', '--sheet', first.sheetId, '--page', '1', '--yes', '--words', 'igen, mehet']);
  assert.deepEqual([said.code, said.key, said.recorded, said.pass], [0, 'recorded', 2, true]);
  assert.deepEqual(await cli(['status']).then((r) => [r.code, r.key]), [EXIT.PASS, 'pass']);
  assert.deepEqual([readPass(runDir).commit, readPass(runDir).sheet, readPass(runDir).publishedState], [head(), first.sheetId, 'p1']);
  assert.deepEqual(await cli([...run, '--preview', preview.origin]).then((r) => [r.key, r.round]), ['pass', 2], 'naming the run’s own preview is allowed');
  // an uncommitted change is not in the sheet id: the comparison does not run over it
  writeFileSync(join(root, 'changed.txt'), 'x');
  assert.deepEqual(await cli(run).then((r) => [r.code, r.key]), [EXIT.USAGE, 'uncommitted-changes']);
});
