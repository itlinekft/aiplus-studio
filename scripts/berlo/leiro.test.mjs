// A BÉRLŐ-LEÍRÓ VALIDÁLÓJÁNAK TESZTJEI — `studio-packaging` 2.4.
//
// A `check:tenant` futtatja. Minden eset egy ÉRVÉNYES leíróból indul (a valódi `pelda`), és
// egyetlen mezőt ront el; a teszt a CÉLZOTT mező hibasorát várja, nem csak „valami hibát".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT, SCHEMA_UT, checkLocales, ellenoriz, schemaJson, svgHibak } from './leiro.mjs';

const PELDA = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const OWN_TENANT = JSON.parse(readFileSync(join(ROOT, 'berlo.json'), 'utf8'));
const masolat = () => structuredClone(PELDA);
const van = (hibak, elotag) => assert.ok(hibak.some((h) => h.startsWith(elotag)), `nincs „${elotag}…" sor:\n${hibak.join('\n')}`);

test('a két valódi leíró érvényes (a rontások ehhez képest pirosak)', () => {
  assert.deepEqual(ellenoriz(PELDA), []);
  assert.deepEqual(ellenoriz(OWN_TENANT), []);
});

test('hiányzó studioHost → B1 studioHost', () => {
  const l = masolat();
  assert.ok('studioHost' in l);
  delete l.studioHost;
  van(ellenoriz(l), 'studioHost:');
});

test('a Studio-hoszt nem lehet a nyilvános hoszt', () => {
  const l = masolat();
  l.studioHost = `www.${l.domain}`;
  van(ellenoriz(l), 'studioHost: a Studio-hoszt nem lehet');
});

test('#C81E1E accentOnDark nélkül → a mért 3,4:1-et megnevező hiba', () => {
  const l = masolat();
  l.brand.accent = '#C81E1E';
  assert.equal(l.brand.accentOnDark, undefined);
  const hibak = ellenoriz(l);
  van(hibak, 'brand.accentOnDark: kötelező');
  assert.ok(hibak.some((h) => h.includes('3,4:1')), hibak.join('\n'));
});

test('gyenge accentOnDark is bukik', () => {
  const l = masolat();
  l.brand.accent = '#C81E1E';
  l.brand.accentOnDark = '#C81E1E';
  van(ellenoriz(l), 'brand.accentOnDark: #C81E1E');
});

test('elgépelt betűnév → B1 brand.fonts.sans', () => {
  const l = masolat();
  l.brand.fonts.sans = 'Sorce Sans 3';
  van(ellenoriz(l), 'brand.fonts.sans:');
});

test('veszélyes SVG → B1 logo.svg', () => {
  const l = masolat();
  l.logo = { svg: 'logo.svg' };
  const rossz = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script><use href="https://rossz.example/a.svg#x"/></svg>';
  const hibak = ellenoriz(l, { olvasSvg: () => rossz });
  van(hibak, 'logo.svg: <script>');
  van(hibak, 'logo.svg: on*');
  van(hibak, 'logo.svg: külső href');
  // a tiszta SVG átmegy — a három hiba a tartalomtól jön, nem a mező jelenlététől
  assert.deepEqual(ellenoriz(l, { olvasSvg: () => '<svg viewBox="0 0 10 10"><path d="M0 0h10"/><use href="#a"/></svg>' }), []);
  assert.deepEqual(svgHibak('<svg><rect/></svg>'), []);
});

test('hiányzó logó-fájl → B1 logo.svg', () => {
  const l = masolat();
  l.logo = { svg: 'nincs-ilyen.svg' };
  van(ellenoriz(l, { olvasSvg: () => null }), 'logo.svg: a fájl nincs meg');
});

test('titok nem fér a leíróba: ismeretlen mező hiba', () => {
  const l = masolat();
  l.github.token = 'ghp_x';
  van(ellenoriz(l), 'github:');
});

test('studio-i18n-en D6: aiSurfaceLanguage is optional and closed (hu, en, both)', () => {
  for (const v of ['hu', 'en', 'both']) {
    const l = masolat();
    l.aiSurfaceLanguage = v;
    assert.deepEqual(ellenoriz(l), [], v);
  }
  const nelkul = masolat();
  delete nelkul.aiSurfaceLanguage;
  assert.deepEqual(ellenoriz(nelkul), []);
  const l = masolat();
  l.aiSurfaceLanguage = 'de';
  const hibak = ellenoriz(l);
  van(hibak, 'aiSurfaceLanguage:');
  const sor = hibak.find((h) => h.startsWith('aiSurfaceLanguage:'));
  for (const ertek of ['hu', 'en', 'both']) assert.ok(sor.includes(ertek), `the error names the allowed values: ${sor}`);
});

test('hosted-tenants 1.6: a csak-magyar bérlő ÉRVÉNYES (a v1-korlát megszűnt)', () => {
  const l = masolat();
  l.locales = ['hu'];
  assert.deepEqual(ellenoriz(l).filter((h) => h.startsWith('locales:')), []);
});

test('D28-01 az alapítás éve és a szolgáltatási terület opcionális', () => {
  const l = masolat();
  assert.ok('foundingYear' in l.org && 'serviceArea' in l.org);
  delete l.org.foundingYear;
  delete l.org.serviceArea;
  assert.deepEqual(ellenoriz(l), []);
});

test('D28-02 a kapcsolati e-mail kötelező marad', () => {
  const l = masolat();
  delete l.org.contactEmail;
  van(ellenoriz(l), 'org.contactEmail:');
});

test('SH-01 a siteHost opcionális; megadva érvényes hoszt kell', () => {
  const l = masolat();
  l.siteHost = 'proba.hoszt.example';
  assert.deepEqual(ellenoriz(l), []);
  l.siteHost = 'https://proba.hoszt.example';
  van(ellenoriz(l), 'siteHost:');
});

test('SH-02 a Studio-hoszt nem lehet a siteHost sem', () => {
  const l = masolat();
  l.siteHost = l.studioHost;
  van(ellenoriz(l), 'studioHost:');
});

test('ismétlődő nyelv továbbra is hiba', () => {
  const l = masolat();
  l.locales = ['hu', 'hu'];
  van(ellenoriz(l), 'locales:');
});

test('a locales első eleme a hu', () => {
  const l = masolat();
  l.locales = ['en', 'hu'];
  van(ellenoriz(l), 'locales:');
});

test('a berlo.schema.json a zod-leíróból generált, és nem tért el tőle', () => {
  assert.equal(readFileSync(SCHEMA_UT, 'utf8').replace(/\r\n/g, '\n'), schemaJson(), 'futtasd: node scripts/berlo/leiro.mjs --schema');
});

test('DC-07 demoCeg.indexelheto: boolean elfogadva, más érték → B1 demoCeg', () => {
  const l = masolat();
  l.demoCeg = { szoveg: Object.fromEntries(l.locales.map((n) => [n, 'Demó cég.'])), link: null, indexelheto: true };
  assert.deepEqual(ellenoriz(l), []);
  const rossz = structuredClone(l);
  rossz.demoCeg.indexelheto = 'igen';
  van(ellenoriz(rossz), 'demoCeg.indexelheto:');
});

test('DC-03 demoCeg: érvényes a bérlő minden nyelvén; hiányzó nyelv vagy nem-https link → B1 demoCeg', () => {
  const l = masolat();
  l.demoCeg = { szoveg: { hu: 'Demó cég.', en: 'Demo company.' }, link: null };
  assert.deepEqual(ellenoriz(l), []);
  const nyelvHiany = masolat();
  nyelvHiany.demoCeg = { szoveg: { hu: 'Demó cég.' }, link: null };
  if (nyelvHiany.locales.includes('en')) van(ellenoriz(nyelvHiany), 'demoCeg:');
  const http = masolat();
  http.demoCeg = { szoveg: { hu: 'a', en: 'b' }, link: { href: 'http://pelda.test/', cimke: { hu: 'a', en: 'b' } } };
  van(ellenoriz(http), 'demoCeg.link.href:');
});

test('BL-01 internal-tenant D2: belso: true érvényes; false vagy nem-logikai érték → B1 belso', () => {
  const l = masolat();
  l.belso = true;
  assert.deepEqual(ellenoriz(l), []);
  for (const rossz of [false, 'true', 1]) {
    const r = masolat();
    r.belso = rossz;
    van(ellenoriz(r), 'belso:');
  }
});

test('SS-01 studio-self-host-setup D5: phone and tax number may be null or missing; an empty string is still refused', () => {
  for (const v of [null, undefined]) {
    const l = masolat();
    l.org.phone = v;
    l.org.taxNumber = v;
    if (v === undefined) {
      delete l.org.phone;
      delete l.org.taxNumber;
    }
    assert.deepEqual(ellenoriz(l), []);
  }
  const ures = masolat();
  ures.org.phone = '';
  van(ellenoriz(ures), 'org.phone:');
});

test('SS-02 repos.editor is optional (the shared public plugin); a malformed one is still refused', () => {
  const l = masolat();
  delete l.github.repos.editor;
  assert.deepEqual(ellenoriz(l), []);
  const rossz = masolat();
  rossz.github.repos.editor = 'Nagybetus Repo';
  van(ellenoriz(rossz), 'github.repos.editor:');
});

test('SS-03 articleFrame is no descriptor field (the frame is decided in the template), in any shape', () => {
  for (const af of [{ related: null, companyLine: null }, {}, { related: { title: 'X', links: [{ href: '/blog', label: 'Blog' }] }, companyLine: 'Y' }]) {
    const l = masolat();
    l.articleFrame = af;
    const hibak = ellenoriz(l);
    assert.ok(hibak.some((h) => h.includes('articleFrame')), hibak.join('\n'));
  }
});

// ── checkLocales: the locale rules alone (site-second-language-guided D10) ──────────────────────────────
const fields = (findings) => findings.map((f) => f.field);

test('LC-01 checkLocales passes the real descriptors, with one language and with two', () => {
  assert.deepEqual(checkLocales(PELDA), []);
  assert.deepEqual(checkLocales(OWN_TENANT), []);
  assert.deepEqual(checkLocales({ ...masolat(), locales: ['hu'] }), []);
  assert.deepEqual(checkLocales({ ...masolat(), locales: ['hu', 'en'] }), []);
});

test('LC-02 checkLocales names `locales` for an unsupported language, a base language that is not first, a repeat, an empty or missing list', () => {
  for (const locales of [['hu', 'de'], ['en', 'hu'], ['en'], ['hu', 'hu'], [], undefined, 'hu']) {
    assert.deepEqual([...new Set(fields(checkLocales({ ...masolat(), locales })))], ['locales'], JSON.stringify(locales));
  }
});

test('LC-03 checkLocales names `demoCeg` when the banner lacks a language of the list, text or link label', () => {
  const l = masolat();
  l.locales = ['hu', 'en'];
  l.demoCeg = { szoveg: { hu: 'Demó cég.' }, link: null };
  assert.deepEqual(fields(checkLocales(l)), ['demoCeg']);
  l.demoCeg = { szoveg: { hu: 'Demó cég.', en: 'Demo company.' }, link: { href: 'https://pelda.test/', cimke: { hu: 'Tovább' } } };
  assert.deepEqual(fields(checkLocales(l)), ['demoCeg']);
  l.demoCeg.link.cimke.en = 'More';
  assert.deepEqual(checkLocales(l), []);
  // the same banner is enough for the base language alone
  assert.deepEqual(checkLocales({ ...l, locales: ['hu'], demoCeg: { szoveg: { hu: 'Demó cég.' }, link: null } }), []);
});

test('LC-04 checkLocales names the font that does not carry Hungarian; a name outside the font list is not its rule', () => {
  const l = masolat();
  l.brand.fonts.mono = 'Abel';
  assert.deepEqual(fields(checkLocales(l)), ['brand.fonts.mono']);
  l.brand.fonts.mono = 'Sorce Mono';
  assert.deepEqual(checkLocales(l), []);
});

test('LC-05 checkLocales judges nothing else and reads no file: a ledger-only key and a logo that is not on disk pass', () => {
  const l = { ...masolat(), regiHosztok: ['regi.pelda.test'], logo: { svg: 'nincs-ilyen-fajl.svg' }, ismeretlen: 1 };
  assert.deepEqual(checkLocales(l), []);
  // the whole-record check refuses the same record, which is why the `locales` command does not use it
  assert.ok(ellenoriz(l).length > 0);
});

test('LC-06 the rules stand once: `ellenoriz` reports what checkLocales reports, under the same field', () => {
  for (const mutate of [(l) => void (l.locales = ['en', 'hu']), (l) => void (l.brand.fonts.sans = 'Abel'), (l) => void ((l.locales = ['hu', 'en']), (l.demoCeg = { szoveg: { hu: 'Demó cég.' }, link: null }))]) {
    const l = masolat();
    mutate(l);
    const own = checkLocales(l);
    assert.ok(own.length > 0);
    for (const f of own) assert.ok(ellenoriz(l).includes(`${f.field}: ${f.message}`), `${f.field}: ${f.message}\n${ellenoriz(l).join('\n')}`);
  }
});
