import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  LINK_OKOK,
  csoportositLeleteket,
  linkAudit,
  linkekCikkbol,
  linkekKeretbol,
  linkekLapbol,
  linkekMenubol,
  linkekSzovegben,
  megjelenoUt,
  type LinkForras,
  type LinkKornyezet,
} from './audit.ts';

// SELFTEST — `port-audits` 1.1, 1.4, 1.5: a tiszta link-ítélet, okkódonként.

const ASSET = `${'a'.repeat(64)}.png`;
const HIANYZO_ASSET = `${'b'.repeat(64)}.png`;

function kornyezet(over: Partial<LinkKornyezet> = {}): LinkKornyezet {
  return {
    nyelvek: ['hu', 'en'],
    alapNyelv: 'hu',
    lapok: {
      hu: new Map([
        ['/', 'lathato'],
        ['/szolgaltatasok', 'lathato'],
        ['/szolgaltatasok/minta', 'lathato'],
        ['/rejtett', 'rejtett'],
        ['/csak-magyar', 'lathato'],
      ]),
      en: new Map([
        ['/', 'lathato'],
        ['/szolgaltatasok', 'lathato'],
        ['/szolgaltatasok/minta', 'lathato'],
        ['/rejtett', 'rejtett'],
      ]),
    },
    csakDraft: new Set(['/vazlat']),
    archivalt: new Set(['/regi-archiv']),
    kodLapok: new Map([
      ['/mcp', {}],
      ['/athelyezett', { redirectTo: '/szolgaltatasok' }],
      ['/kampany', { huOnly: true }],
    ]),
    cikkek: new Set(['elso-cikk']),
    rejtettCikkek: new Set(['draft-cikk']),
    sajatHostok: ['example.com', 'www.example.com'],
    assetek: new Map([
      [ASSET, true],
      [HIANYZO_ASSET, false],
    ]),
    ...over,
  };
}

const lapLink = (ertek: string, nyelv = 'hu'): LinkForras => ({
  fajta: 'lap',
  forras: '/szolgaltatasok',
  nyelv,
  reteg: 'publikalt',
  hely: { blockId: 'b1', mezo: 'items/0/href' },
  ertek,
  csatorna: 'lap',
});
const menuLink = (ertek: string, nyelv = 'hu'): LinkForras => ({
  fajta: 'menu',
  forras: 'menu',
  nyelv,
  reteg: 'publikalt',
  hely: { felirat: 'Pont' },
  ertek,
  csatorna: 'i18n',
});
const cikkLink = (ertek: string): LinkForras => ({
  fajta: 'cikk',
  forras: 'elso-cikk',
  nyelv: 'hu',
  reteg: 'publikalt',
  hely: { blockId: 'p1' },
  ertek,
  csatorna: 'literal',
});
const kodok = (fs: LinkForras[], k = kornyezet()) => linkAudit(fs, k).leletek.map((l) => l.kod);

test('LINK-OK a látható célok nem adnak leletet — lap, főoldal, kódlap, cikk, asset, query', () => {
  assert.deepEqual(
    kodok([
      lapLink('/szolgaltatasok/minta'),
      lapLink('/szolgaltatasok/minta/'),
      lapLink('/'),
      lapLink('/mcp'),
      lapLink('/articles/elso-cikk.html'),
      lapLink(`/api/assets/${ASSET}`),
      lapLink('/szolgaltatasok?x=1'),
      menuLink('/szolgaltatasok', 'en'),
      cikkLink('/en/szolgaltatasok/'),
    ]),
    [],
  );
});

test('LINK-KODOK minden okkód előállítható — egy állítás sem vákuumban igaz', () => {
  const k = kornyezet();
  const eset: Record<string, LinkForras> = {
    'nincs-ilyen-lap': lapLink('/nincs-ilyen'),
    'nincs-ilyen-nyelven': lapLink('/csak-magyar', 'en'),
    'rejtett-lap': lapLink('/rejtett'),
    'archivalt-lap': lapLink('/regi-archiv'),
    'nincs-ilyen-cikk': lapLink('/articles/draft-cikk.html'),
    'nincs-ilyen-fajl': lapLink(`/api/assets/${HIANYZO_ASSET}`),
    'nem-ellenorizheto': lapLink(`/api/assets/${'c'.repeat(64)}.png`),
    'rossz-alak': lapLink('/api/assets/nem-hash.png'),
    'dupla-nyelvi-elotag': menuLink('/en/szolgaltatasok', 'en'),
    'atiranyitott-ut': lapLink('/athelyezett'),
    'sajat-domain-abszolut': lapLink('https://www.example.com/szolgaltatasok/?a=1#b'),
  };
  const k2 = { ...k, assetek: new Map([...k.assetek!, [`${'c'.repeat(64)}.png`, 'hiba' as const]]) };
  for (const ok of LINK_OKOK) {
    assert.ok(eset[ok], `nincs teszteset: ${ok}`);
    assert.deepEqual(kodok([eset[ok]], k2), [ok], ok);
  }
});

test('LINK-NYELV a lap-blokk előtag NÉLKÜL a forrás nyelvén ítélve: angol lapon a /csak-magyar hiányzik', () => {
  assert.deepEqual(kodok([lapLink('/csak-magyar', 'hu')]), []);
  assert.deepEqual(kodok([lapLink('/csak-magyar', 'en')]), ['nincs-ilyen-nyelven']);
  assert.deepEqual(kodok([lapLink('/kampany', 'en')]), ['nincs-ilyen-nyelven'], 'a huOnly kódlap angolul nem létezik');
});

test('⚠⚠ LINK-ELOTAG a lap-blokk előtagos értéke AHOGY ÍRVA VAN — a nyersen renderelő mező (/en/x angol lapon) NEM hiba', () => {
  // MÉRT eset: az angol főoldal `setLinkHref`-je `/en/materials`, és a renderelő nyersen írja ki.
  const r = linkAudit([lapLink('/en/szolgaltatasok', 'en')], kornyezet());
  assert.deepEqual(r.leletek, []);
  assert.equal(r.nemItelt.elotagosBlokkLink, 1, 'az előtagos blokk-link darabszáma nem lett kimondva');
  // …de ha a cél ott sem létezik, az hiba marad, a CÉL nyelvén ítélve.
  assert.deepEqual(kodok([lapLink('/en/csak-magyar', 'hu')]), ['nincs-ilyen-nyelven']);
});

test('LINK-MENU a menü MINDIG elé teszi a nyelvet: /en/x angolul /en/en/x/, a vázlat az előtag nélküli út', () => {
  const [l] = linkAudit([menuLink('/en/szolgaltatasok', 'en')], kornyezet()).leletek;
  assert.equal(l.kod, 'dupla-nyelvi-elotag');
  assert.equal(l.megjelenik, '/en/en/szolgaltatasok/');
  assert.equal(l.javitas.uj, '/szolgaltatasok');
  assert.match(l.javitas.muvelet, /edit_menu/);
  // Magyarul a /en/x a nyelvváltó link — célba ér.
  assert.deepEqual(kodok([menuLink('/en/szolgaltatasok', 'hu')]), []);
});

test('LINK-JAVITAS minden leletnek van vázlata; ahol levezethető, új értékkel', () => {
  const r = linkAudit(
    [
      lapLink('/athelyezett'),
      lapLink('https://example.com/szolgaltatasok/'),
      { ...lapLink('/minta'), hely: { mezo: 'fej/ctaHref' } },
      cikkLink('/nincs'),
    ],
    kornyezet(),
  ).leletek;
  assert.equal(r.length, 4);
  for (const l of r) assert.ok(l.javitas.muvelet.length > 0 && l.javaslat.length > 0, l.kod);
  assert.equal(r[0].javitas.uj, '/szolgaltatasok');
  assert.match(r[0].javitas.muvelet, /mezoIr\("b1", "items\/0\/href"/);
  assert.equal(r[1].javitas.uj, '/szolgaltatasok/');
  assert.equal(r[2].kod, 'nincs-ilyen-lap');
  assert.equal(r[2].javitas.uj, '/szolgaltatasok/minta', 'az egyetlen azonos szlugú látható lap a vázlat');
  assert.match(r[2].javitas.muvelet, /fejIr\("ctaHref"/);
  assert.match(r[3].javitas.muvelet, /cikk_blokk_ir: szlug "elso-cikk", blokk "p1"/);
});

test('LINK-NEMITELT a horgony, a public/ fájl és a rendszer-út nem lelet, hanem megszámolt', () => {
  const r = linkAudit([lapLink('#kapcsolat'), lapLink('/videos/a.mp4'), lapLink('/llms.txt'), lapLink('/api/mcp/')], kornyezet());
  assert.deepEqual(r.leletek, []);
  assert.deepEqual(r.nemItelt, { horgony: 1, statikusFajl: 1, rendszerUt: 2, asset: 0, elotagosBlokkLink: 0 });
});

test('LINK-ASSET ellenőrizetlen asset-leltárnál (null) nincs lelet, csak darabszám', () => {
  const r = linkAudit([lapLink(`/api/assets/${HIANYZO_ASSET}`)], kornyezet({ assetek: null }));
  assert.deepEqual(r.leletek, []);
  assert.equal(r.nemItelt.asset, 1);
});

test('GYUJT a lap fejléce és blokkjai mező-úttal; a beágyazott Markdown-link is', () => {
  const f = linkekLapbol(
    {
      header: { title: 'Cím', cta: { href: '/x' } },
      blocks: [{ id: 'b', props: { items: [{ href: '/y' }, { text: 'Lásd [itt](/z "c") és <a href="https://q.example/">ott</a>.' }] } }],
    },
    '/lap',
    'hu',
    'publikalt',
  );
  assert.deepEqual(
    f.map((x) => [x.hely.blockId ?? '-', x.hely.mezo, x.ertek]),
    [
      ['-', 'fej/cta/href', '/x'],
      ['b', 'items/0/href', '/y'],
      ['b', 'items/1/text', '/z'],
      ['b', 'items/1/text', 'https://q.example/'],
    ],
  );
  assert.ok(f.every((x) => x.csatorna === 'lap'));
});

test('GYUJT a tervezett menüpont nem link; a cikk-link a deriveBlocks azonosítóját kapja', () => {
  const m = linkekMenubol({ entries: [{ href: '/a', label: 'A' }, { label: 'Terv', planned: true }] }, 'hu');
  assert.deepEqual(m.map((x) => x.ertek), ['/a']);
  const c = linkekCikkbol('Nyitó [link](/a).\n\n## Szakasz\n\nMásik [x](https://e.example/).\n', 'c', 'hu', 'publikalt');
  assert.equal(c.length, 2);
  assert.ok(c.every((x) => x.csatorna === 'literal' && typeof x.hely.blockId === 'string'));
  assert.notEqual(c[0].hely.blockId, c[1].hely.blockId);
});

test('GYUJT a szöveg nem link, ha szóközös és nincs benne link-jelölés', () => {
  assert.deepEqual(linkekSzovegben('/ ez egy mondat'), []);
  assert.deepEqual(linkekSzovegben('Egy mondat.'), []);
  assert.deepEqual(linkekSzovegben('/a'), ['/a']);
});

test('MEGJELENIK az urlFor szabálya: alapnyelven előtag nélkül, záró perjellel', () => {
  assert.equal(megjelenoUt('/x', 'i18n', 'hu', 'hu'), '/x/');
  assert.equal(megjelenoUt('/x', 'i18n', 'en', 'hu'), '/en/x/');
  assert.equal(megjelenoUt('/', 'i18n', 'en', 'hu'), '/en/');
  assert.equal(megjelenoUt('/en/x', 'lap', 'en', 'hu', ['hu', 'en']), '/en/x');
  assert.equal(megjelenoUt('/en/x?q#h', 'literal', 'hu', 'hu'), '/en/x');
});

test('CSOPORT a cap a 404-et adó kódokat veszi előre; a kódonkénti szám az ÖSSZESRE', () => {
  const fs = [
    ...Array.from({ length: 5 }, () => lapLink(`/api/assets/${HIANYZO_ASSET}`)),
    lapLink('/nincs-ilyen'),
  ];
  const c = csoportositLeleteket(linkAudit(fs, kornyezet()).leletek, 2);
  assert.equal(c.osszesen, 6);
  assert.equal(c.levagva, true);
  assert.deepEqual(c.kodonkent, { 'nincs-ilyen-fajl': 5, 'nincs-ilyen-lap': 1 });
  assert.equal(c.forrasok[0].leletek[0].kod, 'nincs-ilyen-lap');
});

test('editable-404 D4: the 404 page\'s frame links are audited like the footer\'s, with the frame as source', () => {
  const ki = linkekKeretbol(
    { lablec: { linkek: [{ key: 'adat', href: '/adatkezeles' }] }, notFound: { links: [{ key: 'kapcsolat', href: '/kapcsolat' }, { href: '/regi' }] } },
    'hu',
  );
  assert.deepEqual(
    ki.map((l) => [l.forras, l.hely, l.ertek]),
    [
      ['keret', { mezo: 'lablec.linkek/adat' }, '/adatkezeles'],
      ['keret', { mezo: 'notFound.links/kapcsolat' }, '/kapcsolat'],
      ['keret', { mezo: 'notFound.links/1' }, '/regi'],
    ],
  );
});

test('page-redirects D5: a redirect target is audited as a frame link, keyed by its row; the old address is not', () => {
  const ki = linkekKeretbol({ redirects: { list: [{ from: '/regi-arak', to: '/arak#csomagok' }, { from: '/blog/regi', to: '/' }] } }, 'hu');
  assert.deepEqual(
    ki.map((l) => [l.forras, l.hely, l.ertek]),
    [
      ['keret', { mezo: 'redirects.list/0' }, '/arak#csomagok'],
      ['keret', { mezo: 'redirects.list/1' }, '/'],
    ],
  );
});
