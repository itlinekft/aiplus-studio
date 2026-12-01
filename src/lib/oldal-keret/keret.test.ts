import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KERET_KORLAT, celHiba, keretErtek, keretHibai, keretHref, keretJson, keretKulcs, keretSzovegek, keretValtozas, redirectTarget, validateKeret, type OldalKeret } from './keret.ts';

// SELFTEST — `design-import-complete` 2.1: the closed site-frame document.

const TELJES: OldalKeret = {
  v: 1,
  savbar: { szoveg: 'Független tájékoztató oldal, nem hivatalos felület.', link: { cimke: 'Hivatalos forrás', href: 'https://kormany.example/program' } },
  lablec: {
    szoveg: 'A Példa Kft. tájékoztató oldala.',
    linkek: [
      { key: 'testver-1', cimke: 'testver1.example', href: 'https://testver1.example/' },
      { key: 'kalkulator', cimke: 'Mennyi jár?', href: '/#kalkulator' },
    ],
  },
  kapcsolat: { bevezeto: 'Addig felmérjük a házat, és előkészítjük a tervet.' },
};

const mezok = (raw: unknown) => keretHibai(raw).map((h) => h.mezo);

test('KF-01 a full frame and the bare version both pass', () => {
  assert.deepEqual(keretHibai(TELJES), []);
  assert.deepEqual(keretHibai({ v: 1 }), []);
});

test('KF-02 every field is checked on its own', () => {
  assert.deepEqual(mezok({ v: 1, savbar: { szoveg: '' } }), ['savbar.szoveg']);
  assert.deepEqual(mezok({ v: 1, savbar: { szoveg: 'x', link: { cimke: '', href: '/' } } }), ['savbar.link.cimke']);
  assert.deepEqual(mezok({ v: 1, lablec: { szoveg: 7 } }), ['lablec.szoveg']);
  assert.deepEqual(mezok({ v: 1, lablec: { linkek: [{ key: 'Nagy Betu', cimke: 'a', href: '/' }] } }), ['lablec.linkek[0].key']);
  assert.deepEqual(mezok({ v: 1, kapcsolat: { bevezeto: '   ' } }), ['kapcsolat.bevezeto']);
  assert.deepEqual(mezok({ v: 2 }), ['v']);
  assert.deepEqual(mezok({ v: 1, lablec: {} }), ['lablec']);
  assert.deepEqual(mezok({ v: 1, kapcsolat: {} }), ['kapcsolat']);
});

test('KF-03 an unknown field is refused by name, at every level, and a company fact is not a frame field', () => {
  assert.deepEqual(mezok({ v: 1, telefon: '+36 1 234 5678' }), ['telefon']);
  assert.deepEqual(mezok({ v: 1, kapcsolat: { bevezeto: 'x', telefon: '+36 1 234 5678' } }), ['kapcsolat.telefon']);
  assert.deepEqual(mezok({ v: 1, savbar: { szoveg: 'x', szin: 'piros' } }), ['savbar.szin']);
  assert.deepEqual(mezok({ v: 1, lablec: { linkek: [{ key: 'a', cimke: 'a', href: '/', target: '_blank' }] } }), ['lablec.linkek[0].target']);
});

test('KF-04 an over-long text is refused at its limit, and the refusal never echoes the value', () => {
  const titok = 'Ez egy személyes adat 06301234567';
  const hosszu = titok + 'x'.repeat(KERET_KORLAT.savbarSzoveg);
  const h = keretHibai({ v: 1, savbar: { szoveg: hosszu } });
  assert.deepEqual(h.map((x) => x.mezo), ['savbar.szoveg']);
  assert.ok(!JSON.stringify(h).includes(titok), 'the refusal must not echo the value');
  assert.deepEqual(keretHibai({ v: 1, savbar: { szoveg: 'x'.repeat(KERET_KORLAT.savbarSzoveg) } }), []);
  assert.deepEqual(mezok({ v: 1, kapcsolat: { bevezeto: 'x'.repeat(KERET_KORLAT.bevezeto + 1) } }), ['kapcsolat.bevezeto']);
  assert.throws(() => validateKeret({ v: 1, savbar: { szoveg: hosszu } }, 'teszt'), (e: Error) => e.message.includes('savbar.szoveg') && !e.message.includes(titok));
});

test('KF-05 link targets: a site path, an anchor and https pass; every other form is refused', () => {
  for (const jo of ['/', '/rolunk', '/#kalkulator', '/szolgaltatasok/minta#ar-1', 'https://pelda.example/', 'https://pelda.example/a?b=1#c']) assert.equal(celHiba(jo), null, jo);
  for (const rossz of ['', ' /', 'rolunk', '//evil.example/', 'http://pelda.example/', 'javascript:alert(1)', 'mailto:a@b.example', 'https://user:pw@pelda.example/', '/#', '/#rossz horgony', 'ftp://pelda.example/'])
    assert.notEqual(celHiba(rossz), null, rossz);
  assert.deepEqual(mezok({ v: 1, savbar: { szoveg: 'x', link: { cimke: 'a', href: 'javascript:alert(1)' } } }), ['savbar.link.href']);
});

test('KF-06 an external https footer link is a valid draft', () => {
  const k = { v: 1, lablec: { linkek: [{ key: 'kulso', cimke: 'Másik oldal', href: 'https://masik.example/' }] } };
  assert.deepEqual(keretHibai(k), []);
});

test('KF-07 thirteen footer links are one too many; duplicate keys are refused', () => {
  const link = (i: number) => ({ key: `l${i}`, cimke: `Link ${i}`, href: '/' });
  assert.deepEqual(keretHibai({ v: 1, lablec: { linkek: Array.from({ length: 12 }, (_, i) => link(i)) } }), []);
  assert.deepEqual(mezok({ v: 1, lablec: { linkek: Array.from({ length: 13 }, (_, i) => link(i)) } }), ['lablec.linkek']);
  assert.deepEqual(mezok({ v: 1, lablec: { linkek: [link(1), link(1)] } }), ['lablec.linkek']);
  assert.deepEqual(mezok({ v: 1, lablec: { linkek: [] } }), ['lablec.linkek']);
});

test('KF-08 a sample („MINTA:”) text is refused like in ceg.json', () => {
  assert.deepEqual(mezok({ v: 1, lablec: { szoveg: 'MINTA: egy mondat a cégről' } }), ['lablec.szoveg']);
  assert.deepEqual(mezok({ v: 1, savbar: { szoveg: 'SAMPLE: bar' } }), ['savbar.szoveg']);
});

test('KF-09 store keys: two layers, one file per locale; an odd locale code throws', () => {
  assert.equal(keretKulcs('hu', 'draft'), 'oldal-keret-draft.hu.json');
  assert.equal(keretKulcs('en', 'publikalt'), 'oldal-keret.en.json');
  assert.throws(() => keretKulcs('../x', 'draft'));
});

test('KF-10 setting one field: trims, null removes, an emptied group goes; the result still validates', () => {
  let k = keretValtozas(null, 'savbar.szoveg', '  Új sáv  ');
  assert.deepEqual(k, { v: 1, savbar: { szoveg: 'Új sáv' } });
  k = keretValtozas(validateKeret(k, 't'), 'lablec.linkek', [{ key: 'a', cimke: ' A ', href: '/' }]);
  assert.deepEqual(k.lablec, { linkek: [{ key: 'a', cimke: 'A', href: '/' }] });
  k = keretValtozas(validateKeret(k, 't'), 'savbar.szoveg', null);
  assert.equal('savbar' in k, false);
  assert.deepEqual(keretHibai(k), []);
  // the old document is not changed in place
  const regi = validateKeret(structuredClone(TELJES), 't');
  keretValtozas(regi, 'kapcsolat.bevezeto', null);
  assert.equal(regi.kapcsolat?.bevezeto, TELJES.kapcsolat?.bevezeto);
});

test('KF-11 the bytes are stable: fixed key order and a trailing newline; an invalid frame is not written', () => {
  const kever = { kapcsolat: TELJES.kapcsolat, lablec: TELJES.lablec, savbar: TELJES.savbar, v: 1 } as OldalKeret;
  assert.equal(keretJson(kever), keretJson(TELJES));
  assert.ok(keretJson(TELJES).endsWith('}\n'));
  assert.deepEqual(Object.keys(JSON.parse(keretJson(kever))), ['v', 'savbar', 'lablec', 'kapcsolat']);
  assert.throws(() => keretJson({ v: 1, savbar: { szoveg: '' } } as OldalKeret));
});

test('KF-12 every text and target of a frame is listed for the coverage gate', () => {
  const { szovegek, celok } = keretSzovegek(TELJES);
  assert.deepEqual(celok, ['https://kormany.example/program', 'https://testver1.example/', '/#kalkulator']);
  assert.equal(szovegek.length, 6);
  assert.ok(szovegek.includes('Mennyi jár?'));
});

test('KF-13 the layout read: a set field comes back, an absent frame or field is null (the catalogue then speaks)', () => {
  assert.equal(keretErtek(null, 'kapcsolat.bevezeto'), null);
  assert.equal(keretErtek({ v: 1 }, 'savbar.szoveg'), null);
  assert.equal(keretErtek({ v: 1, lablec: { linkek: [] as never } }, 'lablec.szoveg'), null);
  assert.equal(keretErtek(TELJES, 'kapcsolat.bevezeto'), 'Addig felmérjük a házat, és előkészítjük a tervet.');
  assert.deepEqual(keretErtek(TELJES, 'savbar.link'), { cimke: 'Hivatalos forrás', href: 'https://kormany.example/program' });
  assert.equal(keretErtek(TELJES, 'lablec.linkek')?.length, 2);
});

test('KF-14 a frame link on the page: https as is; a site path through the URL builder, its anchor kept', () => {
  const utUrl = (ut: string) => (ut === '/' ? '/en/' : `/en${ut}/`);
  assert.equal(keretHref('https://pelda.example/a?b=1#c', utUrl), 'https://pelda.example/a?b=1#c');
  assert.equal(keretHref('/', utUrl), '/en/');
  assert.equal(keretHref('/#kalkulator', utUrl), '/en/#kalkulator');
  assert.equal(keretHref('/rolunk', utUrl), '/en/rolunk/');
  assert.equal(keretHref('/rolunk/', utUrl), '/en/rolunk/');
  assert.equal(keretHref('/szolgaltatasok/minta#ar-1', utUrl), '/en/szolgaltatasok/minta/#ar-1');
});

test('KF-15: the header button label (fejlec.gomb) — set, limited, listed, removed with its group', () => {
  const k = keretValtozas({ v: 1 }, 'fejlec.gomb', '  Kérj ingyenes felmérést ');
  assert.deepEqual(k, { v: 1, fejlec: { gomb: 'Kérj ingyenes felmérést' } });
  assert.deepEqual(keretHibai(k), []);
  assert.equal(keretErtek(k as OldalKeret, 'fejlec.gomb'), 'Kérj ingyenes felmérést');
  assert.deepEqual(keretSzovegek(k as OldalKeret).szovegek, ['Kérj ingyenes felmérést']);
  assert.match(keretJson(k as OldalKeret), /"fejlec": \{\n {4}"gomb": "Kérj ingyenes felmérést"\n {2}\}/);
  const hosszu = keretHibai({ v: 1, fejlec: { gomb: 'x'.repeat(KERET_KORLAT.gomb + 1) } });
  assert.deepEqual(hosszu.map((h) => h.mezo), ['fejlec.gomb']);
  assert.ok(!hosszu[0]!.uzenet.includes('xxx'), 'the refusal never echoes the value');
  assert.deepEqual(keretHibai({ v: 1, fejlec: { gomb: 'Ok', szin: 'piros' } }).map((h) => h.mezo), ['fejlec.szin']);
  assert.deepEqual(keretValtozas(k as OldalKeret, 'fejlec.gomb', null), { v: 1 });
});

test('KF-16 editable-404: the notFound group — set field by field, limited, listed, serialised, removed with its group', () => {
  let k = keretValtozas({ v: 1 }, 'notFound.title', ' Ez a lap nincs meg ');
  k = keretValtozas(k as OldalKeret, 'notFound.text', 'Lehet, hogy elköltözött.');
  k = keretValtozas(k as OldalKeret, 'notFound.links', [{ key: 'kapcsolat', cimke: 'Kapcsolat', href: '/kapcsolat' }]);
  assert.deepEqual(keretHibai(k), []);
  assert.equal(keretErtek(k as OldalKeret, 'notFound.title'), 'Ez a lap nincs meg');
  assert.deepEqual(keretSzovegek(k as OldalKeret), { szovegek: ['Ez a lap nincs meg', 'Lehet, hogy elköltözött.', 'Kapcsolat'], celok: ['/kapcsolat'] });
  assert.match(keretJson(k as OldalKeret), /"notFound": \{\n {4}"title": "Ez a lap nincs meg",\n {4}"text": /);
  const hibak = (d: unknown) => keretHibai(d).map((h) => h.mezo);
  assert.deepEqual(hibak({ v: 1, notFound: { title: 'x'.repeat(KERET_KORLAT.notFoundTitle + 1) } }), ['notFound.title']);
  assert.deepEqual(hibak({ v: 1, notFound: {} }), ['notFound']);
  assert.deepEqual(hibak({ v: 1, notFound: { title: 'Ok', kep: 'x' } }), ['notFound.kep']);
  const ot = Array.from({ length: KERET_KORLAT.notFoundLinks + 1 }, (_, i) => ({ key: `l${i}`, cimke: 'L', href: '/a' }));
  assert.deepEqual(hibak({ v: 1, notFound: { links: ot } }), ['notFound.links']);
  assert.deepEqual(hibak({ v: 1, notFound: { links: [{ key: 'a', cimke: 'A', href: '/a' }, { key: 'a', cimke: 'B', href: '/b' }] } }), ['notFound.links']);
  assert.deepEqual(hibak({ v: 1, notFound: { text: 'MINTA: ide jön a szöveg' } }), ['notFound.text']);
  let ures = keretValtozas(k as OldalKeret, 'notFound.title', null);
  ures = keretValtozas(ures as OldalKeret, 'notFound.text', null);
  assert.deepEqual(keretValtozas(ures as OldalKeret, 'notFound.links', null), { v: 1 });
});

test('KF-17 page-redirects: a list is stored normalised, refused on a loop, a chain, a duplicate, a bad path, over the cap', async () => {
  const { findRedirect, redirectListFaults, redirectPath } = await import('./keret.ts');
  // the stored form: decoded, NFC, lower case, no trailing slash
  assert.equal(redirectPath('/Arak/'), '/arak');
  assert.equal(redirectPath('/%C3%A1rak'), '/árak');
  assert.equal(redirectPath('/szolgaltatasok/kert'), '/szolgaltatasok/kert');
  for (const bad of ['/', '', 'arak', '//x', '/a?b=1', '/a#x', '/a b', '/a/../b', '/%zz', '/regi-lap.html', '/a/b.php', 42]) assert.equal(redirectPath(bad), null, String(bad));
  const sent = keretValtozas(null, 'redirects.list', [{ from: '/Arak/', to: '/arlista' }]);
  assert.deepEqual(sent, { v: 1, redirects: { list: [{ from: '/arak', to: '/arlista' }] } });
  assert.deepEqual(keretHibai(sent), []);
  const k = validateKeret(sent, 'teszt');
  assert.match(keretJson(k), /"redirects": \{\n {4}"list": \[/);
  assert.deepEqual(keretSzovegek(k).celok, ['/arlista']);
  // faults
  const f = (list: unknown) => redirectListFaults(list).map((h) => h.mezo);
  assert.deepEqual(f([{ from: '/a', to: '/a' }]), ['redirects.list[0].to'], 'a loop');
  assert.deepEqual(f([{ from: '/a', to: '/b' }, { from: '/b', to: '/c' }]), ['redirects.list[0].to'], 'a chain');
  assert.deepEqual(f([{ from: '/a', to: '/b#x' }, { from: '/b', to: '/c' }]), ['redirects.list[0].to'], 'a chain through an anchor');
  assert.deepEqual(f([{ from: '/a', to: '/x' }, { from: '/a', to: '/y' }]), ['redirects.list[1].from'], 'a duplicate');
  assert.deepEqual(f([{ from: '/A', to: '/x' }]), ['redirects.list[0].from'], 'only the stored form is valid');
  assert.deepEqual(f([{ from: '/a', to: 'http://x.example' }]), ['redirects.list[0].to']);
  assert.deepEqual(f([{ from: '/a', to: '/x', note: 'y' }]), ['redirects.list[0].note']);
  assert.deepEqual(f([]), ['redirects.list']);
  assert.deepEqual(f(Array.from({ length: KERET_KORLAT.redirects + 1 }, (_, i) => ({ from: `/r${i}`, to: '/x' }))), ['redirects.list']);
  assert.deepEqual(f([{ from: '/a', to: 'https://uj.example/a' }]), ['redirects.list[0].to'], 'internal targets only');
  assert.ok(mezok({ v: 1, redirects: {} }).includes('redirects.list'));
  assert.ok(mezok({ v: 1, redirects: { list: [{ from: '/a', to: '/b' }], extra: 1 } }).includes('redirects.extra'));
  // the lookup
  assert.deepEqual(findRedirect(k, '/ARAK/'), { from: '/arak', to: '/arlista' });
  assert.equal(findRedirect(k, '/mas'), null);
  assert.equal(findRedirect(null, '/arak'), null);
  // removing the list removes the group
  assert.deepEqual(keretValtozas(k, 'redirects.list', null), { v: 1 });
});

test('KF-18 page-redirects D2: the catch-all target gets the locale prefix and keeps the anchor; no row → null', () => {
  const k: OldalKeret = { v: 1, redirects: { list: [{ from: '/regi-arak', to: '/arak#csomagok' }, { from: '/blog/regi', to: '/' }] } };
  const url = (prefix: string) => (ut: string) => `${prefix}${ut === '/' ? '' : ut}/`;
  assert.equal(redirectTarget(k, ['regi-arak'], url('')), '/arak/#csomagok');
  assert.equal(redirectTarget(k, ['Regi-Arak'], url('/en')), '/en/arak/#csomagok', 'matched lower-cased');
  assert.equal(redirectTarget(k, ['blog', 'regi'], url('/en')), '/en/');
  assert.equal(redirectTarget(k, ['nincs'], url('')), null);
  assert.equal(redirectTarget(null, ['regi-arak'], url('')), null, 'no frame (store unreadable): the 404 as before');
  assert.equal(redirectTarget({ v: 1 }, ['regi-arak'], url('')), null);
});

test('KF-19 page-redirects review C1/C2: a backslash, a query, a dot segment, an empty segment or a control character in `to` is refused', () => {
  for (const to of ['/\\evil.example', '/\\/evil.example/x', '/.//x', '/a?x=1', '/x/../a', '/\u0001x', '/a//b', '/a.html']) {
    const h = keretHibai({ v: 1, redirects: { list: [{ from: '/regi', to }] } });
    assert.ok(h.some((x) => x.mezo === 'redirects.list[0].to'), `${JSON.stringify(to)} must be refused`);
  }
  // the two-row loop through a query used to skip the loop check
  assert.ok(keretHibai({ v: 1, redirects: { list: [{ from: '/a', to: '/b?z' }, { from: '/b', to: '/a?z' }] } }).length > 0);
  // a self-loop is named as one, not only as a chain
  const self = keretHibai({ v: 1, redirects: { list: [{ from: '/a', to: '/a#x' }] } });
  assert.match(self.map((x) => x.uzenet).join(' '), /önmagára/);
  // still fine: the home page, a page, a page with a block
  for (const to of ['/', '/arak', '/arak#csomagok', '/#kapcsolat']) assert.deepEqual(keretHibai({ v: 1, redirects: { list: [{ from: '/regi', to }] } }), [], to);
});

test('KF-20 every frame link refuses a backslash path, not only a redirect (`/\\host` leaves the site in a browser)', () => {
  assert.notEqual(celHiba('/\\evil.example'), null);
  assert.notEqual(celHiba('/a\u0000'), null);
  assert.equal(celHiba('/kapcsolat#urlap'), null);
});
