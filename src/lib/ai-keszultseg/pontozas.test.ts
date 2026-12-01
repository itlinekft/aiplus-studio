import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aiKeszultseg, leirasVazlat, type AiBemenet } from './pontozas.ts';

// SELFTEST — `port-audits` 2.1, 2.3, 2.4: minden ellenőrzés buktatható ÉS átengedhető.

/** Egy hibátlan, kétnyelvű kis oldal — minden ellenőrzés zöld rajta. */
function jo(over: Partial<AiBemenet> = {}): AiBemenet {
  const lap = (nyelv: string) => ({
    ut: '/szolgaltatas',
    nyelv,
    seo: { title: 'Szolgáltatás', description: 'Egy mondat a szolgáltatásról.' },
    fej: [{ mezo: 'title', ertek: 'A szolgáltatás' }],
    elsoSzoveg: 'Ez a szolgáltatás első bekezdése. És ez a második mondata.',
  });
  return {
    nyelvek: ['hu', 'en'],
    lapok: [lap('hu'), lap('en')],
    tagsag: [
      { ut: '/', nyelvek: ['hu', 'en'], tarbeli: false },
      { ut: '/szolgaltatas', nyelvek: ['hu', 'en'], tarbeli: true },
    ],
    nemIndexelt: [],
    kodMeta: [
      { ut: '/', nyelv: 'hu', meta: { title: 'F', description: 'D' } },
      { ut: '/', nyelv: 'en', meta: { title: 'F', description: 'D' } },
    ],
    menu: [
      { nyelv: 'hu', felirat: 'Szolgáltatás', href: '/szolgaltatas' },
      { nyelv: 'en', felirat: 'Service', href: '/szolgaltatas' },
    ],
    cikkek: [{ slug: 'c', cim: 'Cikk', osszefoglalo: 'Összefoglaló.' }],
    szervezet: { name: 'Minta Kft.', url: 'https://example.com', logo: 'https://example.com/l.png', email: 'a@example.com', sameAs: ['https://x.example/minta'] },
    robots: { rules: [{ userAgent: '*', disallow: ['/api/'] }], sitemap: 'https://example.com/sitemap.xml' },
    llmsBevezeto: 'Egy mondat.',
    jsonLd: [{ hol: 'oldal', node: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Minta', url: 'https://example.com/' } }],
    ...over,
  };
}
const bukott = (be: AiBemenet) => aiKeszultseg(be).checks.filter((c) => c.applicable && !c.passed).map((c) => c.code);

test('AI-ZOLD a hibátlan oldal 100, minden ellenőrzés alkalmazható és zöld, lelet nincs', () => {
  const r = aiKeszultseg(jo());
  assert.equal(r.score, 100);
  assert.deepEqual(r.findings, []);
  assert.ok(r.checks.every((c) => c.applicable && c.passed));
  assert.equal(r.checks.length, 11);
  for (const c of r.checks) assert.ok(c.miert.length > 0 && c.label.length > 0 && c.weight > 0, c.code);
});

test('AI-SEO hiányzó leírás: a seo-meta ÉS az llms-txt bukik, a pontszám a két súllyal csökken, a vázlat a lap első mondata', () => {
  const be = jo();
  const hianyos = { ...be.lapok[1], seo: { title: 'Service' } };
  const r = aiKeszultseg({ ...be, lapok: [be.lapok[0], hianyos] });
  assert.deepEqual(bukott({ ...be, lapok: [be.lapok[0], hianyos] }), ['seo-meta', 'llms-txt']);
  assert.equal(r.score, Math.round((100 * (24 - 3 - 3)) / 24), '20 + minta-gepi-felulet (3) since kereshetoseg-skill, + jsonld-ervenyes (1) since kereso-konzol');
  const l = r.findings.find((f) => f.check === 'seo-meta')!;
  assert.deepEqual(l.hol, { lap: '/szolgaltatas', nyelv: 'en', mezok: 'description' });
  assert.match(l.javitas.muvelet, /seoIr\("title", …\) és seoIr\("description", …\) a megnyitott \/szolgaltatas lapon \(en\)/);
  assert.equal((l.javitas.uj as { description: string }).description, 'Ez a szolgáltatás első bekezdése.');
});

test('AI-SEO hiányzó cím: a vázlat a lap fejléc-címe', () => {
  const be = jo();
  const r = aiKeszultseg({ ...be, lapok: [{ ...be.lapok[0], seo: { description: 'x' } }, be.lapok[1]] });
  const l = r.findings.find((f) => f.check === 'seo-meta')!;
  assert.equal((l.javitas.uj as { title: string }).title, 'A szolgáltatás');
});

test('AI-SITEMAP a sitemapből hiányzó menücél bukik; a szándékos noindex csak megjegyzés, nem buktat', () => {
  assert.deepEqual(bukott(jo({ menu: [{ nyelv: 'hu', felirat: 'Sehol', href: '/sehol' }] })), ['sitemap']);
  const r = aiKeszultseg(jo({ nemIndexelt: [{ ut: '/szolgaltatas', indok: 'kampány' }] }));
  assert.equal(r.score, 100);
  assert.equal(r.findings[0].severity, 'megjegyzes');
});

test('AI-LLMS a kódlap meta nélkül, a cikk összefoglaló nélkül és az üres bevezető mind llms-txt lelet', () => {
  const r = aiKeszultseg(
    jo({
      kodMeta: [{ ut: '/', nyelv: 'hu', meta: null }, { ut: '/', nyelv: 'en', meta: { title: 'F', description: 'D' } }],
      cikkek: [{ slug: 'c', cim: 'Cikk', osszefoglalo: '' }],
      llmsBevezeto: ' ',
    }),
  );
  assert.deepEqual(
    r.findings.filter((f) => f.check === 'llms-txt').map((f) => Object.keys(f.hol).join('+')),
    ['lap+nyelv', 'cikk', 'mezo'],
  );
  assert.ok(r.findings.some((f) => f.check === 'jsonld-cikk'), 'az összefoglaló nélküli cikk az Article JSON-LD-ben is hiány');
});

test('AI-NYELV a csak egy nyelven látható lap nyelvi-par lelet create_language_variant vázlattal; egynyelvű oldalon nem alkalmazható', () => {
  const be = jo();
  const r = aiKeszultseg({ ...be, lapok: [be.lapok[0]] });
  const l = r.findings.find((f) => f.check === 'nyelvi-par')!;
  assert.deepEqual(l.hol, { lap: '/szolgaltatas', hianyzoNyelvek: 'en' });
  assert.match(l.javitas.muvelet, /create_language_variant \{ utak: \["\/szolgaltatas"\], nyelvek: \["en"\] \}/);
  const egy = aiKeszultseg({ ...be, nyelvek: ['hu'], lapok: [be.lapok[0]] });
  assert.equal(egy.checks.find((c) => c.code === 'nyelvi-par')!.applicable, false);
});

test('AI-JSONLD a hiányos Organization és az üres sameAs bukik, BÉRLŐ-adat kiúttal', () => {
  const r = aiKeszultseg(jo({ szervezet: { name: 'Minta Kft.', url: 'https://example.com' } }));
  assert.deepEqual(bukott(jo({ szervezet: { name: 'Minta Kft.', url: 'https://example.com' } })), ['jsonld-szervezet', 'jsonld-sameas']);
  assert.equal(r.findings.find((f) => f.check === 'jsonld-szervezet')!.hol.mezok, 'logo,email|telephone');
  assert.match(r.findings[0].javitas.muvelet, /MCP-ből nem írható/);
});

test('⚠ AI-REJTETT a zero-width a SEO-címben hiba; a vázlat a tisztított szöveg', () => {
  const be = jo();
  const r = aiKeszultseg({ ...be, lapok: [{ ...be.lapok[0], seo: { ...be.lapok[0].seo, title: 'Szol​gál‮tatás' } }, be.lapok[1]] });
  const l = r.findings.find((f) => f.check === 'tiszta-szoveg')!;
  assert.equal(l.severity, 'hiba');
  assert.deepEqual(l.hol, { lap: '/szolgaltatas', nyelv: 'hu', mezo: 'seo.title' });
  assert.equal(l.javitas.uj, 'Szolgáltatás');
  assert.ok(bukott(jo({ menu: [{ nyelv: 'hu', felirat: 'A﻿', href: '/szolgaltatas' }, ...jo().menu.slice(1)] })).includes('tiszta-szoveg'));
});

test('AI-ROBOTS a Disallow: / és a hiányzó sitemap-sor bukik', () => {
  assert.deepEqual(bukott(jo({ robots: { rules: [{ userAgent: 'GPTBot', disallow: '/' }], sitemap: 'x' } })), ['robots']);
  assert.deepEqual(bukott(jo({ robots: { rules: [{ userAgent: '*' }] } })), ['robots']);
  assert.deepEqual(bukott(jo({ robots: null })), ['robots']);
});

test('AI-NEVEZO a nem alkalmazható ellenőrzés a nevezőből is kiesik (cikk nélkül)', () => {
  const r = aiKeszultseg(jo({ cikkek: [], szervezet: { name: 'M', url: 'u', logo: 'l', email: 'e' } }));
  assert.equal(r.checks.find((c) => c.code === 'jsonld-cikk')!.applicable, false);
  // csak a sameAs (1) bukik; a nevező 24 − 1 (jsonld-cikk) = 23 (kereso-konzol: + jsonld-ervenyes, ami itt zöld)
  assert.equal(r.score, Math.round((100 * 22) / 23));
});

test('⚠ AI-DETERMINIZMUS ugyanarra a bemenetre bájtra ugyanaz a kimenet', () => {
  const be = jo({ menu: [{ nyelv: 'hu', felirat: 'Sehol', href: '/sehol' }], cikkek: [] });
  assert.equal(JSON.stringify(aiKeszultseg(be)), JSON.stringify(aiKeszultseg(be)));
});

test('leirasVazlat: első mondat; hosszú mondat szóhatáron vágva; üres → null', () => {
  assert.equal(leirasVazlat('Első. Második.'), 'Első.');
  const hosszu = `${'szó '.repeat(80)}vég.`;
  const v = leirasVazlat(hosszu)!;
  assert.ok(v.length <= 201 && v.endsWith('…'), v);
  assert.equal(leirasVazlat(null), null);
  assert.equal(leirasVazlat('​ '), null);
});

// ── `kereshetoseg-skill` 2.1: minta-gepi-felulet ──────────────────────────────────────────────────────────────────

test('KS-10 AI-MINTA a minta-sort hordó cégadat és a minta kezdőlap-cím bukik, a lelet a mezőt és a set_company_details-t nevezi, értéket nem talál ki', () => {
  const r = aiKeszultseg(
    jo({
      mintaMezok: ['telefon', 'leiras.hu', 'leiras.en', 'szolgaltatasok (hu)', 'terulet (hu)'],
      kodMeta: [
        { ut: '/', nyelv: 'hu', meta: { title: 'MINTA: pelda.hu kezdőlap', description: 'D' } },
        { ut: '/', nyelv: 'en', meta: { title: 'F', description: 'D' } },
      ],
    }),
  );
  assert.deepEqual(bukott(jo({ mintaMezok: ['telefon'] })), ['minta-gepi-felulet']);
  const l = r.findings.filter((f) => f.check === 'minta-gepi-felulet');
  assert.deepEqual(
    l.map((f) => f.hol.mezo ?? `${f.hol.lap} ${f.hol.nyelv}`),
    ['telefon', 'leiras', 'szolgaltatasok', 'terulet', '/ hu'],
    'one finding per set_company_details field, then the home page per language',
  );
  assert.ok(l.slice(0, 4).every((f) => f.javitas.muvelet.startsWith('set_company_details') && f.javitas.uj === null));
  assert.match(l[4]!.javitas.muvelet, /seoIr/);
  assert.equal(r.checks.find((c) => c.code === 'minta-gepi-felulet')!.weight, 3);
});

test('KS-11 AI-MINTA a valódi cégadat zöld; mért mező és kezdőlap nélkül nem alkalmazható', () => {
  const zold = aiKeszultseg(jo({ mintaMezok: [] })).checks.find((c) => c.code === 'minta-gepi-felulet')!;
  assert.ok(zold.applicable && zold.passed);
  const na = aiKeszultseg(jo({ kodMeta: [] })).checks.find((c) => c.code === 'minta-gepi-felulet')!;
  assert.equal(na.applicable, false);
});

// ── `kereso-konzol` D9: jsonld-ervenyes ───────────────────────────────────────────────────────────────────────────────

test('SD-10 a broken FAQPage fails jsonld-ervenyes as a warning with the page named; valid nodes pass; no nodes = not measured', () => {
  const rossz = {
    hol: '/gyik (hu)',
    node: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Ki?', acceptedAnswer: { '@type': 'Answer', text: '' } }] },
  };
  const r = aiKeszultseg(jo({ jsonLd: [...(jo().jsonLd ?? []), rossz] }));
  assert.deepEqual(bukott(jo({ jsonLd: [rossz] })), ['jsonld-ervenyes']);
  const l = r.findings.filter((f) => f.check === 'jsonld-ervenyes');
  assert.ok(l.length > 0 && l.every((f) => f.severity === 'figyelmeztetes' && f.hol.hol === '/gyik (hu)'));
  assert.match(l[0]!.javitas.muvelet, /GYIK-blokk/);
  assert.equal(r.checks.find((c) => c.code === 'jsonld-ervenyes')!.weight, 1);
  assert.equal(aiKeszultseg(jo()).score, 100);
  assert.equal(aiKeszultseg(jo({ jsonLd: undefined })).checks.find((c) => c.code === 'jsonld-ervenyes')!.applicable, false);
});
