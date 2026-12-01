import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aiKeszultseg, type AiBemenet } from './pontozas.ts';
import { CIM, TEENDO, studioSorok } from './studio-sorok.ts';

// SELFTEST — `kereshetoseg-mag` D6: the Studio's checklist restates the score, one Hungarian line per failing check.

/** An empty one-language site: most checks fail or do not apply — enough to see every code. */
const URES: AiBemenet = {
  nyelvek: ['hu', 'en'],
  lapok: [{ ut: '/a', nyelv: 'hu', seo: {}, fej: [], elsoSzoveg: null }],
  tagsag: [{ ut: '/a', nyelvek: ['hu'], tarbeli: true }],
  nemIndexelt: [],
  kodMeta: [{ ut: '/', nyelv: 'hu', meta: { title: 'MINTA: cím', description: 'MINTA: leírás' } }],
  menu: [{ nyelv: 'hu', felirat: 'B', href: '/b' }],
  cikkek: [{ slug: 'c', cim: '', osszefoglalo: '' }],
  szervezet: {},
  robots: null,
  llmsBevezeto: null,
  mintaMezok: ['leiras.hu'],
};

test('KM-30 every check the scorer knows has its own line for the person', () => {
  const r = aiKeszultseg(URES);
  for (const c of r.checks) assert.ok(TEENDO[c.code], `no Studio line for ${c.code}`);
});

test('KM-31 one row per check, in the scorer order; a failing row says what to do, a passing or inapplicable one says nothing', () => {
  const r = aiKeszultseg(URES);
  const sorok = studioSorok(r);
  assert.deepEqual(
    sorok.map((s) => s.kod),
    r.checks.map((c) => c.code),
  );
  for (const s of sorok) {
    const c = r.checks.find((x) => x.code === s.kod)!;
    assert.equal(s.allapot, !c.applicable ? 'nem-merheto' : c.passed ? 'rendben' : 'hibas');
    assert.equal(s.teendo !== '', s.allapot === 'hibas');
  }
  const sameAs = sorok.find((s) => s.kod === 'jsonld-sameas')!;
  assert.equal(sameAs.allapot, 'hibas');
  assert.match(sameAs.teendo, /Cégadatok fülön/);
});

test('KM-34 every check has a plain title for the person, with no machine-surface term in it', () => {
  const r = aiKeszultseg(URES);
  const sorok = studioSorok(r);
  for (const s of sorok) {
    assert.ok(CIM[s.kod], `no Studio title for ${s.kod}`);
    assert.equal(s.cim, CIM[s.kod]);
    assert.doesNotMatch(s.cim, /JSON-LD|sitemap|llms\.txt|robots\.txt|sameAs|Organization|schema\.org|SEO/);
  }
});

test('KM-32 an unknown check from a newer scorer still gets a line, never a blank', () => {
  const sorok = studioSorok({ score: 50, findings: [], checks: [{ code: 'uj-ellenorzes', label: 'Új', weight: 1, applicable: true, passed: false, miert: '', mert: {} }] });
  assert.match(sorok[0]!.teendo, /Claude/);
  assert.equal(sorok[0]!.cim, 'Új');
});

test('KM-33 the sameAs finding points to the company details tool, not the operator', () => {
  const l = aiKeszultseg(URES).findings.find((f) => f.check === 'jsonld-sameas')!;
  assert.match(l.javitas.muvelet, /^set_company_details \{ profilok: … \}/);
});
