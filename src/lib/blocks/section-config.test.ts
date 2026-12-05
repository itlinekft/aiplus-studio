import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { BlockInstance } from './block-model.ts';
import { planSections, seamCount } from './section-config.ts';

// SELFTEST — `solution-page-blocks` 4.5 (seam-számolás) és 4.3.
//
// ⚠ A TASZK KÉT ESETET KÉRT („két azonos és két eltérő felületű blokkra"). Az itt álló
// mérce ennél szigorúbb, és mérés indokolja: a felület MÉRT módon laponként MÁS
// fázisban indul, és az ábra négy lapon NEM léptet. Ezért a fájl VÉGÉN mind az öt
// valódi lap mért felület-sorozata is szerepel — ha a számoló elcsúszik, az ott bukik,
// nem csak elvont esetekben.

const b = (type: string, id = type): BlockInstance => ({ id, type, props: {} });

test('4.5 KÉT AZONOS HÁTTERŰ szakasz — az ábra folytatja az előzőt', () => {
  // A taszk kérte esetek egyike. `figureContinues` mellett az ábra megismétli az
  // előző hátteret, tehát nincs váltás, és háttér-váltásból amúgy sem lenne seam.
  const plans = planSections([b('solution-situation'), b('solution-figure')], {
    surfaceStart: 'alt',
    figureContinues: true,
  });
  assert.deepEqual(
    plans.map((p) => p.alt),
    [true, true],
  );
  assert.equal(seamCount(plans), 0);
});

test('4.5 KÉT ELTÉRŐ HÁTTERŰ szakasz — váltakozik, de seam NINCS', () => {
  // ⚠ A taszk „két eltérő felületű blokk" esete, és itt derül ki, hogy a szó két
  // dolgot jelenthet. A HÁTTÉR különbözik, a FELÜLET nem — seam tehát nem kell.
  const plans = planSections([b('solution-situation'), b('solution-build')], {
    surfaceStart: 'alt',
  });
  assert.deepEqual(
    plans.map((p) => p.alt),
    [true, false],
  );
  assert.deepEqual(
    plans.map((p) => p.surface),
    ['machine', 'machine'],
  );
  assert.equal(seamCount(plans), 0);
});

test('4.3 a kezdőfázis megfordítja az EGÉSZ lap hátterét', () => {
  const blocks = [b('solution-situation'), b('solution-build'), b('solution-cases')];
  assert.deepEqual(
    planSections(blocks, { surfaceStart: 'alt' }).map((p) => p.alt),
    [true, false, true],
  );
  assert.deepEqual(
    planSections(blocks, { surfaceStart: 'plain' }).map((p) => p.alt),
    [false, true, false],
  );
});

test('4.3 az INLINE blokk nem kap saját hátteret és nem léptet', () => {
  // A `modules` a `build` szakaszán BELÜL áll. Ha léptetne, a rá következő `cases`
  // háttere elcsúszna — pontosan ez mozdítaná el a lap képét.
  const plans = planSections(
    [b('solution-situation'), b('solution-build'), { ...b('solution-modules'), layout: { inline: true } }, b('solution-cases')],
    { surfaceStart: 'alt' },
  );
  assert.deepEqual(
    plans.map((p) => p.alt),
    [true, false, false, true],
  );
  assert.equal(plans[2].seamBefore, false);
  assert.equal(plans[2].inline, true);
});

test('4.3 a `layout` mező FELÜLÍRJA a típus-alapértelmezést', () => {
  const [figure] = planSections([{ ...b('solution-figure'), layout: { pad: 'pb-16 md:pb-24' } }]);
  assert.equal(figure.pad, 'pb-16 md:pb-24');
  // Alapértelmezés, ha nincs felülírás:
  const [plain] = planSections([b('solution-figure')]);
  assert.equal(plain.pad, 'pb-14 md:pb-16');
  assert.equal(plain.span, true);
  // A `span` hamisra is felülírható — a `vallalatiranyitas` `cta`-ja pont ilyen.
  const [cta] = planSections([{ ...b('solution-cta'), layout: { span: false } }]);
  assert.equal(cta.span, false);
});

test('4.3 a saját szakaszt vivő típus FIX hátteret visz, és NEM léptet', () => {
  // Mérve: a `Proof`-ot minden lap `alt` nélkül hívja (sima), a `Faq`-ot `alt`-tal.
  // ÉS a rá következő szakasz ott folytatja, ahol a Proof/Faq ELŐTTI abbahagyta —
  // ha léptetnének, mind az öt lap alja elmozdulna.
  const plans = planSections(
    [b('solution-situation'), b('solution-proof'), b('solution-faq'), b('solution-build')],
    { surfaceStart: 'alt' },
  );
  assert.equal(plans[1].ownsSection, true);
  assert.deepEqual(
    plans.map((p) => p.alt),
    [true, false, true, false],
  );
  // A negyedik a `situation` UTÁNI fázist kapja (plain), nem a `Faq` utánit.
  assert.equal(plans[3].alt, false);
});

test('4.3 a SEAM a FELÜLET váltásából jön, NEM a háttérből', () => {
  // ⚠ Ez a fájl legfontosabb elvi állítása. A négy ág-lapon a háttér végig
  // váltakozik, és NULLA seam van — mert egyik szakasz sem `human`.
  const machineOnly = planSections(
    [b('solution-situation'), b('solution-build'), b('solution-cases')],
    { surfaceStart: 'alt' },
  );
  assert.deepEqual(
    machineOnly.map((p) => p.alt),
    [true, false, true],
  );
  assert.equal(seamCount(machineOnly), 0);

  // Az index-lapon a kártyarács `human` → seam ELŐTTE és a visszatérésnél is.
  const withHuman = planSections(
    [b('solution-branch-cards'), b('solution-proof')],
    { surfaceStart: 'alt' },
  );
  assert.equal(withHuman[0].surface, 'human');
  assert.equal(withHuman[1].surface, 'machine');
  // ⚠ MINDKETTŐ ELÉ KERÜL HEG, és ez mérés: a hero GÉP-felület és nincs a folyamban,
  // tehát az ember-felületre ÁTTÉRÉS is váltás, nem csak a visszatérés. Mérve a
  // `<dev-hoszt>/megoldasok`-on: pontosan 2 `<div class="surface-seam">`.
  assert.equal(withHuman[0].seamBefore, true);
  assert.equal(withHuman[1].seamBefore, true);
  assert.equal(seamCount(withHuman), 2);
});

test('4.3 az INLINE a PÉLDÁNY tulajdonsága, nem a típusé', () => {
  // Mérve: ugyanaz a `solution-prose` az egyik lapon BELÜL áll, a másikon KÜLÖN.
  const asInline = planSections(
    [b('solution-build'), { ...b('solution-prose'), layout: { inline: true } }, b('solution-cases')],
    { surfaceStart: 'alt' },
  );
  assert.deepEqual(
    asInline.map((p) => p.alt),
    [true, true, false],
  );

  const asSection = planSections(
    [b('solution-build'), b('solution-prose'), b('solution-cases')],
    { surfaceStart: 'alt' },
  );
  assert.deepEqual(
    asSection.map((p) => p.alt),
    [true, false, true],
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// AZ ÖT VALÓDI LAP — mérve 2026-09-23 a mai `page.tsx`-ekből
// ─────────────────────────────────────────────────────────────────────────────
// ⚠ EZ A FÁJL LEGFONTOSABB TESZTJE. A fenti esetek a SZÁMOLÓT mérik; ez azt, hogy a
// számoló a VALÓSÁGOT adja vissza. Ha bármelyik sor elmozdul, a megfelelő lap képe is
// elmozdul, és a 48 golden bukik — csak itt HAMARABB derül ki, olcsóbban.
//
// A `definition` (hero) nincs a listákban: azt a renderelő a hero-ba teszi, nem a
// szakasz-folyamba.

const I = (t: string) => ({ ...b(t), layout: { inline: true } });

const REAL_PAGES = [
  {
    page: 'vallalatiranyitas',
    opts: { surfaceStart: 'alt' as const, figureContinues: true },
    blocks: [b('solution-situation'), b('solution-figure'), b('solution-build'), I('solution-modules'), b('solution-cases'), b('solution-proof'), b('solution-faq'), b('solution-not-included'), b('solution-cta')],
    alts: [true, true, false, false, true, false, true, false, true],
  },
  {
    page: 'gyartoszoftver',
    opts: { surfaceStart: 'alt' as const, figureContinues: true },
    blocks: [b('solution-situation'), b('solution-build'), b('solution-figure'), b('solution-cases'), b('solution-faq'), b('solution-not-included'), b('solution-cta')],
    alts: [true, false, false, true, true, false, true],
  },
  {
    page: 'tartalom-agentekkel',
    opts: { surfaceStart: 'alt' as const, figureContinues: true },
    blocks: [b('solution-situation'), b('solution-build'), I('solution-prose'), b('solution-figure'), b('solution-cases'), b('solution-faq'), b('solution-not-included'), b('solution-cta')],
    alts: [true, false, false, false, true, true, false, true],
  },
  {
    page: 'ugyviteli-rend',
    opts: { surfaceStart: 'plain' as const, figureContinues: true },
    blocks: [b('solution-situation'), b('solution-build'), I('solution-why-separate'), b('solution-figure'), b('solution-cases'), b('solution-faq'), b('solution-not-included'), b('solution-cta')],
    alts: [false, true, true, true, false, true, true, false],
  },
  {
    page: 'agent-vezerelt-feluletek',
    opts: { surfaceStart: 'alt' as const, figureContinues: false },
    blocks: [b('solution-situation'), b('solution-build'), b('solution-prose', 'integrations'), b('solution-figure'), b('solution-cases'), b('solution-proof'), b('solution-prose', 'measurement'), b('solution-prose', 'operations'), b('solution-faq'), b('solution-not-included'), b('solution-cta')],
    alts: [true, false, true, false, true, false, false, true, true, false, true],
  },
];

for (const row of REAL_PAGES) {
  test(`4.3 a mért háttér-sorozat: ${row.page}`, () => {
    const plans = planSections(row.blocks, row.opts);
    assert.deepEqual(
      plans.map((p) => p.alt),
      row.alts,
      `${row.page}: a számolt háttér-sorozat eltér a mért lapétól`,
    );
    // A négy ág-lapon és az `ugyviteli-rend`-en NULLA seam van (nincs `human`).
    assert.equal(seamCount(plans), 0, `${row.page}: ág-lapon nem lehet seam`);
  });
}

// `tenant-extension-gaps` D4: a template puts more types on the human surface.
test('humanTypes: a listed type stands on the human surface, with a seam before and after', () => {
  const blocks = [b('solution-situation'), b('solution-faq'), b('solution-build')];
  const plans = planSections(blocks, { humanTypes: ['solution-faq'] });
  assert.deepEqual(
    plans.map((p) => p.surface),
    ['machine', 'human', 'machine'],
  );
  assert.deepEqual(
    plans.map((p) => p.seamBefore),
    [false, true, true],
  );
});

test('humanTypes: an older call without the option plans exactly as before', () => {
  const blocks = [b('solution-situation'), b('solution-faq'), b('solution-branch-cards'), b('solution-build')];
  const regi = planSections(blocks, { surfaceStart: 'plain', figureContinues: false });
  const ures = planSections(blocks, { surfaceStart: 'plain', figureContinues: false, humanTypes: [] });
  assert.deepEqual(ures, regi);
  assert.deepEqual(
    regi.map((p) => p.surface),
    ['machine', 'machine', 'human', 'machine'],
  );
});
