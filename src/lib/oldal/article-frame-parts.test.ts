import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { BerloCikkKeret } from '../tenant-szerzodes.ts';

import { articleFrameParts } from './article-frame-parts.ts';

// SELFTEST — studio-self-host-setup 3.1 (design D5): the frame's optional parts, and every shell copy using them.

const KERET: BerloCikkKeret = {
  felsoLinkek: [{ href: '/', cimke: 'kavezo.example' }],
  fejlecMarka: { nev: 'Kávézó', url: 'https://www.kavezo.example/' },
  kapcsolodo: { cim: 'Kapcsolódó írások', linkek: [{ href: '/blog', cimke: 'Blog' }] },
  kolofon: {
    szerzo: { nev: 'Próba Admin', url: 'https://www.kavezo.example/' },
    ceg: { nev: 'Kávézó Kft.', url: 'https://www.kavezo.example/' },
    cegLeiras: 'Kávét pörkölünk.',
    visszajelzes: 'info@kavezo.example',
  },
};

test('both filled: the related box shows, and the company line follows its separator', () => {
  assert.deepEqual(articleFrameParts(KERET), { showRelated: true, companySuffix: ' — Kávét pörkölünk.' });
});

test('an empty link list: no related box, even with a title', () => {
  const p = articleFrameParts({ ...KERET, kapcsolodo: { cim: 'Kapcsolódó írások', linkek: [] } });
  assert.equal(p.showRelated, false);
  assert.equal(p.companySuffix, ' — Kávét pörkölünk.');
});

test('an empty company line: no separator and no line (blank counts as empty)', () => {
  for (const cegLeiras of ['', '   ']) {
    const p = articleFrameParts({ ...KERET, kolofon: { ...KERET.kolofon, cegLeiras } });
    assert.deepEqual(p, { showRelated: true, companySuffix: null });
  }
});

test('the frame tenant:init renders (empty list, empty line) shows neither part', () => {
  assert.deepEqual(articleFrameParts({ ...KERET, kapcsolodo: { cim: '', linkek: [] }, kolofon: { ...KERET.kolofon, cegLeiras: '' } }), {
    showRelated: false,
    companySuffix: null,
  });
});

// go-live-person-way-outs: the untouched template sample is never rendered, so it counts as empty.
const SAMPLE_BOX = { cim: 'SAMPLE: related', linkek: [{ href: '/', cimke: 'MINTA: home' }] };
const SAMPLE_LINE = 'SAMPLE: one line on what the company does.';

test('an untouched sample box and a sample company line are hidden', () => {
  const k = { ...KERET, kapcsolodo: SAMPLE_BOX, kolofon: { ...KERET.kolofon, cegLeiras: SAMPLE_LINE } };
  assert.deepEqual(articleFrameParts(k), { showRelated: false, companySuffix: null });
});

test('a half-filled box stays shown, so its sample still reaches the go-live check', () => {
  for (const kapcsolodo of [
    { cim: 'Kapcsolódó írások', linkek: SAMPLE_BOX.linkek },
    { cim: 'SAMPLE: related', linkek: [...SAMPLE_BOX.linkek, { href: '/blog', cimke: 'Blog' }] },
  ]) {
    assert.equal(articleFrameParts({ ...KERET, kapcsolodo }).showRelated, true);
  }
});

test('a real company line that only holds the word stays shown, so the go-live check still sees it', () => {
  const k = { ...KERET, kolofon: { ...KERET.kolofon, cegLeiras: 'Kávét pörkölünk. SAMPLE: leftover' } };
  assert.equal(articleFrameParts(k).companySuffix, ' — Kávét pörkölünk. SAMPLE: leftover');
});

// ⚠ This reads the shells' own source, on purpose (the pattern of `src/lib/studio/panel-nezet.test.ts`): M10 only checks
// that each copy's layout entry exists, so a copy that renders the frame without the helper would show an empty
// `<nav>` or a dangling „ — " on a new site, and nothing else would notice. `src/tenant/` is not read (C3.1: the tests
// use fixtures); its copy is the reference tenant's own.
const forras = (p: string): string => readFileSync(fileURLToPath(new URL(`../../../${p}`, import.meta.url)), 'utf8');
const SHELL = 'layout/components/article/ArticleShell.tsx';
const temak = readdirSync(fileURLToPath(new URL('../../../temak/', import.meta.url)), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => `temak/${d.name}/${SHELL}`)
  .filter((p) => {
    try {
      forras(p);
      return true;
    } catch {
      return false;
    }
  });

test('the preset and every theme copy of ArticleShell call the helper and gate both parts on it', () => {
  assert.ok(temak.length >= 2, `only ${temak.length} theme copies found`);
  for (const p of [`preset/${SHELL}`, ...temak]) {
    const s = forras(p);
    assert.match(s, /import \{ articleFrameParts \} from '@\/lib\/oldal\/article-frame-parts';/, p);
    assert.match(s, /articleFrameParts\(k\)/, p);
    assert.match(s, /\{frame\.showRelated && \(\s*<nav className="related"/, p);
    assert.equal((s.match(/<nav className="related"/g) ?? []).length, 1, `${p}: one related box`);
    assert.match(s, /\{frame\.companySuffix\}/, p);
    assert.doesNotMatch(s, /` — \$\{k\.kolofon\.cegLeiras\}`/, `${p}: an unconditional separator`);
  }
});

test('the go-live values follow the same reading: a hidden part yields no value, a shown one does', async () => {
  const { articleFrameValues } = await import('./article-frame-values.ts');
  const cases: BerloCikkKeret[] = [
    KERET,
    { ...KERET, kapcsolodo: { cim: 'X', linkek: [] } },
    { ...KERET, kolofon: { ...KERET.kolofon, cegLeiras: ' ' } },
    { ...KERET, kapcsolodo: { cim: '', linkek: [] }, kolofon: { ...KERET.kolofon, cegLeiras: '' } },
    { ...KERET, kapcsolodo: SAMPLE_BOX, kolofon: { ...KERET.kolofon, cegLeiras: SAMPLE_LINE } },
    { ...KERET, kapcsolodo: { cim: 'Kapcsolódó írások', linkek: SAMPLE_BOX.linkek } },
  ];
  for (const k of cases) {
    const p = articleFrameParts(k);
    const fields = articleFrameValues(k).map((v) => v.field);
    assert.equal(fields.some((f) => f.startsWith('kapcsolodo')), p.showRelated);
    assert.equal(fields.includes('kolofon.cegLeiras'), p.companySuffix !== null);
  }
});
