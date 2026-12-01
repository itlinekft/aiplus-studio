import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validatePage, type PageDocument } from './block-model.ts';
import { KNOWN_TYPES } from './registry.ts';
import {
  KNOWN_TEMPLATES,
  L1_LANDING_ALLOW,
  L5_EXPLAINER_ALLOW,
  L5_MATERIALS_ALLOW,
  L2_SOLUTION_ALLOW,
  L3_INDEX_ALLOW,
  L4_CONTENT_ALLOW,
  TEMPLATES,
  allowFor,
} from './templates.ts';

// SELFTEST — `solution-page-blocks` 1.0–1.4.
//
// A mérce ugyanaz, mint a `block-model-foundation` selftestjeinél: minden
// állításnak MUTÁCIÓVAL igazolhatónak kell lennie. Ha egy sor kiszedése nem
// pirosít, az a sor nem állít semmit.
//
// ⚠ Amit ez a fájl NEM méri: hogy a blokkok JÓL NÉZNEK KI. A prop-alakot a `tsc`
// méri, a renderelt kimenetet a `baseline:*`, a mozgást a 4.2b specje. Itt a
// SZERZŐDÉS van mérve: mi létezik, mi engedélyezett, és mi történik, ha elgépelik.

test('1.4 mind a 12 típus benne van a regiszterben', () => {
  // A szám kimondva: a mérésből jön (8 közös + 3 egyedi + 1 index-rács), l. a
  // registry.ts fejlécét. Ha valaki típust vesz fel vagy ki, EZ a sor bukik
  // először, és a fejléc magyarázatát is felül kell vizsgálni.
  // ⚠ 13, NEM 12, és mérés emelte meg. A 12 a 9+3 olvasatból jött; a 0.3 mérés
  // szerint NINCS halott tartalom, tehát a `BranchSection`-alakú extra szekciókat
  // (`operations`, `integrations`, `measurement`) és a `publishLimit`-et is
  // migrálni kell — ezeket EGY típus fedi (`solution-prose`), mert bájtazonos az
  // alakjuk és a renderelésük. L. a `SolutionProseProps` indoklását.
  // ⚠ 17 = 13 megoldás-típus + 4 általános tartalmi típus (`content-page-blocks` 1.2).
  // ⚠ 27 = 17 + a főoldal 10 szakasz-típusa (`landing-page-blocks` 1.2).
  // ⚠ 28 = 27 + a `content-difference` (`content-pages-wave2`).
  // ⚠ 33 = 28 + öt 3. hullámos típus (`content-pages-wave3`).
  // ⚠ 34 = 33 + a `solution-video` (termék-videók, 2026-10-03).
  assert.equal(KNOWN_TYPES.length, 34);
});

test('landing-page-blocks 1.2 az `l1-landing` pontosan a tíz főoldali típust engedi, és azok csak ott állnak', () => {
  assert.equal(L1_LANDING_ALLOW.length, 10);
  assert.ok(L1_LANDING_ALLOW.every((t) => t.startsWith('landing-')));
  // A főoldal szakaszai egy lapra szabottak: más sablon nem engedheti őket, és vissza.
  for (const other of [L2_SOLUTION_ALLOW, L3_INDEX_ALLOW, L4_CONTENT_ALLOW] as readonly (readonly string[])[]) {
    assert.ok(!other.some((t) => t.startsWith('landing-')));
  }
  assert.deepEqual(
    KNOWN_TYPES.filter((t) => t.startsWith('landing-')).sort(),
    [...L1_LANDING_ALLOW].sort(),
  );
});

test('content-page-blocks 1.2 az `l4-content` a négy általános típust és a `content-difference`-t engedi', () => {
  assert.deepEqual([...L4_CONTENT_ALLOW].sort(), [
    'content-cards',
    'content-difference',
    'content-items',
    'content-section',
    'content-table',
  ]);
  // A két család nem keveredik: egy tartalmi lapra nem kerülhet megoldás-slot, és vissza.
  for (const t of L4_CONTENT_ALLOW) {
    assert.ok(!(L2_SOLUTION_ALLOW as readonly string[]).includes(t), `${t} az l2-solution-ön`);
  }
  assert.ok(!(L4_CONTENT_ALLOW as readonly string[]).some((t) => t.startsWith('solution-')));
});

// ⚠ ITT ÁLLT a „minden regiszter-bejegyzés visz HU és EN címkét" teszt. A `label` /
// `summary` mezőket a 2026-09-24-i tulajdonosi döntés VETTE KI a regiszterből (a
// referenciának sincs ilyen; a Studiója a típuskulcsok ellen validál), ezért az
// állítás tárgy nélkül maradt. Nem elnémítva: a MÉRT DOLOG szűnt meg. Ha a
// blokk-választó megépül, a címke-katalógus SAJÁT tesztet kap.

test('1.1/1.0 MINDEN engedélyezett típus LÉTEZIK a regiszterben', () => {
  // ⚠ EZ A LEGFONTOSABB ÁLLÍTÁS A FÁJLBAN. Egy elgépelt név az engedélylistán
  // nem tör el semmit — csak sosem engedélyez semmit (l. `validatePage` (a) ág).
  // A sablon némán szűkebb lenne, mint aminek látszik.
  for (const template of Object.values(TEMPLATES)) {
    for (const type of template.allow) {
      assert.ok(
        (KNOWN_TYPES as readonly string[]).includes(type),
        `${template.key}: "${type}" nincs a regiszterben`,
      );
    }
  }
});

// ⚠ 13 = 12 ág-típus + a `solution-video` (2026-10-03).
test('1.1 az `l2-solution` a 13 ág-típust engedi, a kártyarácsot NEM', () => {
  assert.equal(L2_SOLUTION_ALLOW.length, 13);
  // A kártyarács kizárása szándékos, nem feledés — l. a templates.ts indoklását.
  assert.ok(!(L2_SOLUTION_ALLOW as readonly string[]).includes('solution-branch-cards'));
});

test('1.0 az `l3-index` SZŰKEBB, és a kártyarács CSAK ott áll', () => {
  assert.equal(L3_INDEX_ALLOW.length, 5);
  assert.ok((L3_INDEX_ALLOW as readonly string[]).includes('solution-branch-cards'));
  // A szűkebbség mérve, nem hitelv: az index-lap nem visz ág-szekciókat.
  assert.ok(L3_INDEX_ALLOW.length < L2_SOLUTION_ALLOW.length);
  for (const branchOnly of ['solution-situation', 'solution-build', 'solution-cases']) {
    assert.ok(!(L3_INDEX_ALLOW as readonly string[]).includes(branchOnly));
  }
});

test('1.0/1.1 az `allowFor` a két valódi sablont feloldja', () => {
  assert.deepEqual(allowFor('l2-solution'), L2_SOLUTION_ALLOW);
  assert.deepEqual(allowFor('l3-index'), L3_INDEX_ALLOW);
  assert.deepEqual(allowFor('l4-content'), L4_CONTENT_ALLOW);
  assert.deepEqual(allowFor('l1-landing'), L1_LANDING_ALLOW);
  assert.deepEqual(allowFor('l5-explainer'), L5_EXPLAINER_ALLOW);
  assert.deepEqual(allowFor('l5-materials'), L5_MATERIALS_ALLOW);
  assert.deepEqual(KNOWN_TEMPLATES, ['l1-landing', 'l2-solution', 'l3-index', 'l4-content', 'l5-explainer', 'l5-materials']);
});

test('1.0 az `allowFor` ELGÉPELT ALAKRA a kulcs-hibát adja, nem az ismeretlent', () => {
  // A két hibaág sorrendje állítás: `l2solution` ALAKILAG rossz, tehát azt kell
  // megmondani — az „ismert sablonok: …" felsorolás itt félrevezetne.
  assert.throws(() => allowFor('l2solution'), /érvénytelen sablon-kulcs/);
  assert.throws(() => allowFor('L2-solution'), /érvénytelen sablon-kulcs/);
});

test('1.0 az `allowFor` ÉRVÉNYES DE ISMERETLEN kulcsra felsorolja a sablonokat', () => {
  // Alakilag jó, csak nem létezik — itt a felsorolás a hasznos információ.
  assert.throws(() => allowFor('l4-article'), (err: Error) => {
    assert.match(err.message, /ismeretlen sablon-kulcs/);
    assert.match(err.message, /l2-solution/);
    return true;
  });
});

test('1.1 a sablon `allow`-ja VALÓBAN szűkít — a validáció a rácsot elutasítja', () => {
  // Nem a listát méri, hanem a KÖVETKEZMÉNYT: egy létező típus a rossz sablonon
  // elbukik. Ez a D2 két tengelye működés közben.
  const page: PageDocument = {
    path: 'megoldasok/vallalatiranyitas',
    template: 'l2-solution',
    allow: allowFor('l2-solution'),
    blocks: [{ id: 'cards', type: 'solution-branch-cards', props: {} }],
  };
  assert.throws(() => validatePage(page), /NINCS ENGEDÉLYEZVE/);
});

test('1.0 ugyanaz a blokk az index-sablonon ÁTMEGY', () => {
  // A párja az előző tesztnek: ha ez is bukna, a fenti pirosat a rács hibája
  // adná, nem az engedélylista — és az állítás vacuous lenne.
  const page: PageDocument = {
    path: 'megoldasok',
    template: 'l3-index',
    allow: allowFor('l3-index'),
    blocks: [{ id: 'cards', type: 'solution-branch-cards', props: {} }],
  };
  assert.equal(validatePage(page), page);
});

test('1.3 a fejléc-mezők a `header`-ben állnak, NEM blokként', () => {
  // Az `eyebrow` nem blokk-típus: ha valaki mégis blokként tenné be, a regiszter
  // nem ismeri, és a validáció megbukik. Ez a taszk állítása gépiesen.
  assert.ok(!(KNOWN_TYPES as readonly string[]).includes('solution-eyebrow'));
  const page: PageDocument = {
    path: 'megoldasok/ugyviteli-rend',
    template: 'l2-solution',
    allow: allowFor('l2-solution'),
    header: { eyebrow: 'Megoldások' },
    blocks: [{ id: 'cta', type: 'solution-cta', props: {} }],
  };
  assert.equal(validatePage(page), page);
  assert.throws(
    () =>
      validatePage({
        ...page,
        blocks: [{ id: 'eyebrow', type: 'solution-eyebrow', props: {} }],
      }),
    /Ismeretlen blokktípus/,
  );
});

test('a `meta` SZÁNDÉKOSAN nem blokk-típus — a lap SEO-ja a `seo` mezőben áll', () => {
  // A mérés kilenc közös slotot adott, a regiszterben mégis nyolc közös típus van.
  // Ez a sor őrzi, hogy a kilencediket senki ne vegye fel blokként (4.4).
  assert.ok(!(KNOWN_TYPES as readonly string[]).includes('solution-meta'));
});
