// A BÉRLŐ-RENDERELŐ TESZTJEI — `studio-packaging` 4.1. A `check:tenant` futtatja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from './leiro.mjs';
import { TEMAK, TEMA_FELULIRHATJA, renderel, renderelMind, szarmaztat, temaLista } from './init.mjs';
import { monogramSvg } from './arculat.mjs';

const PELDA = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const alap = join(ROOT, 'berlo-sablon');

test('a minta-leíróból minden sablon renderelődik, maradék jelölő nélkül', () => {
  const fajlok = renderelMind(PELDA, { alap, ev: 2026 });
  assert.ok(fajlok.length >= 17, `csak ${fajlok.length} fájl`);
  for (const { ut, tartalom } of fajlok) assert.ok(!/⟦/.test(tartalom), `${ut}: maradék jelölő`);
  const nevek = fajlok.map((f) => f.ut);
  for (const kell of ['src/tenant/index.ts', 'src/tenant/app.tsx', 'src/tenant/fonts.ts', 'messages/tenant/hu.json', 'messages/tenant/en.json'])
    assert.ok(nevek.includes(kell), `hiányzik: ${kell}`);
});

test('one family for text and code: fonts.ts imports the name once (a duplicate import fails the build)', () => {
  const egy = structuredClone(PELDA);
  egy.brand.fonts = { sans: 'Archivo', mono: 'Archivo' };
  const fonts = renderelMind(egy, { alap, ev: 2026 }).find((f) => f.ut === 'src/tenant/fonts.ts').tartalom;
  assert.match(fonts, /^import \{ Archivo \} from 'next\/font\/google';$/m);
  const ketto = renderelMind(PELDA, { alap, ev: 2026 }).find((f) => f.ut === 'src/tenant/fonts.ts').tartalom;
  const [s, m] = [PELDA.brand.fonts.sans, PELDA.brand.fonts.mono].map((n) => n.replace(/ /g, '_'));
  assert.match(ketto, new RegExp(`^import \\{ ${s}, ${m} \\} from 'next/font/google';$`, 'm'));
});

test('a renderelt katalógus érvényes JSON, és a leíró adatait viszi', () => {
  const fajlok = renderelMind(PELDA, { alap, ev: 2026 });
  const hu = JSON.parse(fajlok.find((f) => f.ut === 'messages/tenant/hu.json').tartalom);
  assert.equal(hu.contact.email, PELDA.org.contactEmail);
  assert.equal(hu.contact.companyName, PELDA.legalName);
  assert.equal(hu.footer.copyright, `© 2026 ${PELDA.legalName} Minden jog fenntartva.`);
  assert.match(hu.meta.title, /^MINTA:/);
});

test('studio-i18n-en D6: aiSurfaceLanguage renders as one added nyelvek.ts line, and not at all when absent', () => {
  const f = (l) => renderelMind(l, { alap, ev: 2026 }).find((x) => x.ut === 'src/tenant/nyelvek.ts').tartalom;
  const nelkul = structuredClone(PELDA);
  delete nelkul.aiSurfaceLanguage;
  const regi = f(nelkul);
  assert.doesNotMatch(regi, /aiSurfaceLanguage/);
  assert.match(regi, /export const defaultLocale = "hu";\n$/);
  const both = structuredClone(PELDA);
  both.aiSurfaceLanguage = 'both';
  const uj = f(both);
  assert.match(uj, /^export const aiSurfaceLanguage: 'hu' \| 'en' \| 'both' = "both";$/m);
  // The old render is a prefix: the tenant adopts the setting by adding lines, never by rewriting one.
  assert.ok(uj.startsWith(regi));
  assert.equal(uj.slice(regi.length).trim().split('\n').length, 1);
});

test('D28-03 év és terület nélkül: FOUNDING_YEAR null, üres városlista; megadva: az érték', () => {
  const nelkul = structuredClone(PELDA);
  delete nelkul.org.foundingYear;
  delete nelkul.org.serviceArea;
  const f = (l, ut) => renderelMind(l, { alap, ev: 2026 }).find((x) => x.ut === ut).tartalom;
  assert.match(f(nelkul, 'src/tenant/org.ts'), /export const FOUNDING_YEAR: number \| null = null;/);
  assert.match(f(nelkul, 'src/tenant/geo.ts'), /export const PRIMARY_CITIES: readonly string\[\] = \[\];/);
  assert.match(f(PELDA, 'src/tenant/org.ts'), new RegExp(`export const FOUNDING_YEAR: number \\| null = ${PELDA.org.foundingYear};`));
  assert.match(f(PELDA, 'src/tenant/geo.ts'), new RegExp(`= \\[${JSON.stringify(PELDA.org.serviceArea[0])}`));
});

test('CA-01 consent-analytics + video-embed: a new tenant measures nothing by default, and the video player frame is allowed', () => {
  const f = (l) => renderelMind(l, { alap, ev: 2026 }).find((x) => x.ut === 'src/tenant/integraciok.ts').tartalom;
  const alapeset = f(PELDA);
  assert.match(alapeset, /gaMeasurementId: null,/);
  assert.match(alapeset, /vercelWebAnalytics: false,/);
  assert.match(alapeset, /meresKore: 'statisztika',/);
  assert.match(alapeset, /"frame":\["https:\/\/www\.youtube-nocookie\.com"\]/);
  // visitor-numbers D8: the descriptor's switch survives a re-render
  assert.match(f({ ...structuredClone(PELDA), analytics: { ga4: null, vercelWebAnalytics: true } }), /vercelWebAnalytics: true,/);
  assert.match(f({ ...structuredClone(PELDA), analytics: { ga4: null, vercelWebAnalytics: false } }), /vercelWebAnalytics: false,/);
  // with a GA id the Google hosts join script-src / connect-src; the frame entry stays
  const ga = f({ ...structuredClone(PELDA), analytics: { ga4: 'G-TESZT123' } });
  assert.match(ga, /gaMeasurementId: "G-TESZT123",/);
  assert.match(ga, /"script":\["https:\/\/www\.googletagmanager\.com"/);
  assert.match(ga, /"frame":\["https:\/\/www\.youtube-nocookie\.com"\]/);
});

test('SH-03 a siteUrl a siteHost-ból; nélküle www.<domain>', () => {
  assert.equal(szarmaztat(PELDA, { alap }).siteUrl, `https://www.${PELDA.domain}`);
  const h = { ...structuredClone(PELDA), siteHost: 'proba.hoszt.example' };
  assert.equal(szarmaztat(h, { alap }).siteUrl, 'https://proba.hoszt.example');
  assert.equal(szarmaztat(h, { alap }).siteUrlPer, 'https://proba.hoszt.example/');
  const id = renderelMind(h, { alap, ev: 2026 }).find((f) => f.ut === 'src/tenant/identity.ts').tartalom;
  assert.match(id, /siteUrl: "https:\/\/proba\.hoszt\.example",/);
});

test('ismeretlen sablon-út: hiba, a fájl és az út megnevezésével', () => {
  assert.throws(() => renderel('x = ⟦j:nincsIlyen.mezo⟧', szarmaztat(PELDA, { alap }), 'proba.sablon'), /proba\.sablon: ismeretlen sablon-út: nincsIlyen\.mezo/);
});

test('a ⟦r:⟧ csak szöveget fogad', () => {
  assert.throws(() => renderel('⟦r:locales⟧', szarmaztat(PELDA, { alap }), 'proba.sablon'), /nem szöveg/);
});

test('a betű-opciók a betű valódi adatából: változó betűnél nincs súly-lista', () => {
  const d = szarmaztat(PELDA, { alap });
  assert.ok(!/weight/.test(d.fontSansOpciok), d.fontSansOpciok);
  // a next/font fordítója csak azonosító-kulcsot fogad
  assert.ok(!/"[a-z]+":/.test(d.fontSansOpciok), d.fontSansOpciok);
  assert.ok(d.fontSansOpciok.includes('latin-ext'));
});

test('arculat: a monogram a szómárka első betűje, a sötét-alapos akcentus színében, escape-elve', () => {
  const svg = monogramSvg({ ...PELDA, wordmark: { accent: '<x', rest: '' }, brand: { ...PELDA.brand, accentOnDark: '#123456' } });
  assert.match(svg, /fill="#123456">&lt;<\/text>/);
  assert.ok(!svg.includes('<x'));
});

test('preset (hosted-tenants M1.3): a friss bérlő minden layout-belépőt a presetből kap, bájtra', () => {
  const ownership = JSON.parse(readFileSync(join(ROOT, 'ownership.json'), 'utf8'));
  const fajlok = renderelMind(PELDA, { alap });
  const preset = new Map(fajlok.filter((f) => f.preset).map((f) => [f.ut, f.tartalom]));
  const belepok = ownership.tenantEntryPoints.filter((b) => b.startsWith('src/tenant/layout/'));
  assert.ok(belepok.length > 0, 'nincs layout-belépő az ownership.json-ban — a teszt üresen zöld volna');
  for (const b of belepok) {
    assert.ok(preset.has(b), `a preset nem adja a(z) ${b} belépőt`);
    assert.deepEqual(preset.get(b), readFileSync(join(ROOT, 'preset', 'layout', b.slice('src/tenant/layout/'.length))));
  }
  // a sablonból renderelt fájl és a preset nem fedhetik át egymást (különben a sorrend döntene)
  const renderelt = new Set(fajlok.filter((f) => !f.preset).map((f) => f.ut));
  for (const ut of preset.keys()) assert.ok(!renderelt.has(ut), `${ut}: sablon ÉS preset is írja`);
});

// ── Témák (hosted-tenants 5.9, D23) ────────────────────────────────────────────────────────────

test('TM-01 a katalógus: az alap elöl, minden téma leírója teljes, az azonosító a mappa neve', () => {
  const lista = temaLista();
  assert.equal(lista[0].id, 'alap');
  for (const id of ['asztalos', 'technologia']) assert.ok(lista.some((t) => t.id === id), `hiányzik: ${id}`);
  for (const t of lista) for (const k of ['id', 'nev', 'agazat', 'leiras']) assert.ok(typeof t[k] === 'string' && t[k].trim(), `${t.id}: ${k}`);
});

test('TM-02 --tema asztalos: a layout, a tema.ts, a minta-lap és a márka a témából jön; a sablon a többit adja', () => {
  const fajlok = renderelMind(PELDA, { alap, tema: 'asztalos' });
  const ut = (u) => fajlok.filter((f) => f.ut === u);
  const tema = (rel) => readFileSync(join(TEMAK, 'asztalos', rel));
  for (const [cel, forras] of [
    ['src/tenant/layout/LandingPage.ts', 'layout/LandingPage.ts'],
    ['src/tenant/tema.ts', 'tenant/tema.ts'],
    ['src/tenant/brand.css', 'tenant/brand.css'],
    ['src/tenant/fonts.ts', 'tenant/fonts.ts'],
    ['seed/pages/landing.hu.json', 'seed/pages/landing.hu.json'],
  ]) {
    assert.equal(ut(cel).length, 1, `${cel}: ${ut(cel).length} író`);
    assert.deepEqual(Buffer.from(ut(cel)[0].tartalom), tema(forras), cel);
  }
  // a sablon-fájlok maradnak (az index.ts a téma adatát kiteríti)
  assert.match(String(ut('src/tenant/index.ts')[0].tartalom), /\.\.\.tema,/);
  assert.equal(new Set(fajlok.map((f) => f.ut)).size, fajlok.length, 'kettőzött cél-út');
});

test('TM-03 az alap téma: a márka és a betű a leíróból renderelődik, a tema.ts a preseté', () => {
  const fajlok = renderelMind(PELDA, { alap });
  const brand = fajlok.filter((f) => f.ut === 'src/tenant/brand.css');
  assert.equal(brand.length, 1);
  assert.ok(!brand[0].preset, 'a brand.css-t az alap témában a sablon adja');
  assert.match(String(brand[0].tartalom), new RegExp(PELDA.brand.accent));
  assert.deepEqual(fajlok.find((f) => f.ut === 'src/tenant/tema.ts').tartalom, readFileSync(join(ROOT, 'preset', 'tenant', 'tema.ts')));
});

test('TM-04 ismeretlen téma: hiba az ismertek listájával; a sablonnal ütköző téma-fájl hiba', () => {
  // `katalogus.test.mjs` runs in parallel and may hold its own `zz-*` fixture theme: it may follow in the list
  assert.throws(() => renderelMind(PELDA, { alap, tema: 'nincs-ilyen' }), /ismeretlen téma: "nincs-ilyen" — ismert: alap, asztalos, technologia(, zz-[\w-]+)*$/);
  const proba = join(TEMAK, 'zz-proba-utkozes');
  try {
    mkdirSync(join(proba, 'tenant'), { recursive: true });
    // written whole, then renamed: a parallel reader never sees a half-written tema.json
    writeFileSync(join(proba, 'tema.json.tmp'), JSON.stringify({ id: 'zz-proba-utkozes', nev: 'x', agazat: 'x', leiras: 'x' }));
    renameSync(join(proba, 'tema.json.tmp'), join(proba, 'tema.json'));
    writeFileSync(join(proba, 'tenant', 'geo.ts'), '// ütközik a sablonnal\n');
    assert.throws(() => renderelMind(PELDA, { alap, tema: 'zz-proba-utkozes' }), /src\/tenant\/geo\.ts fájlja ütközik a sablonból rendereltel/);
    writeFileSync(join(proba, 'tenant', 'geo.ts'), '');
    rmSync(join(proba, 'tenant', 'geo.ts'));
    writeFileSync(join(proba, 'tenant', 'brand.css'), '/* felülírható */\n');
    assert.ok(TEMA_FELULIRHATJA.includes('src/tenant/brand.css'));
    assert.doesNotThrow(() => renderelMind(PELDA, { alap, tema: 'zz-proba-utkozes' }));
  } finally {
    rmSync(proba, { recursive: true, force: true });
  }
});

// ── A felállító helyzete (mérve 2026-10-05): a studio-core-klón az ÉRINTETLEN presetet hordozza ──────
import { cpSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PRESET, PRESET_CEL, erintetlenPreset } from './init.mjs';

function klonSzeruCel() {
  const cel = mkdtempSync(join(tmpdir(), 'berlo-init-tema-'));
  cpSync(PRESET, join(cel, PRESET_CEL), { recursive: true });
  return cel;
}
const cli = (cel, ...arg) =>
  spawnSync(process.execPath, [join(ROOT, 'scripts/berlo/init.mjs'), '--leiro', join(alap, 'pelda.berlo.json'), '--cel', cel, '--felulir', ...arg], { encoding: 'utf8' });

test('TM-05 érintetlen preset + --tema asztalos: a téma lecseréli a layoutot (a felállító útja)', () => {
  const cel = klonSzeruCel();
  try {
    const r = cli(cel, '--tema', 'asztalos');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /az érintetlen preset — a\(z\) asztalos téma lecseréli/);
    const temaGlobals = readFileSync(join(TEMAK, 'asztalos', 'layout', 'styles', 'globals.css'));
    assert.ok(readFileSync(join(cel, PRESET_CEL, 'styles', 'globals.css')).equals(temaGlobals), 'a globals.css nem a témáé');
  } finally {
    rmSync(cel, { recursive: true, force: true });
  }
});

test('TM-06 saját (nem preset) layout + kért téma: HIBA, kilépés 1, a layout érintetlen', () => {
  const cel = klonSzeruCel();
  try {
    const ut = join(cel, PRESET_CEL, 'styles', 'globals.css');
    writeFileSync(ut, `${readFileSync(ut, 'utf8')}/* saját */\n`);
    const elotte = readFileSync(ut);
    const r = cli(cel, '--tema', 'asztalos');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERROR a cél saját \(nem preset\) layoutot hordoz/);
    assert.ok(readFileSync(ut).equals(elotte), 'a saját layout megváltozott');
  } finally {
    rmSync(cel, { recursive: true, force: true });
  }
});

test('TM-07 erintetlenPreset: bájtra azonos igen; egy módosított, egy hiányzó vagy egy többlet-fájl nem', () => {
  const cel = klonSzeruCel();
  try {
    assert.equal(erintetlenPreset(cel), true);
    const ut = join(cel, PRESET_CEL, 'styles', 'globals.css');
    const eredeti = readFileSync(ut);
    writeFileSync(ut, Buffer.concat([eredeti, Buffer.from(' ')]));
    assert.equal(erintetlenPreset(cel), false, 'módosított fájl');
    writeFileSync(ut, eredeti);
    writeFileSync(join(cel, PRESET_CEL, 'tobblet.ts'), 'export {};\n');
    assert.equal(erintetlenPreset(cel), false, 'többlet-fájl');
    rmSync(join(cel, PRESET_CEL, 'tobblet.ts'));
    assert.equal(erintetlenPreset(cel), true);
    assert.equal(existsSync(join(cel, 'nincs')), false);
  } finally {
    rmSync(cel, { recursive: true, force: true });
  }
});

test('HG-01 a tenant:init a cél saját határ-generátorát futtatja, a leíró útjával', () => {
  // A cél generátora itt egy próba-szkript: csak azt írja ki, milyen leíróval hívták.
  const cel = klonSzeruCel();
  try {
    mkdirSync(join(cel, 'scripts'), { recursive: true });
    writeFileSync(join(cel, 'scripts', 'szerkeszto-hatar.mjs'), "import { writeFileSync, mkdirSync } from 'node:fs';\nmkdirSync('docs', { recursive: true });\nwriteFileSync('docs/szerkeszto-hatar.md', process.env.BERLO_LEIRO ?? 'NINCS');\n");
    const r = cli(cel);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(cel, 'docs', 'szerkeszto-hatar.md'), 'utf8'), join(alap, 'pelda.berlo.json'));
  } finally {
    rmSync(cel, { recursive: true, force: true });
  }
});

test('HG-02 a valódi generátor a BERLO_LEIRO leíróból nevez, nem a gyökér berlo.json-jából', () => {
  const leiro = JSON.parse(readFileSync(join(alap, 'pelda.berlo.json'), 'utf8'));
  const masik = mkdtempSync(join(tmpdir(), 'hatar-leiro-'));
  try {
    const ut = join(masik, 'berlo.json');
    writeFileSync(ut, JSON.stringify({ ...leiro, github: { ...leiro.github, repos: { ...leiro.github.repos, web: 'x/hg-proba-web', editor: 'x/hg-proba-editor' } } }));
    const r = spawnSync(process.execPath, ['--experimental-strip-types', join(ROOT, 'scripts/szerkeszto-hatar.mjs'), '--stdout'], { encoding: 'utf8', env: { ...process.env, BERLO_LEIRO: ut } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('hg-proba-web') && r.stdout.includes('hg-proba-editor'), 'a generátor nem a megadott leíróból nevez');
  } finally {
    rmSync(masik, { recursive: true, force: true });
  }
});

test('DC-01 demoCeg nélkül a bérlő-belépő `demoCeg: null`; az alap szövegszabályok minden friss bérlőnél ott vannak', () => {
  const fajlok = renderelMind(PELDA, { alap, ev: 2026 });
  const index = fajlok.find((f) => f.ut === 'src/tenant/index.ts').tartalom;
  assert.match(index, /demoCeg: null,/);
  assert.match(index, /import szovegSzabalyok from '\.\/copy-rules\.json' with \{ type: 'json' \};/);
  const szabalyok = JSON.parse(fajlok.find((f) => f.ut === 'src/tenant/copy-rules.json').tartalom);
  assert.ok(szabalyok.rules.some((r) => r.id === 'A1'), 'az A1 (adatvédelmi állítás) szabály hiányzik');
});

test('DC-02 demoCeg-gel a sáv a bérlő nyelveire szűkítve renderelődik', () => {
  const l = structuredClone(PELDA);
  l.locales = ['hu'];
  l.demoCeg = { szoveg: { hu: 'Demó cég: kitalált.', en: 'Demo company.' }, link: { href: 'https://pelda.test/', cimke: { hu: 'pelda.test' } } };
  const index = renderelMind(l, { alap, ev: 2026 }).find((f) => f.ut === 'src/tenant/index.ts').tartalom;
  const m = index.match(/demoCeg: (\{.*\}),/);
  assert.ok(m, index);
  assert.deepEqual(JSON.parse(m[1]), { szoveg: { hu: 'Demó cég: kitalált.' }, link: { href: 'https://pelda.test/', cimke: { hu: 'pelda.test' } } });
});

test('SS-04 studio-self-host-setup D5: null phone and tax number render empty, with no sample', () => {
  const l = structuredClone(PELDA);
  l.org.phone = null;
  l.org.taxNumber = null;
  const a = szarmaztat(l, { alap });
  assert.deepEqual([a.phoneText, a.taxNumberText, a.companyTaxHu, a.companyTaxEn], ['', '', '', '']);
  const fajlok = renderelMind(l, { alap, ev: 2026 });
  const org = fajlok.find((f) => f.ut === 'src/tenant/org.ts').tartalom;
  assert.match(org, /taxNumber: "",/);
  assert.match(org, /phone: "",/);
  for (const n of ['hu', 'en']) {
    const k = JSON.parse(fajlok.find((f) => f.ut === `messages/tenant/${n}.json`).tartalom);
    assert.equal(k.contact.phone, '');
    assert.equal(k.contact.companyTax, '');
  }
});

test('SS-05 a given phone and tax number render as given', () => {
  const l = structuredClone(PELDA);
  l.org.phone = '+36 1 234 5678';
  l.org.taxNumber = '12345678-1-23';
  const a = szarmaztat(l, { alap });
  assert.deepEqual([a.phoneText, a.taxNumberText, a.companyTaxHu, a.companyTaxEn], ['+36 1 234 5678', '12345678-1-23', 'Adószám: 12345678-1-23', 'Tax number: 12345678-1-23']);
});

test('SS-06 a missing field renders the samples as before (phone, tax number)', () => {
  const a = szarmaztat(PELDA, { alap });
  assert.deepEqual([a.phoneText, a.taxNumberText, a.companyTaxHu, a.companyTaxEn], ['MINTA: telefonszám', 'MINTA: adószám', 'MINTA: adószám', 'SAMPLE: tax number']);
});

test('SS-07 the article frame is decided in the template: every descriptor renders the empty frame', () => {
  const nullOrg = structuredClone(PELDA);
  nullOrg.org.phone = null;
  nullOrg.org.taxNumber = null;
  const teljes = structuredClone(PELDA);
  teljes.org.phone = '+36 1 234 5678';
  teljes.org.taxNumber = '12345678-1-23';
  const sajat = JSON.parse(readFileSync(join(ROOT, 'berlo.json'), 'utf8'));
  for (const [nev, leiro] of [['pelda', PELDA], ['null org', nullOrg], ['filled org', teljes], ['berlo.json', sajat]]) {
    const keret = renderelMind(leiro, { alap, ev: 2026 }).find((f) => f.ut === 'src/tenant/cikk-keret.ts').tartalom;
    // typed, so the related-links map in the article shell type-checks (a bare `[]` under `satisfies` is `never[]`)
    assert.match(keret, /^ {2}kapcsolodo: \{ cim: '', linkek: \[\] as BerloCikkKeret\['kapcsolodo'\]\['linkek'\] \},$/m, nev);
    assert.match(keret, /^ {4}cegLeiras: '',$/m, nev);
    assert.doesNotMatch(keret, /SAMPLE:|MINTA: [^—]/, nev);
  }
});
