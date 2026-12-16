import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

import {
  buildPublicPages,
  cegAdatok,
  kereses,
  lapok,
  pagesPathNote,
  szolgaltatasok,
  technologiak,
  type Forrasok,
} from './publikus-adat.ts';
import { PUBLIC_TOOLS, TENANT_UTOTAG } from './publikus-katalogus.ts';
import { ISMERETLEN_KERO, keroIp, ratakorlatValasz, type PublicMcpRateLimitError } from './rata-fek.ts';
import { mintaErtek } from '../valodi-ertek.ts';
import { MCP_VEGPONT_UT } from './vegpont.ts';
import { STUDIO_TOOLS } from '../studio/tool-katalogus.ts';

// SELFTEST — `studio-mcp-surface` 6.1–6.4.
//
// A tárgy: mit NEM adhat ki egy hitelesítés nélküli felület, és hogy a „nincs találat"
// tényleg nincs-találat-e. A legfontosabb állítás a KITÖLTÖTT székhellyel futó mérés:
// egy mai `null`-ra épülő teszt csak azt mérné, hogy ma üres a mező.

const LOC = (hu: string, en = hu) => ({ hu, en });

// An invented registration number, built at run time so no number of that shape sits in the source file.
const CEGJEGYZEKSZAM = ['06', '09', '123456'].join('-');

/** ⚠ A székhely KITÖLTVE, szándékosan — l. a fájl fejlécét. */
const FORRAS: Forrasok = {
  org: {
    name: 'Próba Kft.',
    taxNumber: '12345678-2-06',
    email: 'info@pelda.hu',
    phone: '+36 1 234 5678',
    seat: { postalCode: '6720', locality: 'Szeged', street: 'Titkos utca 1.' },
    registrationNumber: CEGJEGYZEKSZAM,
  },
  alapitva: 2004,
  geoMondat: LOC('Budapest és Szeged tengelyén dolgozunk.'),
  varosok: ['Budapest', 'Szeged'],
  bemutatkozas: LOC('Egyedi szoftvert fejlesztünk kkv-knak, ERP-vel együtt.'),
  szolgaltatasMondatok: [LOC('Egyedi szoftverfejlesztés')],
  szolgaltatasok: [{ id: 'services-dev', title: LOC('Szoftverfejlesztés'), description: LOC('Zöldmezős projektek.') }],
  agak: [{ path: '/megoldasok/vallalatiranyitas', name: LOC('Vállalatirányítás'), summary: LOC('ERP kereskedő cégnek.') }],
  technologiak: [{ label: LOC('Fejlesztés'), items: [{ name: 'TypeScript', description: LOC('Típusbiztos fullstack') }] }],
  lapok: [{ path: '/', role: 'nav' }, { path: '/megoldasok', role: 'nav' }],
};

const mind = (o: unknown) => JSON.stringify(o);

// ── A KÉT TILALOM ───────────────────────────────────────────────────────────

test('⚠⚠ a SZÉKHELY akkor sem jut ki, ha a forrás KITÖLTVE adja', () => {
  // ⚠ Ez a teszt lényege. A mai `REGISTERED_DETAILS.seat` `null` — egy arra épülő
  // állítás csak azt mérné, hogy ma üres a mező, és a kitöltés NAPJÁN némán elszállna.
  assert.notEqual(FORRAS.org.seat, null, 'a fixture nem tölti ki a székhelyet — a teszt nem mérne semmit');
  const ki = mind(cegAdatok(FORRAS, 'hu'));
  assert.ok(!ki.includes('Titkos utca'), 'a székhely utcája kiszivárgott');
  assert.ok(!ki.includes('6720'), 'a székhely irányítószáma kiszivárgott');
  assert.ok(!ki.includes(CEGJEGYZEKSZAM), 'a cégjegyzékszám kiszivárgott');
});

test('⚠ a székhely KIMONDOTT hiányként megy ki, nem üres mezőként', () => {
  // „nincs mező" és „szándékosan nem publikus" kívülről egyforma — a hívó agent az
  // elsőből azt hiheti, hogy másutt megkeresheti.
  assert.equal(cegAdatok(FORRAS, 'hu').szekhely, 'nem publikus');
});

test('⚠⚠ a forrás-szerződés NEM enged spreadet a produkciós összeszerelésben', () => {
  // Egy `{...REGISTERED_DETAILS}` ma ártalmatlan volna, és a kitöltés napján válna
  // szivárgássá — felülvizsgálat nélkül, mert semmi nem változna a kódban.
  const forras = readFileSync(new URL('./publikus-forrasok.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.ok(!/\.\.\.REGISTERED_DETAILS/.test(forras), 'spread a REGISTERED_DETAILS-en');
  assert.ok(forras.includes('taxNumber: REGISTERED_DETAILS.taxNumber'), 'nem mezőnként válogat');
});

// ── 6.1: a katalógus egyöntetűen CSAK OLVASÓ ────────────────────────────────

test('6.1 — MINDEN nyilvános tool readOnlyHint=true és openWorldHint=false', () => {
  assert.ok(PUBLIC_TOOLS.length > 0, 'üres katalóguson ez semmit nem bizonyítana');
  for (const t of PUBLIC_TOOLS) {
    assert.equal(t.annotations.readOnlyHint, true, `${t.name}: nem csak-olvasó`);
    assert.equal(t.annotations.openWorldHint, false, `${t.name}: kifelé hívna`);
    assert.equal(t.readOnly, true);
  }
});

test('⚠⚠ a csak-olvasás TÍPUS: az építő nem fogad annotációt', () => {
  // Ha a `nyilvanosSor` annotációt fogadna, egy író tool ide kerülése fegyelem kérdése
  // volna. Így nincs rá mód.
  const forras = readFileSync(new URL('./publikus-katalogus.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const fn = forras.slice(forras.indexOf('function nyilvanosSor('));
  const fej = fn.slice(0, fn.indexOf('): ToolLeirat'));
  assert.ok(!/ToolAnnotations|annotations\s*:/.test(fej), 'a nyilvános építő annotációt fogad');
  assert.ok(fn.includes('olvaso()'), 'nem az olvaso() annotációt adja');
  assert.ok(!/\biro\s*\(/.test(forras), 'az iro() építő elérhető a nyilvános katalógusban');
});

// ── 6.2: tenant-hordozó nevek ───────────────────────────────────────────────

test('6.2 — MINDEN nyilvános tool neve a bérlőt nevezi meg', () => {
  for (const t of PUBLIC_TOOLS) {
    assert.ok(t.name.endsWith(TENANT_UTOTAG), `${t.name}: generikus név`);
  }
});

test('⚠ a két katalógus NEM fed át — egy név nem tartozhat mindkét felülethez', () => {
  // Egy közös név mellett a `check:mcp-leltar` felület-hozzárendelése kétértelmű lenne,
  // és egy Studio-tool a nyilvános route-on nem tűnne fel.
  const kozos = PUBLIC_TOOLS.map((t) => t.name).filter((n) => STUDIO_TOOLS.some((s) => s.name === n));
  assert.deepEqual(kozos, []);
});

// ── 6.3: determinizmus, és a KIMONDOTT „nincs találat" ──────────────────────

test('6.3 — ugyanaz a hívás ugyanazt adja (determinizmus)', () => {
  assert.deepEqual(cegAdatok(FORRAS, 'hu'), cegAdatok(FORRAS, 'hu'));
  assert.deepEqual(kereses(FORRAS, 'ERP', 'hu'), kereses(FORRAS, 'ERP', 'hu'));
  assert.deepEqual(technologiak(FORRAS, 'hu'), technologiak(FORRAS, 'hu'));
});

test('⚠⚠ 6.3 — az ISMERETLEN kérdésre ÜRES a találat, nem „hasonló"', () => {
  // Ha ez bármit visszaadna, a route nem tudna kimondott „nincs találat"-ot mondani —
  // és a hívó agent egy valószínű választ idézne a cég saját szerveréről.
  assert.deepEqual(kereses(FORRAS, 'kvantumszámítógép-bérlés', 'hu'), []);
  assert.deepEqual(kereses(FORRAS, '   ', 'hu'), []);
});

test('a keresés TALÁL, ha van mit — különben az üres-ág triviálisan zöld volna', () => {
  assert.ok(kereses(FORRAS, 'ERP', 'hu').length > 0);
  assert.ok(kereses(FORRAS, 'typescript', 'hu').length > 0, 'a kisbetűs alak nem talált');
  assert.ok(kereses(FORRAS, 'VÁLLALATIRÁNYÍTÁS', 'hu').length > 0, 'az ékezet vagy a nagybetű megfogta');
});

test('⚠ a leképező réteg NEM hív hálózatot és nem importál modellt', () => {
  const forras = readFileSync(new URL('./publikus-adat.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const tilos of ['fetch(', 'openai', 'anthropic', 'generateText', 'import(']) {
    assert.ok(!forras.toLowerCase().includes(tilos.toLowerCase()), `a modul ${tilos}-t használ`);
  }
});

test('⚠ a lapok között NINCS nem indexelt útvonal', () => {
  // Az `unlisted` szerepűek szándékosan nincsenek listázva — egy MCP-felület, ami
  // kiadja őket, pont azt a döntést vonná vissza.
  for (const l of lapok(FORRAS)) assert.notEqual(l.szerep, 'unlisted');
});

test('BH-1 — buildPublicPages includes live CMS pages and published articles, deduplicates paths, and filters unlisted/sample entries', () => {
  const combined = buildPublicPages(
    [
      { path: '/', nodeRole: 'nav' },
      { path: '/kollekcio/teli' }, // store-only CMS page with no siteMap node
      { path: '/kollekcio/teli', nodeRole: 'nav' }, // duplicate canonical path
      { path: '/rejtett', nodeRole: 'unlisted' },
    ],
    [
      { slug: 'uj-kollekcio', title: 'Új téli kollekció', summary: 'Megérkeztek a kabátok.' },
      { slug: 'minta-cikk', title: 'MINTA: Első cikk', summary: 'Mintaszöveg.' },
    ],
    { demo: false, isSample: mintaErtek },
  );
  assert.deepEqual(combined, [
    { path: '/', role: 'nav' },
    { path: '/kollekcio/teli', role: 'page' },
    { path: '/articles/uj-kollekcio.html', role: 'article' },
  ]);

  // On demo tenants sample articles stay visible, matching llms.txt
  const demoCombined = buildPublicPages(
    [{ path: '/', nodeRole: 'nav' }],
    [{ slug: 'minta-cikk', title: 'MINTA: Első cikk', summary: 'Mintaszöveg.' }],
    { demo: true, isSample: mintaErtek },
  );
  assert.deepEqual(demoCombined, [
    { path: '/', role: 'nav' },
    { path: '/articles/minta-cikk.html', role: 'article' },
  ]);
});

test('BH-1 — pagesPathNote omits locale-prefix note on single-locale sites', () => {
  const single = pagesPathNote(['hu']);
  assert.ok(!single.includes('nyelvi előtag'), 'single-locale note must not mention locale prefix');
  assert.ok(single.includes('/articles/*.html'));

  const multi = pagesPathNote(['hu', 'en']);
  assert.ok(multi.includes('nyelvi előtaggal'), 'multi-locale note explains locale prefix');
  assert.ok(multi.includes('/articles/*.html'));
});

test('a szolgáltatás-lista az ágakat ÉS a szolgáltatásokat is hozza', () => {
  const sz = szolgaltatasok(FORRAS, 'hu');
  assert.ok(sz.some((s) => s.ut !== null), 'nincs útvonallal bíró ág');
  assert.ok(sz.some((s) => s.ut === null), 'nincs útvonal nélküli szolgáltatás');
});

// ── 6.4: a ráta-fék ─────────────────────────────────────────────────────────

test('a kérő IP az x-forwarded-for ELSŐ eleme', () => {
  const r = new Request('https://x/', { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1, 10.0.0.2' } });
  assert.equal(keroIp(r), '1.2.3.4');
});

test('x-real-ip a tartalék', () => {
  assert.equal(keroIp(new Request('https://x/', { headers: { 'x-real-ip': '5.6.7.8' } })), '5.6.7.8');
});

test('⚠⚠ fejléc NÉLKÜL KÖZÖS vödör, nem egyedi kulcs', () => {
  // Egy véletlen kulcs minden kérésnek friss vödröt adna, vagyis a fék pont a fejléc
  // nélküli hívóra — a legvalószínűbb visszaélőre — nem fogna.
  const a = keroIp(new Request('https://x/'));
  const b = keroIp(new Request('https://x/'));
  assert.equal(a, b);
  assert.equal(a, ISMERETLEN_KERO);
});

test('⚠ a 429 ELEGÁNS: JSON-RPC 2.0 protokoll-érvényes törzs, Retry-After, belső részlet nélkül', async () => {
  const v = ratakorlatValasz({ mode: 'memory', limit: 5, windowSeconds: 300 });
  assert.equal(v.status, 429);
  assert.equal(v.headers.get('retry-after'), '300');
  const body = (await v.json()) as PublicMcpRateLimitError;
  assert.equal(body.jsonrpc, '2.0');
  assert.equal(body.id, null);
  assert.equal(body.error.code, -32029);
  assert.ok(body.error.message.length > 0, 'hiányzó error.message');
  assert.equal(body.error.data.error, 'rate_limited');
  assert.equal(body.error.data.retryAfterSeconds, 300);
  assert.ok(body.error.data.nextStep.length > 0, 'hiányzó error.data.nextStep');
  // ⚠ A számláló állapota NEM szivárog: abból a küszöb kitapogatható lenne.
  assert.ok(!JSON.stringify(body).includes('5'), 'a törzs elárulja a limitet');
  assert.ok(!JSON.stringify(body).toLowerCase().includes('stack'), 'stack trace a törzsben');
});

test('⚠ a ZÁRÓ PERJEL a konstans része — a csupasz alak 308-at kap (mérve 2026-09-24)', () => {
  assert.ok(MCP_VEGPONT_UT.endsWith('/'), 'a hirdetett alak perjel nélküli');
  assert.ok(MCP_VEGPONT_UT.startsWith('/api/'), 'a végpont nem az API-fa alatt áll');
});
